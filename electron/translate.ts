/**
 * Zero-API-key, zero-cookie private batch translator for Omara Desktop Chromium tabs.
 * Batches page text segments cleanly using a unique separator and preserves structure.
 */
const SEPARATOR = '\n⟦OMARA_SEG⟧\n';
const MAX_BATCH_CHARS = 3200;

async function translateSingleBatch(
  segments: string[],
  targetCode: string
): Promise<{ translated: string[]; detectedLang?: string }> {
  const joined = segments.join(SEPARATOR);
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
    targetCode
  )}&dt=t&q=${encodeURIComponent(joined)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const resp = await globalThis.fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
        DNT: '1',
      },
    });
    if (!resp.ok) {
      throw new Error(`Translation service returned HTTP ${resp.status}`);
    }
    const data = (await resp.json()) as [Array<[string, string]>, unknown, string?];
    const combined = Array.isArray(data?.[0])
      ? data[0].map((part) => (Array.isArray(part) ? part[0] || '' : '')).join('')
      : '';
    const detectedLang = typeof data?.[2] === 'string' ? data[2] : undefined;

    const parts = combined.split(/\s*⟦\s*OMARA_SEG\s*⟧\s*/g);
    if (parts.length === segments.length) {
      return { translated: parts.map((p) => p.trim()), detectedLang };
    }

    // Fallback: translate individually if separator count drifted
    const fallbackOut: string[] = [];
    for (const seg of segments) {
      const singleUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
        targetCode
      )}&dt=t&q=${encodeURIComponent(seg)}`;
      const r = await globalThis.fetch(singleUrl, { headers: { DNT: '1' } });
      if (!r.ok) {
        fallbackOut.push(seg);
        continue;
      }
      const d = (await r.json()) as [Array<[string, string]>];
      const text = Array.isArray(d?.[0])
        ? d[0].map((part) => (Array.isArray(part) ? part[0] || '' : '')).join('')
        : seg;
      fallbackOut.push(text.trim() || seg);
    }
    return { translated: fallbackOut, detectedLang };
  } finally {
    clearTimeout(timer);
  }
}

export async function translateTextBatch(
  texts: string[],
  targetCode: string
): Promise<{ translations: string[]; detectedLang: string }> {
  if (!Array.isArray(texts) || texts.length === 0) {
    return { translations: [], detectedLang: 'auto' };
  }

  const batches: string[][] = [];
  let current: string[] = [];
  let currentLen = 0;

  for (const raw of texts) {
    const clean = (raw || '').slice(0, 1200);
    if (current.length > 0 && currentLen + clean.length + SEPARATOR.length > MAX_BATCH_CHARS) {
      batches.push(current);
      current = [];
      currentLen = 0;
    }
    current.push(clean);
    currentLen += clean.length + SEPARATOR.length;
  }
  if (current.length > 0) batches.push(current);

  const translations: string[] = [];
  let detectedLang = 'auto';

  for (const batch of batches) {
    const res = await translateSingleBatch(batch, targetCode);
    if (res.detectedLang && detectedLang === 'auto') {
      detectedLang = res.detectedLang;
    }
    translations.push(...res.translated);
  }

  return { translations, detectedLang };
}
