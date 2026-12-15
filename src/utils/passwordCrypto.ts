import { EncryptedVaultBlob, PasswordEntry } from '../types/browser';

const PBKDF2_ITERATIONS = 210000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function generateSaltBase64(): string {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  return bytesToBase64(salt);
}

export async function deriveVaultKey(
  masterPassword: string,
  saltBase64: string,
  iterations = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(masterPassword),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const saltBytes = base64ToBytes(saltBase64);
  const saltBuffer = saltBytes.buffer.slice(
    saltBytes.byteOffset,
    saltBytes.byteOffset + saltBytes.byteLength
  ) as ArrayBuffer;

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptVaultEntries(
  entries: PasswordEntry[],
  key: CryptoKey,
  saltBase64: string,
  iterations = PBKDF2_ITERATIONS
): Promise<EncryptedVaultBlob> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);

  const encoder = new TextEncoder();
  const plaintext = encoder.encode(JSON.stringify({ entries }));

  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext
  );

  return {
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations,
    salt: saltBase64,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
    updatedAt: Date.now(),
  };
}

export async function decryptVaultEntries(
  blob: EncryptedVaultBlob,
  masterPassword: string
): Promise<{ entries: PasswordEntry[]; key: CryptoKey }> {
  if (!blob || blob.version !== 1 || !blob.salt || !blob.iv || !blob.ciphertext) {
    throw new Error('Encrypted vault data is corrupted or invalid.');
  }

  const iterations = typeof blob.iterations === 'number' && blob.iterations >= 100000
    ? blob.iterations
    : PBKDF2_ITERATIONS;

  const key = await deriveVaultKey(masterPassword, blob.salt, iterations);
  const ivBytes = base64ToBytes(blob.iv);
  const cipherBytes = base64ToBytes(blob.ciphertext);

  const ivBuffer = ivBytes.buffer.slice(
    ivBytes.byteOffset,
    ivBytes.byteOffset + ivBytes.byteLength
  ) as ArrayBuffer;
  const cipherBuffer = cipherBytes.buffer.slice(
    cipherBytes.byteOffset,
    cipherBytes.byteOffset + cipherBytes.byteLength
  ) as ArrayBuffer;

  try {
    const decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBuffer },
      key,
      cipherBuffer
    );
    const decoded = new TextDecoder().decode(decryptedBuffer);
    const parsed = JSON.parse(decoded) as { entries?: PasswordEntry[] };
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
    return { entries, key };
  } catch {
    throw new Error('Incorrect master passphrase. Please try again.');
  }
}

export interface PasswordGenOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
}

function secureRandomIndex(max: number): number {
  const range = Math.floor(0xffffffff / max) * max;
  const buf = new Uint32Array(1);
  let val = 0;
  do {
    crypto.getRandomValues(buf);
    val = buf[0];
  } while (val >= range);
  return val % max;
}

export function generateStrongPassword(options: PasswordGenOptions): string {
  const length = Math.max(8, Math.min(48, Math.round(options.length)));
  const sets: string[] = [];
  if (options.uppercase) sets.push('ABCDEFGHJKLMNPQRSTUVWXYZ');
  if (options.lowercase) sets.push('abcdefghijkmnopqrstuvwxyz');
  if (options.numbers) sets.push('23456789');
  if (options.symbols) sets.push('!@#$%^&*()-_=+[]{}');

  if (sets.length === 0) {
    sets.push('abcdefghijkmnopqrstuvwxyz', '23456789');
  }

  const allChars = sets.join('');
  const chars: string[] = [];

  // Guarantee at least one character from each enabled set
  for (const set of sets) {
    if (chars.length < length) {
      chars.push(set[secureRandomIndex(set.length)]);
    }
  }

  while (chars.length < length) {
    chars.push(allChars[secureRandomIndex(allChars.length)]);
  }

  // Fisher-Yates shuffle using crypto.getRandomValues
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = secureRandomIndex(i + 1);
    const temp = chars[i];
    chars[i] = chars[j];
    chars[j] = temp;
  }

  return chars.join('');
}

export function evaluatePasswordStrength(password: string): {
  label: 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  score: 1 | 2 | 3 | 4;
  colorClass: string;
} {
  if (!password || password.length < 8) {
    return { label: 'Weak', score: 1, colorClass: 'bg-red-500' };
  }
  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/[0-9]/.test(password)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(password)) pool += 24;

  const entropy = password.length * Math.log2(Math.max(pool, 10));
  if (entropy >= 80) {
    return { label: 'Very Strong', score: 4, colorClass: 'bg-emerald-600' };
  }
  if (entropy >= 58) {
    return { label: 'Strong', score: 3, colorClass: 'bg-sky-600' };
  }
  if (entropy >= 40) {
    return { label: 'Fair', score: 2, colorClass: 'bg-amber-500' };
  }
  return { label: 'Weak', score: 1, colorClass: 'bg-red-500' };
}

export function normalizeDomain(input: string): string {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return trimmed.replace(/^https?:\/\//i, '').replace(/^www\./, '').split('/')[0];
  }
}

export function findMatchingCredentials(
  entries: PasswordEntry[],
  urlOrHost: string
): PasswordEntry[] {
  const host = normalizeDomain(urlOrHost);
  if (!host || host.startsWith('omara')) return [];
  return entries.filter((entry) => {
    const entryHost = normalizeDomain(entry.domain);
    if (!entryHost) return false;
    return (
      host === entryHost ||
      host.endsWith(`.${entryHost}`) ||
      entryHost.endsWith(`.${host}`)
    );
  });
}

/**
 * Safely populates login/email/password inputs in an already-sanitized static HTML
 * snapshot so users can see autofill reflected immediately in Original Layout mode
 * without enabling scripts inside the sandboxed iframe.
 */
export function applyAutofillToSanitizedHtml(
  sanitizedHtml: string,
  username: string,
  password: string
): string {
  if (!sanitizedHtml || typeof DOMParser === 'undefined') return sanitizedHtml;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(sanitizedHtml, 'text/html');
    const inputs = Array.from(doc.querySelectorAll('input'));
    let filledUser = false;
    let filledPass = false;

    for (const input of inputs) {
      const type = (input.getAttribute('type') || 'text').toLowerCase();
      const hint = `${input.getAttribute('name') || ''} ${input.getAttribute('id') || ''} ${
        input.getAttribute('autocomplete') || ''
      } ${input.getAttribute('placeholder') || ''}`.toLowerCase();

      if (type === 'password' && !filledPass) {
        input.setAttribute('value', password);
        input.setAttribute('style', 'outline: 2px solid #0284c7; background: #f0f9ff;');
        filledPass = true;
      } else if (
        (type === 'email' ||
          (type === 'text' && /(user|email|login|account|id|phone)/.test(hint))) &&
        !filledUser
      ) {
        input.setAttribute('value', username);
        input.setAttribute('style', 'outline: 2px solid #0284c7; background: #f0f9ff;');
        filledUser = true;
      }
    }

    return '<!doctype html>\n' + doc.documentElement.outerHTML;
  } catch {
    return sanitizedHtml;
  }
}
