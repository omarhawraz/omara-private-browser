import * as cheerio from 'cheerio';
import { FAMILY_SAFE_BLOCKED_TERMS, stripTrackingParamsFromUrl } from './adblock';

export interface OmaraSearchResultItem {
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
  source: string;
}

export interface OmaraInstantAnswer {
  title: string;
  description?: string;
  extract: string;
  url: string;
  thumbnail?: string;
  source: string;
}

export interface OmaraSearchResponse {
  query: string;
  results: OmaraSearchResultItem[];
  adsRemoved: number;
  instantAnswer?: OmaraInstantAnswer | null;
}

function unwrapRedirectUrl(rawHref: string): string | null {
  if (!rawHref) return null;
  let href = rawHref.trim();
  if (href.startsWith('//')) href = `https:${href}`;

  try {
    const parsed = new URL(href, 'https://duckduckgo.com');
    const uddg = parsed.searchParams.get('uddg');
    if (uddg && /^https?:\/\//i.test(uddg)) {
      return stripTrackingParamsFromUrl(uddg).cleanedUrl;
    }
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      if (parsed.hostname.includes('duckduckgo.com') && parsed.pathname.startsWith('/y.js')) {
        return null; // Sponsored ad redirect
      }
      return stripTrackingParamsFromUrl(parsed.toString()).cleanedUrl;
    }
  } catch {
    return null;
  }
  return null;
}

function isFamilySafeBlocked(text: string): boolean {
  const lower = text.toLowerCase();
  return FAMILY_SAFE_BLOCKED_TERMS.some((term) => lower.includes(term));
}

async function fetchDuckDuckGoResults(
  query: string,
  familySafe: boolean
): Promise<{ results: OmaraSearchResultItem[]; adsRemoved: number }> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}${
    familySafe ? '&kp=1' : ''
  }`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const resp = await globalThis.fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
        DNT: '1',
      },
    });
    if (!resp.ok) return { results: [], adsRemoved: 0 };
    const html = await resp.text();
    const $ = cheerio.load(html);

    const results: OmaraSearchResultItem[] = [];
    const seen = new Set<string>();
    let adsRemoved = 0;

    $('.result, .web-result').each((_, el) => {
      const node = $(el);
      if (
        node.hasClass('result--ad') ||
        node.find('.badge--ad').length > 0 ||
        node.find('a[href*="/y.js"]').length > 0
      ) {
        adsRemoved += 1;
        return;
      }

      const linkEl = node.find('a.result__a').first();
      const rawHref = linkEl.attr('href') || '';
      const cleanUrl = unwrapRedirectUrl(rawHref);
      if (!cleanUrl || seen.has(cleanUrl)) return;

      const title = linkEl.text().replace(/\s+/g, ' ').trim();
      const snippet = node.find('.result__snippet').first().text().replace(/\s+/g, ' ').trim();
      if (!title) return;

      if (familySafe && isFamilySafeBlocked(`${cleanUrl} ${title} ${snippet}`)) {
        return;
      }

      seen.add(cleanUrl);
      let displayUrl = cleanUrl;
      try {
        const u = new URL(cleanUrl);
        displayUrl = `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : u.pathname}`;
      } catch {
        // keep cleanUrl
      }

      results.push({
        title,
        url: cleanUrl,
        displayUrl: displayUrl.slice(0, 72),
        snippet,
        source: 'Omara Web Index',
      });
    });

    return { results: results.slice(0, 18), adsRemoved };
  } catch {
    return { results: [], adsRemoved: 0 };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWikipediaSummary(query: string): Promise<OmaraInstantAnswer | null> {
  const cleaned = query.trim();
  if (!cleaned || cleaned.length > 80) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    // Use Wikipedia opensearch to find exact canonical title first
    const searchResp = await globalThis.fetch(
      `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
        cleaned
      )}&limit=1&namespace=0&format=json`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': 'OmaraPrivateBrowser/1.2 (privacy-meta-search)' },
      }
    );
    if (!searchResp.ok) return null;
    const osData = (await searchResp.json()) as [string, string[], string[], string[]];
    const matchedTitle = osData?.[1]?.[0];
    if (!matchedTitle) return null;

    const summaryResp = await globalThis.fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(matchedTitle)}`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': 'OmaraPrivateBrowser/1.2 (privacy-meta-search)' },
      }
    );
    if (!summaryResp.ok) return null;
    const sum = (await summaryResp.json()) as {
      type?: string;
      title?: string;
      description?: string;
      extract?: string;
      thumbnail?: { source?: string };
      content_urls?: { desktop?: { page?: string } };
    };

    if (sum.type === 'disambiguation' || !sum.extract || sum.extract.length < 40) {
      return null;
    }

    return {
      title: sum.title || matchedTitle,
      description: sum.description,
      extract: sum.extract,
      url:
        sum.content_urls?.desktop?.page ||
        `https://en.wikipedia.org/wiki/${encodeURIComponent(matchedTitle)}`,
      thumbnail: sum.thumbnail?.source,
      source: 'Wikipedia Instant Card',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function runOmaraPrivateSearch(
  rawQuery: string,
  familySafe = false
): Promise<OmaraSearchResponse> {
  const query = rawQuery.trim();
  if (!query) {
    return { query: '', results: [], adsRemoved: 0, instantAnswer: null };
  }

  if (familySafe && isFamilySafeBlocked(query)) {
    return {
      query,
      results: [],
      adsRemoved: 0,
      instantAnswer: null,
    };
  }

  const [ddg, wiki] = await Promise.all([
    fetchDuckDuckGoResults(query, familySafe),
    fetchWikipediaSummary(query),
  ]);

  const results = [...ddg.results];

  // Ensure Wikipedia article is also available as a clean result if DuckDuckGo returned few items
  if (wiki && !results.some((r) => r.url === wiki.url)) {
    results.unshift({
      title: `${wiki.title} — Wikipedia`,
      url: wiki.url,
      displayUrl: `en.wikipedia.org/wiki/${wiki.title.replace(/\s+/g, '_')}`,
      snippet: wiki.extract.slice(0, 220),
      source: 'Wikipedia',
    });
  }

  return {
    query,
    results,
    adsRemoved: ddg.adsRemoved,
    instantAnswer: wiki,
  };
}

export async function fetchPrivateSearchSuggestions(rawQuery: string): Promise<string[]> {
  const query = rawQuery.trim();
  if (!query || query.length > 120) return [];
  if (/^https?:\/\//i.test(query) || query.startsWith('omara://')) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const resp = await globalThis.fetch(
      `https://duckduckgo.com/ac/?q=${encodeURIComponent(query)}&type=list`,
      {
        method: 'GET',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
          Accept: 'application/json',
          DNT: '1',
        },
      }
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as [string, string[]];
    if (!Array.isArray(data?.[1])) return [];
    return data[1]
      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      .slice(0, 8);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
