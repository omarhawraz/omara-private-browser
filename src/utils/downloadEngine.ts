import { FileInspectionReport, FileRiskLevel } from '../types/browser';

const DB_NAME = 'omara_downloads_db_v1';
const STORE_NAME = 'file_blobs';
const DB_VERSION = 1;

function openDownloadsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open offline download store.'));
  });
}

export async function saveDownloadBytes(id: string, bytes: Uint8Array): Promise<void> {
  try {
    const db = await openDownloadsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(bytes, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Gracefully continue if IndexedDB is restricted in ephemeral environments
  }
}

export async function loadDownloadBytes(id: string): Promise<Uint8Array | null> {
  try {
    const db = await openDownloadsDb();
    const result = await new Promise<Uint8Array | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        const val = req.result;
        if (val instanceof Uint8Array) {
          resolve(val);
        } else if (val instanceof ArrayBuffer) {
          resolve(new Uint8Array(val));
        } else {
          resolve(null);
        }
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteDownloadBytes(id: string): Promise<void> {
  try {
    const db = await openDownloadsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export async function clearAllDownloadBytes(): Promise<void> {
  try {
    const db = await openDownloadsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export function concatUint8Arrays(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.byteLength + b.byteLength);
  out.set(a, 0);
  out.set(b, a.byteLength);
  return out;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return 'Unknown size';
  }
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatSpeed(bps: number): string {
  if (!Number.isFinite(bps) || bps <= 0) return '0 B/s';
  if (bps < 1024) return `${Math.round(bps)} B/s`;
  if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(1)} KB/s`;
  return `${(bps / (1024 * 1024)).toFixed(2)} MB/s`;
}

export function sanitizeDownloadFilename(rawName: string): string {
  // Strip Unicode bidi/control spoofing characters (e.g. RTLO U+202E), path traversal, and invalid filename chars
  const cleaned = rawName
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[/\\]+/g, '_')
    .replace(/\.\.+/g, '.')
    .replace(/[<>:"|?*]/g, '_')
    .trim();
  const sliced = cleaned.slice(0, 120);
  return sliced || `download_${Date.now()}.bin`;
}

export function extractFileExtension(filename: string): string {
  const clean = filename.trim().toLowerCase();
  const idx = clean.lastIndexOf('.');
  if (idx <= 0 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1, idx + 12);
}

const HIGH_RISK_EXTENSIONS = new Set([
  'exe',
  'msi',
  'bat',
  'cmd',
  'com',
  'scr',
  'pif',
  'vbs',
  'vbe',
  'js',
  'jse',
  'ps1',
  'psm1',
  'sh',
  'bash',
  'zsh',
  'app',
  'dmg',
  'pkg',
  'deb',
  'rpm',
  'apk',
  'dll',
  'so',
  'dylib',
  'jar',
  'hta',
  'reg',
]);

const CAUTION_EXTENSIONS = new Set([
  'zip',
  'rar',
  '7z',
  'tar',
  'gz',
  'bz2',
  'xz',
  'iso',
  'html',
  'htm',
  'svg',
  'docm',
  'xlsm',
  'pptm',
]);

function startsWithBytes(bytes: Uint8Array, sig: number[]): boolean {
  if (bytes.length < sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (bytes[i] !== sig[i]) return false;
  }
  return true;
}

function detectMagicSignature(
  bytes: Uint8Array,
  extension: string
): {
  label: string;
  category: FileInspectionReport['detectedCategory'];
  isExecutable: boolean;
} {
  if (bytes.length === 0) {
    return { label: 'Empty file (0 bytes)', category: 'binary', isExecutable: false };
  }
  // Executables
  if (startsWithBytes(bytes, [0x4d, 0x5a])) {
    return { label: 'Windows Executable (PE / MZ)', category: 'executable', isExecutable: true };
  }
  if (startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46])) {
    return { label: 'Linux / Unix Executable (ELF)', category: 'executable', isExecutable: true };
  }
  if (
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xce]) ||
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xcf]) ||
    startsWithBytes(bytes, [0xcf, 0xfa, 0xed, 0xfe]) ||
    startsWithBytes(bytes, [0xca, 0xfe, 0xba, 0xbe])
  ) {
    return { label: 'macOS Mach-O / Java Class Binary', category: 'executable', isExecutable: true };
  }
  if (startsWithBytes(bytes, [0x23, 0x21])) {
    return { label: 'Executable Shell Script (#!)', category: 'executable', isExecutable: true };
  }

  // Documents & Archives
  if (startsWithBytes(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return { label: 'PDF Document (%PDF-)', category: 'document', isExecutable: false };
  }
  if (startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    if (extension === 'xlsx') {
      return { label: 'Excel Workbook (OOXML / ZIP)', category: 'document', isExecutable: false };
    }
    if (extension === 'docx') {
      return { label: 'Word Document (OOXML / ZIP)', category: 'document', isExecutable: false };
    }
    if (extension === 'pptx') {
      return { label: 'PowerPoint Deck (OOXML / ZIP)', category: 'document', isExecutable: false };
    }
    if (extension === 'jar' || extension === 'apk') {
      return { label: 'Packaged Java/Android Archive (ZIP)', category: 'executable', isExecutable: true };
    }
    return { label: 'ZIP Compressed Archive (PK)', category: 'archive', isExecutable: false };
  }
  if (startsWithBytes(bytes, [0x1f, 0x8b])) {
    return { label: 'GZIP Compressed Archive', category: 'archive', isExecutable: false };
  }
  if (startsWithBytes(bytes, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) {
    return { label: '7-Zip Compressed Archive', category: 'archive', isExecutable: false };
  }
  if (startsWithBytes(bytes, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])) {
    return { label: 'RAR Archive', category: 'archive', isExecutable: false };
  }

  // Images
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { label: 'PNG Image', category: 'image', isExecutable: false };
  }
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return { label: 'JPEG Image', category: 'image', isExecutable: false };
  }
  if (startsWithBytes(bytes, [0x47, 0x49, 0x46, 0x38])) {
    return { label: 'GIF Image', category: 'image', isExecutable: false };
  }
  if (
    startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    bytes.length >= 12 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { label: 'WebP Image', category: 'image', isExecutable: false };
  }

  // Check if readable UTF-8 text
  const sampleLen = Math.min(bytes.length, 512);
  let printableCount = 0;
  let nullCount = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i];
    if (b === 0) nullCount++;
    if ((b >= 32 && b <= 126) || b === 9 || b === 10 || b === 13 || b >= 128) {
      printableCount++;
    }
  }
  if (nullCount === 0 && printableCount / sampleLen > 0.88) {
    const headStr = new TextDecoder('utf-8', { fatal: false })
      .decode(bytes.slice(0, 200))
      .trim()
      .toLowerCase();
    if (headStr.startsWith('<!doctype html') || headStr.startsWith('<html')) {
      return { label: 'HTML Web Document', category: 'text', isExecutable: false };
    }
    if (headStr.startsWith('<svg') || headStr.includes('<svg')) {
      return { label: 'SVG Vector Graphic (XML)', category: 'text', isExecutable: false };
    }
    if (headStr.startsWith('{') || headStr.startsWith('[')) {
      return { label: 'JSON Structured Text', category: 'text', isExecutable: false };
    }
    if (headStr.startsWith('<?xml')) {
      return { label: 'XML Document', category: 'text', isExecutable: false };
    }
    return { label: 'UTF-8 Plain Text / Source', category: 'text', isExecutable: false };
  }

  return { label: 'Unrecognized Binary Data', category: 'binary', isExecutable: false };
}

function buildHexPreview(bytes: Uint8Array): string {
  const slice = bytes.slice(0, 128);
  const lines: string[] = [];
  for (let offset = 0; offset < slice.length; offset += 16) {
    const chunk = slice.slice(offset, offset + 16);
    const addr = offset.toString(16).padStart(4, '0');
    const hex = Array.from(chunk)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ')
      .padEnd(16 * 3 - 1, ' ');
    const ascii = Array.from(chunk)
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'))
      .join('');
    lines.push(`${addr}  ${hex}  |${ascii}|`);
  }
  return lines.join('\n');
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const hashBuffer = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function inspectDownloadedFile(
  bytes: Uint8Array,
  filename: string,
  declaredMime: string
): Promise<FileInspectionReport> {
  const extension = extractFileExtension(filename);
  const sha256 = await computeSha256Hex(bytes);
  const magic = detectMagicSignature(bytes, extension);

  const riskNotes: string[] = [];
  let mismatchWarning: string | null = null;
  let riskLevel: FileRiskLevel = 'safe';

  // Detect double-extension masquerading (e.g., invoice.pdf.exe)
  const parts = filename.toLowerCase().split('.');
  if (parts.length >= 3 && HIGH_RISK_EXTENSIONS.has(parts[parts.length - 1])) {
    riskLevel = 'high-risk';
    riskNotes.push(`Double extension detected (.${parts[parts.length - 2]}.${parts[parts.length - 1]}).`);
  }

  if (magic.isExecutable) {
    riskLevel = 'high-risk';
    riskNotes.push(`File header matches an executable format (${magic.label}). Verify publisher & SHA-256 before running.`);
  }

  if (HIGH_RISK_EXTENSIONS.has(extension)) {
    riskLevel = 'high-risk';
    riskNotes.push(`Extension .${extension} can execute code or scripts on your operating system.`);
  } else if (CAUTION_EXTENSIONS.has(extension) && riskLevel !== 'high-risk') {
    riskLevel = 'caution';
    riskNotes.push(`Extension .${extension} may contain active scripts, macros, or nested files.`);
  }

  // Check magic-byte vs extension mismatch
  if (magic.isExecutable && !HIGH_RISK_EXTENSIONS.has(extension) && extension) {
    mismatchWarning = `File claims to be .${extension} but its binary header is ${magic.label}.`;
    riskLevel = 'high-risk';
    riskNotes.push(mismatchWarning);
  } else if (extension === 'pdf' && !magic.label.startsWith('PDF')) {
    mismatchWarning = `Extension is .pdf, but detected header is ${magic.label}.`;
    if (riskLevel === 'safe') riskLevel = 'caution';
    riskNotes.push(mismatchWarning);
  } else if (
    (extension === 'png' || extension === 'jpg' || extension === 'jpeg' || extension === 'gif' || extension === 'webp') &&
    magic.category !== 'image'
  ) {
    mismatchWarning = `Extension is .${extension}, but detected header is ${magic.label}.`;
    if (riskLevel === 'safe') riskLevel = 'caution';
    riskNotes.push(mismatchWarning);
  }

  if (riskNotes.length === 0) {
    riskNotes.push('Binary header matches file type with no executable signatures found.');
  }

  let textPreview: string | null = null;
  if (magic.category === 'text') {
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 4096));
    textPreview = decoded;
  }

  return {
    sha256,
    detectedSignature: magic.label,
    detectedCategory: magic.category,
    declaredMime: declaredMime || 'application/octet-stream',
    extension: extension || 'none',
    mismatchWarning,
    riskLevel,
    riskNotes,
    hexPreview: buildHexPreview(bytes),
    textPreview,
    inspectedAt: Date.now(),
  };
}

export function triggerBrowserSave(bytes: Uint8Array, filename: string, mimeType: string) {
  const safeName = sanitizeDownloadFilename(filename);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType || 'application/octet-stream' });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}
