import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import type { DesktopBlockedEvent, DesktopShieldConfig, RequestEvaluation } from './adblock';

interface RustShieldExports {
  memory: WebAssembly.Memory;
  omara_alloc: (len: number) => number;
  omara_dealloc: (ptr: number, len: number) => void;
  omara_load_filter_list: (ptr: number, len: number) => number;
  omara_get_rule_count: () => number;
  omara_set_config: (
    flags: number,
    customPtr: number,
    customLen: number,
    pausedPtr: number,
    pausedLen: number
  ) => void;
  omara_evaluate_request: (
    urlPtr: number,
    urlLen: number,
    rtPtr: number,
    rtLen: number,
    pagePtr: number,
    pageLen: number
  ) => number;
  omara_result_ptr: () => number;
  omara_is_third_party: (
    urlPtr: number,
    urlLen: number,
    pagePtr: number,
    pageLen: number
  ) => number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let wasmExports: RustShieldExports | null = null;
let loadedRuleCount = 0;

const COMMUNITY_FILTER_URLS = [
  'https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=0&mimetype=plaintext',
  'https://easylist.to/easylist/easylist.txt',
  'https://easylist.to/easylist/easyprivacy.txt',
];

function writeUtf8ToWasm(exports: RustShieldExports, text: string): { ptr: number; len: number } {
  const bytes = encoder.encode(text);
  if (bytes.length === 0) return { ptr: 0, len: 0 };
  const ptr = exports.omara_alloc(bytes.length);
  new Uint8Array(exports.memory.buffer, ptr, bytes.length).set(bytes);
  return { ptr, len: bytes.length };
}

function freeWasmBuf(exports: RustShieldExports, buf: { ptr: number; len: number }): void {
  if (buf.ptr !== 0 && buf.len > 0) {
    exports.omara_dealloc(buf.ptr, buf.len);
  }
}

export function initRustShield(wasmPath: string): boolean {
  try {
    const unpacked = wasmPath.replace(/app\.asar([/\\])/, 'app.asar.unpacked$1');
    const resolved = fsSync.existsSync(unpacked)
      ? unpacked
      : fsSync.existsSync(wasmPath)
        ? wasmPath
        : '';
    if (!resolved) return false;

    const bytes = fsSync.readFileSync(resolved);
    const mod = new WebAssembly.Module(bytes);
    const instance = new WebAssembly.Instance(mod, {});
    wasmExports = instance.exports as unknown as RustShieldExports;
    loadedRuleCount = wasmExports.omara_get_rule_count();
    return true;
  } catch {
    wasmExports = null;
    return false;
  }
}

export function isRustShieldActive(): boolean {
  return wasmExports !== null;
}

export function getRustShieldRuleCount(): number {
  if (!wasmExports) return 0;
  return loadedRuleCount || wasmExports.omara_get_rule_count();
}

export function syncRustShieldConfig(config: DesktopShieldConfig): void {
  if (!wasmExports) return;
  let flags = 0;
  if (config.enabled) flags |= 1 << 0;
  if (config.blockAds) flags |= 1 << 1;
  if (config.blockTrackers) flags |= 1 << 2;
  if (config.blockSocial) flags |= 1 << 3;
  if (config.stripUtm) flags |= 1 << 4;
  if (config.httpsOnly) flags |= 1 << 5;
  if (config.familySafe) flags |= 1 << 6;

  const customText = (config.customBlockedDomains || []).join('\n');
  const pausedText = (config.pausedHosts || []).join('\n');

  const customBuf = writeUtf8ToWasm(wasmExports, customText);
  const pausedBuf = writeUtf8ToWasm(wasmExports, pausedText);
  try {
    wasmExports.omara_set_config(
      flags,
      customBuf.ptr,
      customBuf.len,
      pausedBuf.ptr,
      pausedBuf.len
    );
  } finally {
    freeWasmBuf(wasmExports, customBuf);
    freeWasmBuf(wasmExports, pausedBuf);
  }
}

export function loadFilterTextIntoRust(filterText: string): number {
  if (!wasmExports || !filterText) return loadedRuleCount;
  const buf = writeUtf8ToWasm(wasmExports, filterText);
  try {
    loadedRuleCount = wasmExports.omara_load_filter_list(buf.ptr, buf.len);
    return loadedRuleCount;
  } finally {
    freeWasmBuf(wasmExports, buf);
  }
}

/**
 * Loads cached EasyList + EasyPrivacy + Peter Lowe lists into Rust immediately,
 * and silently refreshes the cache in the background if older than 24 hours.
 */
export async function loadCommunityFilterListsIntoRust(userDataDir: string): Promise<number> {
  if (!wasmExports) return 0;
  const cacheFile = path.join(userDataDir, 'omara-rust-easylist-v1.txt');
  let needsRefresh = true;

  try {
    const stat = await fs.stat(cacheFile);
    const ageMs = Date.now() - stat.mtimeMs;
    const cachedText = await fs.readFile(cacheFile, 'utf8');
    if (cachedText.length > 1024) {
      loadFilterTextIntoRust(cachedText);
      if (ageMs < 24 * 60 * 60 * 1000) {
        needsRefresh = false;
      }
    }
  } catch {
    // No cache yet — will fetch fresh lists
  }

  if (!needsRefresh) {
    return getRustShieldRuleCount();
  }

  const fetchedChunks: string[] = [];
  for (const listUrl of COMMUNITY_FILTER_URLS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const resp = await globalThis.fetch(listUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': 'OmaraPrivateBrowser/1.4 (Rust-Shield)' },
      });
      if (resp.ok) {
        const text = await resp.text();
        if (text.length > 500) {
          fetchedChunks.push(text);
        }
      }
    } catch {
      // Offline or blocked — keep going gracefully
    } finally {
      clearTimeout(timer);
    }
  }

  if (fetchedChunks.length > 0) {
    const combined = fetchedChunks.join('\n');
    loadFilterTextIntoRust(combined);
    try {
      await fs.writeFile(cacheFile, combined, 'utf8');
    } catch {
      // Non-fatal cache write failure
    }
  }

  return getRustShieldRuleCount();
}

export function evaluateRequestWithRust(
  rawUrl: string,
  resourceType: string,
  pageUrl: string
): RequestEvaluation | null {
  if (!wasmExports) return null;

  const urlBuf = writeUtf8ToWasm(wasmExports, rawUrl);
  const rtBuf = writeUtf8ToWasm(wasmExports, resourceType);
  const pageBuf = writeUtf8ToWasm(wasmExports, pageUrl);

  try {
    const outLen = wasmExports.omara_evaluate_request(
      urlBuf.ptr,
      urlBuf.len,
      rtBuf.ptr,
      rtBuf.len,
      pageBuf.ptr,
      pageBuf.len
    );

    // Fast path: Rust returns 0 for allow with zero JSON serialization
    if (outLen === 0) {
      return { action: 'allow' };
    }

    const outPtr = wasmExports.omara_result_ptr();
    const slice = new Uint8Array(wasmExports.memory.buffer, outPtr, outLen);
    const parsed = JSON.parse(decoder.decode(slice)) as {
      action: 'allow' | 'cancel' | 'redirect';
      redirectURL?: string;
      category?: DesktopBlockedEvent['category'];
      target?: string;
      host?: string;
      pageHost?: string;
      reason?: string;
    };

    const event: DesktopBlockedEvent | undefined =
      parsed.category && parsed.target
        ? {
            category: parsed.category,
            target: parsed.target,
            host: parsed.host || '',
            pageHost: parsed.pageHost || '',
            reason: parsed.reason || 'Blocked by Omara Rust Shield',
            timestamp: Date.now(),
          }
        : undefined;

    return {
      action: parsed.action,
      redirectURL: parsed.redirectURL,
      event,
    };
  } catch {
    return null;
  } finally {
    freeWasmBuf(wasmExports, urlBuf);
    freeWasmBuf(wasmExports, rtBuf);
    freeWasmBuf(wasmExports, pageBuf);
  }
}

export function isThirdPartyWithRust(rawUrl: string, pageUrl: string): boolean | null {
  if (!wasmExports) return null;
  const urlBuf = writeUtf8ToWasm(wasmExports, rawUrl);
  const pageBuf = writeUtf8ToWasm(wasmExports, pageUrl);
  try {
    return wasmExports.omara_is_third_party(urlBuf.ptr, urlBuf.len, pageBuf.ptr, pageBuf.len) === 1;
  } catch {
    return null;
  } finally {
    freeWasmBuf(wasmExports, urlBuf);
    freeWasmBuf(wasmExports, pageBuf);
  }
}
