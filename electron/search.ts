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

const OFFICIAL_SITE_DIRECTORY: Record<
  string,
  { title: string; url: string; displayUrl: string; snippet: string }
> = {
  youtube: {
    title: 'YouTube — Watch Videos, Music & Live Streams',
    url: 'https://www.youtube.com/',
    displayUrl: 'youtube.com',
    snippet: 'Open YouTube directly with Omara ad & tracker blocking enabled.',
  },
  wikipedia: {
    title: 'Wikipedia — The Free Encyclopedia',
    url: 'https://www.wikipedia.org/',
    displayUrl: 'wikipedia.org',
    snippet: 'Browse Wikipedia freely with zero trackers or ads.',
  },
  google: {
    title: 'Google',
    url: 'https://www.google.com/',
    displayUrl: 'google.com',
    snippet: 'Search the web on Google.',
  },
  gmail: {
    title: 'Gmail — Email by Google',
    url: 'https://mail.google.com/',
    displayUrl: 'mail.google.com',
    snippet: 'Sign in and read your Gmail inbox.',
  },
  github: {
    title: 'GitHub — Code Hosting & Collaboration',
    url: 'https://github.com/',
    displayUrl: 'github.com',
    snippet: 'Explore repositories, issues, and open-source software on GitHub.',
  },
  reddit: {
    title: 'Reddit — Dive into anything',
    url: 'https://www.reddit.com/',
    displayUrl: 'reddit.com',
    snippet: 'Browse communities, discussions, and news on Reddit.',
  },
  netflix: {
    title: 'Netflix — Watch TV Shows & Movies',
    url: 'https://www.netflix.com/',
    displayUrl: 'netflix.com',
    snippet: 'Stream movies, series, and documentaries on Netflix.',
  },
  spotify: {
    title: 'Spotify — Web Player: Music for everyone',
    url: 'https://open.spotify.com/',
    displayUrl: 'open.spotify.com',
    snippet: 'Listen to music and podcasts in the Spotify Web Player.',
  },
  twitch: {
    title: 'Twitch — Live Streaming',
    url: 'https://www.twitch.tv/',
    displayUrl: 'twitch.tv',
    snippet: 'Watch live gaming, music, and creator streams on Twitch.',
  },
  amazon: {
    title: 'Amazon',
    url: 'https://www.amazon.com/',
    displayUrl: 'amazon.com',
    snippet: 'Shop online at Amazon.',
  },
  instagram: {
    title: 'Instagram',
    url: 'https://www.instagram.com/',
    displayUrl: 'instagram.com',
    snippet: 'Open Instagram in Omara Private Browser.',
  },
  whatsapp: {
    title: 'WhatsApp Web',
    url: 'https://web.whatsapp.com/',
    displayUrl: 'web.whatsapp.com',
    snippet: 'Send and receive WhatsApp messages directly in your browser.',
  },
  discord: {
    title: 'Discord — Talk, Chat & Hang Out',
    url: 'https://discord.com/app',
    displayUrl: 'discord.com/app',
    snippet: 'Open Discord in your browser.',
  },
  chatgpt: {
    title: 'ChatGPT',
    url: 'https://chatgpt.com/',
    displayUrl: 'chatgpt.com',
    snippet: 'Chat with ChatGPT directly in a tab.',
  },
  claude: {
    title: 'Claude AI',
    url: 'https://claude.ai/',
    displayUrl: 'claude.ai',
    snippet: 'Chat with Claude AI directly in a tab.',
  },
  maps: {
    title: 'Google Maps',
    url: 'https://maps.google.com/',
    displayUrl: 'maps.google.com',
    snippet: 'Explore maps, directions, and local places.',
  },
  twitter: {
    title: 'X (formerly Twitter)',
    url: 'https://x.com/',
    displayUrl: 'x.com',
    snippet: 'Open X in Omara Private Browser.',
  },
  x: {
    title: 'X (formerly Twitter)',
    url: 'https://x.com/',
    displayUrl: 'x.com',
    snippet: 'Open X in Omara Private Browser.',
  },
};

async function fetchDuckDuckGoLiteResults(
  query: string,
  familySafe: boolean
): Promise<OmaraSearchResultItem[]> {
  const url = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}${
    familySafe ? '&kp=1' : ''
  }`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await globalThis.fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
        Accept: 'text/html',
        DNT: '1',
      },
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    const $ = cheerio.load(html);
    const items: OmaraSearchResultItem[] = [];
    const seen = new Set<string>();

    $('a.result-link').each((_, el) => {
      const linkEl = $(el);
      const cleanUrl = unwrapRedirectUrl(linkEl.attr('href') || '');
      const title = linkEl.text().replace(/\s+/g, ' ').trim();
      if (!cleanUrl || !title || seen.has(cleanUrl)) return;
      if (familySafe && isFamilySafeBlocked(`${cleanUrl} ${title}`)) return;
      seen.add(cleanUrl);
      const snippet = linkEl
        .closest('tr')
        .next('tr')
        .find('.result-snippet')
        .text()
        .replace(/\s+/g, ' ')
        .trim();
      let displayUrl = cleanUrl;
      try {
        const u = new URL(cleanUrl);
        displayUrl = `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : u.pathname}`;
      } catch {
        // keep cleanUrl
      }
      items.push({
        title,
        url: cleanUrl,
        displayUrl: displayUrl.slice(0, 72),
        snippet,
        source: 'Omara Web Index',
      });
    });

    return items.slice(0, 15);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWikipediaMultiResults(query: string): Promise<OmaraSearchResultItem[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const resp = await globalThis.fetch(
      `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
        query
      )}&limit=6&namespace=0&format=json`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': 'OmaraPrivateBrowser/1.3 (privacy-meta-search)' },
      }
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as [string, string[], string[], string[]];
    const titles = data?.[1] || [];
    const snippets = data?.[2] || [];
    const urls = data?.[3] || [];
    const out: OmaraSearchResultItem[] = [];
    for (let i = 0; i < titles.length; i++) {
      const url = urls[i];
      if (!url) continue;
      out.push({
        title: `${titles[i]} — Wikipedia`,
        url,
        displayUrl: url.replace(/^https?:\/\//, '').slice(0, 72),
        snippet: snippets[i] || `Read the Wikipedia article about ${titles[i]}.`,
        source: 'Wikipedia',
      });
    }
    return out;
  } catch {
    return [];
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

  let results = [...ddg.results];

  // Fallback #1: DuckDuckGo Lite if primary HTML index was rate-limited or empty
  if (results.length === 0) {
    const liteResults = await fetchDuckDuckGoLiteResults(query, familySafe);
    results = [...liteResults];
  }

  // Fallback #2: Wikipedia multi-result search if still sparse
  if (results.length < 3) {
    const wikiMulti = await fetchWikipediaMultiResults(query);
    for (const item of wikiMulti) {
      if (!results.some((r) => r.url === item.url)) {
        results.push(item);
      }
    }
  }

  // Ensure Wikipedia summary article is present
  if (wiki && !results.some((r) => r.url === wiki.url)) {
    results.unshift({
      title: `${wiki.title} — Wikipedia`,
      url: wiki.url,
      displayUrl: `en.wikipedia.org/wiki/${wiki.title.replace(/\s+/g, '_')}`,
      snippet: wiki.extract.slice(0, 220),
      source: 'Wikipedia',
    });
  }

  // Put Official Site result right at #1 for direct brand searches like "youtube" or "wikipedia"
  const normalizedKey = query.toLowerCase().replace(/^www\.|\.com$|\.org$/g, '').trim();
  const official = OFFICIAL_SITE_DIRECTORY[normalizedKey];
  if (official && !results.some((r) => r.url.replace(/\/$/, '') === official.url.replace(/\/$/, ''))) {
    results.unshift({
      ...official,
      source: 'Official Site',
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
