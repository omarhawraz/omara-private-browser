import 'dotenv/config';
import express from 'express';
import path from 'path';
import dns from 'dns/promises';
import net from 'net';
import * as cheerio from 'cheerio';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const PORT = 3000;
const MAX_RESPONSE_BYTES = 2.5 * 1024 * 1024; // 2.5 MB cap
const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 5;

const AD_DOMAINS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'pagead2.googlesyndication.com',
  'adnxs.com',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
  'criteo.net',
  'pubmatic.com',
  'rubiconproject.com',
  'openx.net',
  'amazon-adsystem.com',
  'advertising.com',
  'moatads.com',
  'casalemedia.com',
  'mediavine.com',
  'adthrive.com',
  'mgid.com',
  'revcontent.com',
  'zedo.com',
  'bidswitch.net',
  'popads.net',
  'propellerads.com',
];

const TRACKER_DOMAINS = [
  'google-analytics.com',
  'googletagmanager.com',
  'analytics.google.com',
  'scorecardresearch.com',
  'hotjar.com',
  'mixpanel.com',
  'segment.com',
  'segment.io',
  'fullstory.com',
  'clarity.ms',
  'quantserve.com',
  'chartbeat.com',
  'chartbeat.net',
  'optimizely.com',
  'newrelic.com',
  'nr-data.net',
  'amplitude.com',
  'heapanalytics.com',
  'mouseflow.com',
  'crazyegg.com',
  'kissmetrics.com',
  'pardot.com',
  'hubspot.com',
  'hs-scripts.com',
  'hs-analytics.net',
  'marketo.net',
  'omtrdc.net',
  'demdex.net',
  'bluekai.com',
  'krxd.net',
  'sentry-cdn.com',
  'bugsnag.com',
  'datadoghq-browser-agent.com',
];

const SOCIAL_TRACKERS = [
  'connect.facebook.net',
  'facebook.com/tr',
  'pixel.facebook.com',
  'ads-twitter.com',
  'analytics.twitter.com',
  'static.ads-twitter.com',
  'px.ads.linkedin.com',
  'snap.licdn.com',
  'analytics.tiktok.com',
  'ct.pinterest.com',
  'sc-static.net',
  'bat.bing.com',
];

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'yclid',
  'mc_cid',
  'mc_eid',
  '_hsenc',
  '_hsmi',
  'igshid',
  'ref_src',
  'ref_url',
  'vero_id',
  'wickedid',
  'oly_anon_id',
  'oly_enc_id',
]);

const AD_SELECTORS = [
  '.adsbygoogle',
  '[data-ad-slot]',
  '[data-ad-client]',
  '[data-ad-unit]',
  '[id*="google_ads"]',
  '[id*="ad-slot"]',
  '[id*="ad_slot"]',
  '[class*="ad-banner"]',
  '[class*="ad-container"]',
  '[class*="ad-wrapper"]',
  '[class*="ad-unit"]',
  '[class*="sponsored-content"]',
  '[class*="taboola"]',
  '[class*="outbrain"]',
  '[aria-label="Advertisement"]',
  '[aria-label="Sponsored"]',
];

const COOKIE_NAG_SELECTORS = [
  '[id*="onetrust"]',
  '[class*="onetrust"]',
  '[id*="cookie-banner"]',
  '[class*="cookie-banner"]',
  '[id*="cookie-consent"]',
  '[class*="cookie-consent"]',
  '[id*="cookie-notice"]',
  '[class*="cookie-notice"]',
  '[id*="gdpr-banner"]',
  '[class*="gdpr-banner"]',
  '[class*="cmp-container"]',
  '[id*="sp_message_container"]',
  '[class*="qc-cmp"]',
  '[id*="CybotCookiebot"]',
];

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  'instance-data',
]);

const FAMILY_SAFE_BLOCKED_TERMS = [
  'pornhub',
  'xvideos',
  'xnxx',
  'xhamster',
  'redtube',
  'youporn',
  'onlyfans',
  'chaturbate',
  'brazzers',
  'bet365',
  'draftkings',
  'fanduel',
  'pokerstars',
  '888casino',
  'stake.com',
];

function matchesFamilySafeBlock(hostOrUrl: string): boolean {
  const lower = hostOrUrl.toLowerCase();
  return FAMILY_SAFE_BLOCKED_TERMS.some((term) => lower.includes(term));
}

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isPrivateIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase().trim();
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateIPv4(mapped);
    }
    return true;
  }
  const firstGroup = normalized.split(':')[0] || '';
  if (firstGroup.startsWith('fc') || firstGroup.startsWith('fd')) return true; // ULA fc00::/7
  if (/^fe[89ab]/.test(firstGroup)) return true; // Link-local fe80::/10
  if (firstGroup.startsWith('ff')) return true; // Multicast ff00::/8
  return false;
}

function isPrivateIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIPv4(ip);
  if (version === 6) return isPrivateIPv6(ip);
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS URLs are permitted.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Credentials in URLs are not allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('Access to local or internal network addresses is blocked.');
  }

  const ipVersion = net.isIP(host);
  if (ipVersion !== 0) {
    if (isPrivateIp(host)) {
      throw new Error('Access to private IP addresses is blocked.');
    }
    return parsed;
  }

  let records: { address: string; family: number }[];
  try {
    records = await dns.lookup(host, { all: true });
  } catch {
    throw new Error(`Could not resolve domain: ${host}`);
  }

  if (!records.length) {
    throw new Error(`Could not resolve domain: ${host}`);
  }

  for (const record of records) {
    if (isPrivateIp(record.address)) {
      throw new Error('Resolved destination points to a private network address.');
    }
  }

  return parsed;
}

async function fetchPublicPage(
  initialUrl: string,
  acceptLanguage = 'en-US,en;q=0.9'
): Promise<{ finalUrl: string; html: string; contentType: string; status: number }> {
  let currentUrl = (await assertSafePublicUrl(initialUrl)).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
          'Accept-Language': acceptLanguage,
          DNT: '1',
          'Sec-GPC': '1',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new Error('Redirect received without destination.');
        }
        const resolvedRedirect = new URL(location, currentUrl).toString();
        currentUrl = (await assertSafePublicUrl(resolvedRedirect)).toString();
        continue;
      }

      const contentType = (response.headers.get('content-type') || 'text/html').toLowerCase();
      if (
        !contentType.includes('text/html') &&
        !contentType.includes('application/xhtml+xml') &&
        !contentType.includes('text/plain')
      ) {
        throw new Error(`Unsupported content type: ${contentType.split(';')[0]}`);
      }

      const reader = response.body?.getReader();
      if (!reader) {
        return { finalUrl: currentUrl, html: '', contentType, status: response.status };
      }

      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_RESPONSE_BYTES) {
            reader.cancel().catch(() => undefined);
            break;
          }
          chunks.push(value);
        }
      }

      const buffer = Buffer.concat(chunks.map((c) => Buffer.from(c)));
      return {
        finalUrl: currentUrl,
        html: buffer.toString('utf-8'),
        contentType,
        status: response.status,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Too many redirects while loading page.');
}

function matchesDomainList(urlOrHost: string, domains: string[]): string | null {
  const lower = urlOrHost.toLowerCase();
  for (const domain of domains) {
    const clean = domain.trim().toLowerCase();
    if (!clean) continue;
    if (lower.includes(clean)) {
      return clean;
    }
  }
  return null;
}

function safeResolveHttpUrl(rawHref: string | undefined, baseUrl: string): string | null {
  if (!rawHref) return null;
  const trimmed = rawHref.trim();
  if (
    !trimmed ||
    trimmed.startsWith('#') ||
    trimmed.toLowerCase().startsWith('javascript:') ||
    trimmed.toLowerCase().startsWith('data:') ||
    trimmed.toLowerCase().startsWith('vbscript:')
  ) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function stripTrackingParamsFromUrl(urlStr: string): { cleaned: string; removedCount: number } {
  try {
    const u = new URL(urlStr);
    let removedCount = 0;
    for (const key of Array.from(u.searchParams.keys())) {
      if (TRACKING_QUERY_PARAMS.has(key.toLowerCase())) {
        u.searchParams.delete(key);
        removedCount++;
      }
    }
    return { cleaned: u.toString(), removedCount };
  } catch {
    return { cleaned: urlStr, removedCount: 0 };
  }
}

interface BlockedEntry {
  category: 'ad' | 'tracker' | 'social' | 'cookie-nag' | 'script' | 'utm-param' | 'custom';
  target: string;
  reason: string;
}

interface ReaderBlock {
  type: 'h1' | 'h2' | 'h3' | 'p' | 'ul' | 'ol' | 'blockquote' | 'code' | 'image' | 'table';
  text?: string;
  items?: string[];
  src?: string;
  alt?: string;
  headers?: string[];
  rows?: string[][];
}

interface ExtractedLink {
  label: string;
  url: string;
}

interface ShieldOptions {
  blockAds: boolean;
  blockTrackers: boolean;
  blockSocial: boolean;
  blockCookieNags: boolean;
  stripUtm: boolean;
  customBlockedDomains: string[];
}

interface YouTubeVideoItem {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  thumbnail: string;
  url: string;
}

interface YouTubePageData {
  mode: 'watch' | 'browse' | 'search';
  videoId?: string;
  query?: string;
  channel?: string;
  videos: YouTubeVideoItem[];
}

function isYouTubeHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === 'youtube.com' ||
    h === 'www.youtube.com' ||
    h === 'm.youtube.com' ||
    h === 'music.youtube.com' ||
    h === 'youtu.be'
  );
}

function extractYouTubeVideoId(urlStr: string): string | null {
  try {
    const u = new URL(urlStr);
    const h = u.hostname.toLowerCase();
    if (h === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (isYouTubeHost(h)) {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const shorts = u.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
      if (shorts?.[1]) return shorts[1];
    }
  } catch {
    // ignore
  }
  return null;
}

function readYtText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const obj = node as { simpleText?: unknown; runs?: Array<{ text?: unknown }> };
  if (typeof obj.simpleText === 'string') return obj.simpleText.trim();
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((r) => (typeof r?.text === 'string' ? r.text : ''))
      .join('')
      .trim();
  }
  return '';
}

function extractVideosFromYtJson(root: unknown, limit = 24): YouTubeVideoItem[] {
  const results: YouTubeVideoItem[] = [];
  const seen = new Set<string>();
  const stack: unknown[] = [root];
  let steps = 0;

  while (stack.length > 0 && results.length < limit && steps < 12_000) {
    steps++;
    const curr = stack.pop();
    if (!curr || typeof curr !== 'object') continue;

    if (Array.isArray(curr)) {
      for (let i = curr.length - 1; i >= 0; i--) {
        stack.push(curr[i]);
      }
      continue;
    }

    const obj = curr as Record<string, unknown>;
    const renderer = (obj.videoRenderer ||
      obj.compactVideoRenderer ||
      obj.gridVideoRenderer) as Record<string, unknown> | undefined;

    if (renderer && typeof renderer.videoId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(renderer.videoId)) {
      const vid = renderer.videoId;
      if (!seen.has(vid)) {
        const title = readYtText(renderer.title) || readYtText(renderer.headline);
        if (title) {
          seen.add(vid);
          const channel =
            readYtText(renderer.ownerText) ||
            readYtText(renderer.longBylineText) ||
            readYtText(renderer.shortBylineText) ||
            'YouTube';
          const duration = readYtText(renderer.lengthText);
          const views =
            readYtText(renderer.shortViewCountText) || readYtText(renderer.viewCountText);
          results.push({
            videoId: vid,
            title,
            channel,
            duration,
            views,
            thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            url: `https://www.youtube.com/watch?v=${vid}`,
          });
        }
      }
      continue;
    }

    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') {
        stack.push(val);
      }
    }
  }

  return results;
}

function parseYouTubeFromHtml(rawHtml: string, finalUrl: string): YouTubePageData | null {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(finalUrl);
  } catch {
    return null;
  }
  if (!isYouTubeHost(parsedUrl.hostname)) return null;

  const videoId = extractYouTubeVideoId(finalUrl);
  const searchQuery = parsedUrl.searchParams.get('search_query')?.trim() || '';
  let videos: YouTubeVideoItem[] = [];
  let channel = '';

  const match =
    rawHtml.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/) ||
    rawHtml.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  if (match?.[1]) {
    try {
      const data = JSON.parse(match[1]) as unknown;
      videos = extractVideosFromYtJson(data, 24);
    } catch {
      // ignore malformed JSON
    }
  }

  const authorMatch = rawHtml.match(/"ownerChannelName":"([^"]+)"/);
  if (authorMatch?.[1]) {
    channel = authorMatch[1];
  }

  if (videoId) {
    return {
      mode: 'watch',
      videoId,
      channel: channel || 'YouTube',
      videos: videos.filter((v) => v.videoId !== videoId),
    };
  }

  if (searchQuery) {
    return {
      mode: 'search',
      query: searchQuery,
      videos,
    };
  }

  return {
    mode: 'browse',
    videos,
  };
}

function sanitizeAndParseHtml(rawHtml: string, finalUrl: string, shields: ShieldOptions) {
  const youtube = parseYouTubeFromHtml(rawHtml, finalUrl);
  const $ = cheerio.load(rawHtml);
  const blockedItems: BlockedEntry[] = [];
  const baseHost = new URL(finalUrl).hostname;

  const customDomains = Array.isArray(shields.customBlockedDomains)
    ? shields.customBlockedDomains
        .filter((d): d is string => typeof d === 'string' && d.trim().length > 2)
        .slice(0, 100)
    : [];

  // 1. Inspect & strip ALL scripts (classify ad/tracker/social/custom vs active script hardening)
  $('script').each((_, el) => {
    const src = $(el).attr('src') || '';
    const inlineText = $(el).text().slice(0, 300).toLowerCase();

    if (customDomains.length && src) {
      const customMatch = matchesDomainList(src, customDomains);
      if (customMatch) {
        blockedItems.push({ category: 'custom', target: customMatch, reason: 'Custom blocklist script' });
        $(el).remove();
        return;
      }
    }

    const adMatch = shields.blockAds ? matchesDomainList(src || inlineText, AD_DOMAINS) : null;
    if (adMatch) {
      blockedItems.push({ category: 'ad', target: adMatch, reason: 'Ad network script stripped' });
      $(el).remove();
      return;
    }

    const trackerMatch = shields.blockTrackers ? matchesDomainList(src || inlineText, TRACKER_DOMAINS) : null;
    if (trackerMatch) {
      blockedItems.push({ category: 'tracker', target: trackerMatch, reason: 'Analytics tracker blocked' });
      $(el).remove();
      return;
    }

    const socialMatch = shields.blockSocial ? matchesDomainList(src || inlineText, SOCIAL_TRACKERS) : null;
    if (socialMatch) {
      blockedItems.push({ category: 'social', target: socialMatch, reason: 'Social tracking pixel blocked' });
      $(el).remove();
      return;
    }

    if (src) {
      let hostLabel = src;
      try {
        hostLabel = new URL(src, finalUrl).hostname;
      } catch {
        hostLabel = src.slice(0, 48);
      }
      blockedItems.push({ category: 'script', target: hostLabel, reason: 'Active script isolated by sandbox' });
    }
    $(el).remove();
  });

  // 2. Strip dangerous embed/iframe/object elements & inspect ad iframes
  $('iframe, object, embed, applet, noscript, meta[http-equiv]').each((_, el) => {
    const tag = el.tagName?.toLowerCase() || '';
    const src = $(el).attr('src') || $(el).attr('data') || '';
    if (tag === 'iframe') {
      const adMatch = matchesDomainList(src, AD_DOMAINS);
      if (adMatch) {
        blockedItems.push({ category: 'ad', target: adMatch, reason: 'Ad iframe removed' });
      } else if (src) {
        const trackerMatch = matchesDomainList(src, TRACKER_DOMAINS);
        if (trackerMatch) {
          blockedItems.push({ category: 'tracker', target: trackerMatch, reason: 'Tracker iframe removed' });
        }
      }
    }
    $(el).remove();
  });

  // 3. Strip 1x1 tracking pixels & blocked domain images
  $('img').each((_, el) => {
    const src = $(el).attr('src') || $(el).attr('data-src') || '';
    const w = $(el).attr('width');
    const h = $(el).attr('height');

    const resolvedSrc = safeResolveHttpUrl(src, finalUrl);
    if (!resolvedSrc) {
      $(el).remove();
      return;
    }

    if (customDomains.length) {
      const customMatch = matchesDomainList(resolvedSrc, customDomains);
      if (customMatch) {
        blockedItems.push({ category: 'custom', target: customMatch, reason: 'Custom blocked resource' });
        $(el).remove();
        return;
      }
    }

    if (shields.blockTrackers && (w === '1' || h === '1' || w === '0' || h === '0')) {
      blockedItems.push({
        category: 'tracker',
        target: new URL(resolvedSrc).hostname,
        reason: '1x1 tracking pixel stripped',
      });
      $(el).remove();
      return;
    }

    const adMatch = shields.blockAds ? matchesDomainList(resolvedSrc, AD_DOMAINS) : null;
    if (adMatch) {
      blockedItems.push({ category: 'ad', target: adMatch, reason: 'Ad creative image blocked' });
      $(el).remove();
      return;
    }

    const socialMatch = shields.blockSocial ? matchesDomainList(resolvedSrc, SOCIAL_TRACKERS) : null;
    if (socialMatch) {
      blockedItems.push({ category: 'social', target: socialMatch, reason: 'Social beacon blocked' });
      $(el).remove();
      return;
    }

    $(el).attr('src', resolvedSrc);
    $(el).attr('referrerpolicy', 'no-referrer');
    $(el).removeAttr('srcset');
  });

  // 4. Strip ad DOM containers
  if (shields.blockAds) {
    for (const selector of AD_SELECTORS) {
      $(selector).each((_, el) => {
        blockedItems.push({
          category: 'ad',
          target: selector,
          reason: 'Ad container stripped from DOM',
        });
        $(el).remove();
      });
    }
  }

  // 5. Strip cookie consent nag overlays
  if (shields.blockCookieNags) {
    for (const selector of COOKIE_NAG_SELECTORS) {
      $(selector).each((_, el) => {
        blockedItems.push({
          category: 'cookie-nag',
          target: selector,
          reason: 'Cookie consent overlay removed',
        });
        $(el).remove();
      });
    }
  }

  // 6. Strip inline event handlers, forms, and clean links + UTM parameters
  let utmStrippedTotal = 0;
  const extractedLinks: ExtractedLink[] = [];
  const seenLinkUrls = new Set<string>();

  $('*').each((_, el) => {
    const attribs = (el as { attribs?: Record<string, string> }).attribs;
    if (!attribs) return;
    for (const attrName of Object.keys(attribs)) {
      const lower = attrName.toLowerCase();
      if (lower.startsWith('on')) {
        $(el).removeAttr(attrName);
      } else if ((lower === 'href' || lower === 'src' || lower === 'action') && attribs[attrName]) {
        const val = attribs[attrName].trim().toLowerCase();
        if (val.startsWith('javascript:') || val.startsWith('vbscript:') || val.startsWith('data:text/html')) {
          $(el).removeAttr(attrName);
        }
      }
    }
  });

  $('a[href]').each((_, el) => {
    const resolved = safeResolveHttpUrl($(el).attr('href'), finalUrl);
    if (!resolved) {
      $(el).removeAttr('href');
      return;
    }

    let finalHref = resolved;
    if (shields.stripUtm) {
      const { cleaned, removedCount } = stripTrackingParamsFromUrl(resolved);
      finalHref = cleaned;
      utmStrippedTotal += removedCount;
    }

    $(el).attr('href', finalHref);
    $(el).attr('rel', 'noopener noreferrer');

    const label = $(el).text().replace(/\s+/g, ' ').trim();
    if (label.length >= 3 && label.length <= 110 && !seenLinkUrls.has(finalHref) && extractedLinks.length < 40) {
      seenLinkUrls.add(finalHref);
      extractedLinks.push({ label, url: finalHref });
    }
  });

  if (utmStrippedTotal > 0) {
    blockedItems.push({
      category: 'utm-param',
      target: `${utmStrippedTotal} query parameters`,
      reason: 'Tracking parameters removed from links',
    });
  }

  // 7. Extract metadata
  const title =
    $('meta[property="og:title"]').attr('content')?.trim() ||
    $('title').first().text().replace(/\s+/g, ' ').trim() ||
    baseHost;

  const description =
    $('meta[property="og:description"]').attr('content')?.trim() ||
    $('meta[name="description"]').attr('content')?.trim() ||
    '';

  const siteName = $('meta[property="og:site_name"]').attr('content')?.trim() || baseHost;

  // 8. Extract structured Reader Mode blocks safely (pure JSON, rendered via React JSX)
  const $reader = cheerio.load($.html());
  $reader('nav, footer, aside, header, style, svg, form, button, input, select, textarea').remove();

  const mainRoot =
    $reader('article').first().length > 0
      ? $reader('article').first()
      : $reader('main').first().length > 0
        ? $reader('main').first()
        : $reader('[role="main"]').first().length > 0
          ? $reader('[role="main"]').first()
          : $reader('body');

  const blocks: ReaderBlock[] = [];
  const seenText = new Set<string>();

  mainRoot.find('h1, h2, h3, p, ul, ol, blockquote, pre, img, table').each((_, el) => {
    if (blocks.length >= 140) return;
    const tag = el.tagName?.toLowerCase();

    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      const text = $reader(el).text().replace(/\s+/g, ' ').trim();
      if (text.length > 1 && !seenText.has(text)) {
        seenText.add(text);
        blocks.push({ type: tag, text });
      }
    } else if (tag === 'p') {
      if ($reader(el).parents('blockquote, li, table').length > 0) return;
      const text = $reader(el).text().replace(/\s+/g, ' ').trim();
      if (text.length >= 24 && !seenText.has(text)) {
        seenText.add(text);
        blocks.push({ type: 'p', text });
      }
    } else if (tag === 'ul' || tag === 'ol') {
      if ($reader(el).parents('ul, ol, table').length > 0) return;
      const items: string[] = [];
      $reader(el)
        .children('li')
        .each((__, li) => {
          const t = $reader(li).text().replace(/\s+/g, ' ').trim();
          if (t.length > 1 && items.length < 25) items.push(t);
        });
      if (items.length > 0) {
        blocks.push({ type: tag, items });
      }
    } else if (tag === 'blockquote') {
      const text = $reader(el).text().replace(/\s+/g, ' ').trim();
      if (text.length > 10 && !seenText.has(text)) {
        seenText.add(text);
        blocks.push({ type: 'blockquote', text });
      }
    } else if (tag === 'pre') {
      const text = $reader(el).text().trim();
      if (text.length > 2) {
        blocks.push({ type: 'code', text: text.slice(0, 2500) });
      }
    } else if (tag === 'img') {
      const src = safeResolveHttpUrl($reader(el).attr('src'), finalUrl);
      const alt = ($reader(el).attr('alt') || '').trim();
      if (src) {
        blocks.push({ type: 'image', src, alt });
      }
    } else if (tag === 'table') {
      const headers: string[] = [];
      const rows: string[][] = [];
      $reader(el)
        .find('tr')
        .each((rowIdx, tr) => {
          if (rows.length >= 20) return;
          const cells: string[] = [];
          $reader(tr)
            .find('th, td')
            .each((__, cell) => {
              cells.push($reader(cell).text().replace(/\s+/g, ' ').trim().slice(0, 120));
            });
          if (!cells.length) return;
          if (rowIdx === 0 && $reader(tr).find('th').length > 0) {
            headers.push(...cells);
          } else {
            rows.push(cells);
          }
        });
      if (headers.length > 0 || rows.length > 0) {
        blocks.push({ type: 'table', headers, rows });
      }
    }
  });

  // Fallback if page has minimal semantic body text
  const visibleBodyText = $reader('body').text().replace(/\s+/g, ' ').trim();
  if (blocks.length === 0 && visibleBodyText) {
    blocks.push({ type: 'p', text: visibleBodyText.slice(0, 3000) });
  }
  const lowerVisible = visibleBodyText.toLowerCase();
  const mentionsJsRequired =
    lowerVisible.includes('enable javascript') ||
    lowerVisible.includes('javascript is required') ||
    lowerVisible.includes('javascript must be enabled') ||
    lowerVisible.includes('requires javascript');
  const sparseDom =
    !youtube &&
    (mentionsJsRequired || (visibleBodyText.length < 90 && extractedLinks.length < 4));

  // 9. Build clean Sandboxed HTML with safe Omara link click bridge
  $('link[rel="stylesheet"]').each((_, el) => {
    const resolved = safeResolveHttpUrl($(el).attr('href'), finalUrl);
    if (resolved) {
      $(el).attr('href', resolved);
    } else {
      $(el).remove();
    }
  });
  $('form').remove();
  $('base').remove();
  $('head').prepend(`<base href="${finalUrl.replace(/"/g, '&quot;')}" />`);
  if ($('link[rel="stylesheet"], style').length === 0) {
    $('head').append(
      `<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.65;color:#1f1f1f;background:#ffffff;max-width:960px;margin:0 auto;padding:24px;}img{max-width:100%;height:auto;border-radius:6px;}a{color:#8c5517;}</style>`
    );
  }
  // Safe Omara link router (all third-party scripts have already been stripped above)
  $('body').append(
    `<script>(function(){document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;var href=a.getAttribute('href')||'';if(!href||href.charAt(0)==='#')return;if(/^https?:\\/\\//i.test(href)){e.preventDefault();window.parent.postMessage({type:'omara-navigate',url:href},'*');}},true);})();</script>`
  );

  const sanitizedHtml = $.html();

  const summary = {
    totalBlocked: blockedItems.length,
    ads: blockedItems.filter((b) => b.category === 'ad').length,
    trackers: blockedItems.filter((b) => b.category === 'tracker').length,
    social: blockedItems.filter((b) => b.category === 'social').length,
    cookieNags: blockedItems.filter((b) => b.category === 'cookie-nag').length,
    scriptsIsolated: blockedItems.filter((b) => b.category === 'script').length,
    utmStripped: utmStrippedTotal,
    custom: blockedItems.filter((b) => b.category === 'custom').length,
  };

  return {
    finalUrl,
    host: baseHost,
    title,
    description,
    siteName,
    blocks,
    links: extractedLinks,
    sanitizedHtml,
    blockedItems: blockedItems.slice(0, 120),
    summary,
    youtube,
    sparseDom,
  };
}

function decodeDuckDuckGoUrl(rawHref: string): string | null {
  try {
    const full = rawHref.startsWith('//') ? `https:${rawHref}` : rawHref;
    const parsed = new URL(full, 'https://html.duckduckgo.com');
    const uddg = parsed.searchParams.get('uddg');
    if (uddg) {
      const target = new URL(uddg);
      if (target.protocol === 'http:' || target.protocol === 'https:') {
        return stripTrackingParamsFromUrl(target.toString()).cleaned;
      }
    }
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && !parsed.hostname.includes('duckduckgo.com')) {
      return stripTrackingParamsFromUrl(parsed.toString()).cleaned;
    }
    return null;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // Private ad-stripping web browser endpoint
  app.post('/api/browse', async (req, res) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      if (!rawUrl) {
        return res.status(400).json({ error: 'Please enter a valid web address.' });
      }

      const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      const rawShields = req.body?.shields || {};
      const familySafe = rawShields.familySafe === true;
      const shields: ShieldOptions = {
        blockAds: rawShields.blockAds !== false,
        blockTrackers: rawShields.blockTrackers !== false,
        blockSocial: rawShields.blockSocial !== false,
        blockCookieNags: rawShields.blockCookieNags !== false,
        stripUtm: rawShields.stripUtm !== false,
        customBlockedDomains: Array.isArray(rawShields.customBlockedDomains)
          ? rawShields.customBlockedDomains
          : [],
      };

      // Check if user explicitly added this host to their custom blocklist or Family-Safe Mode is active
      const initialParsed = await assertSafePublicUrl(normalizedUrl);
      if (familySafe && matchesFamilySafeBlock(initialParsed.hostname + initialParsed.pathname)) {
        return res.status(403).json({
          error: 'This page is hidden because Family-Safe Mode is turned on.',
        });
      }
      const customBlockedMatch = matchesDomainList(initialParsed.hostname, shields.customBlockedDomains);
      if (customBlockedMatch) {
        return res.status(403).json({
          error: `Blocked by your custom shield rule: ${customBlockedMatch}`,
          blockedByCustomRule: customBlockedMatch,
        });
      }

      const { finalUrl, html, contentType, status } = await fetchPublicPage(initialParsed.toString());

      if (contentType.includes('text/plain')) {
        return res.json({
          finalUrl,
          host: new URL(finalUrl).hostname,
          title: new URL(finalUrl).hostname,
          description: 'Plain text document',
          siteName: new URL(finalUrl).hostname,
          status,
          blocks: [{ type: 'code', text: html.slice(0, 15_000) }],
          links: [],
          sanitizedHtml: '',
          blockedItems: [],
          summary: {
            totalBlocked: 0,
            ads: 0,
            trackers: 0,
            social: 0,
            cookieNags: 0,
            scriptsIsolated: 0,
            utmStripped: 0,
            custom: 0,
          },
        });
      }

      const parsed = sanitizeAndParseHtml(html, finalUrl, shields);

      // When YouTube homepage or watch page lacks inline video cards, enrich with live YouTube results
      if (
        parsed.youtube &&
        (parsed.youtube.mode === 'browse' || parsed.youtube.mode === 'watch') &&
        parsed.youtube.videos.length === 0
      ) {
        try {
          const cleanTitle = parsed.title.replace(/\s*-\s*YouTube$/i, '').trim();
          const query =
            parsed.youtube.mode === 'watch' && cleanTitle
              ? cleanTitle.slice(0, 80)
              : 'popular videos today';
          const feedResp = await fetchPublicPage(
            `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
          );
          const feedYt = parseYouTubeFromHtml(feedResp.html, feedResp.finalUrl);
          if (feedYt && feedYt.videos.length > 0) {
            const currentVid = parsed.youtube.videoId;
            parsed.youtube.videos = currentVid
              ? feedYt.videos.filter((v) => v.videoId !== currentVid)
              : feedYt.videos;
          }
        } catch {
          // keep empty gracefully
        }
      }

      return res.json({ ...parsed, status });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch this page.';
      return res.status(400).json({ error: message });
    }
  });

  // Private ad-free search endpoint (strips sponsored results and tracking redirects)
  app.get('/api/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 240) : '';
    const familySafe = req.query.familySafe === '1';
    if (!q) {
      return res.status(400).json({ error: 'Search query is required.' });
    }
    if (familySafe && matchesFamilySafeBlock(q)) {
      return res.json({ query: q, results: [], adsRemoved: 0 });
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      let results: { title: string; url: string; displayUrl: string; snippet: string; source: string }[] = [];
      let adsRemoved = 0;

      try {
        const safeParam = familySafe ? '&kp=1' : '';
        const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}${safeParam}`;
        const response = await fetch(ddgUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html',
            'Accept-Language': 'en-US,en;q=0.9',
            DNT: '1',
          },
          signal: controller.signal,
        });

        if (response.ok) {
          const html = await response.text();
          const $ = cheerio.load(html);

          $('.result').each((_, el) => {
            const className = $(el).attr('class') || '';
            if (className.includes('result--ad') || $(el).find('.badge--ad').length > 0) {
              adsRemoved++;
              return;
            }
            const linkEl = $(el).find('a.result__a').first();
            const rawHref = linkEl.attr('href') || '';
            const cleanUrl = decodeDuckDuckGoUrl(rawHref);
            const title = linkEl.text().replace(/\s+/g, ' ').trim();
            const snippet = $(el).find('.result__snippet').text().replace(/\s+/g, ' ').trim();

            if (cleanUrl && title && results.length < 15) {
              let displayUrl = cleanUrl;
              try {
                const u = new URL(cleanUrl);
                displayUrl = `${u.hostname}${u.pathname === '/' ? '' : u.pathname}`;
              } catch {
                // keep raw
              }
              results.push({ title, url: cleanUrl, displayUrl, snippet, source: 'Private Web Index' });
            }
          });
        }
      } finally {
        clearTimeout(timer);
      }

      // Fallback to Wikipedia OpenSearch if DuckDuckGo rate-limits or returns empty
      if (results.length === 0) {
        const wikiResp = await fetch(
          `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(q)}&limit=10&namespace=0&format=json`,
          { headers: { 'User-Agent': 'OmaraPrivateBrowser/1.0' } }
        );
        if (wikiResp.ok) {
          const data = (await wikiResp.json()) as [string, string[], string[], string[]];
          const titles = data[1] || [];
          const descriptions = data[2] || [];
          const urls = data[3] || [];
          results = titles.map((t, i) => ({
            title: t,
            url: urls[i] || `https://en.wikipedia.org/wiki/${encodeURIComponent(t)}`,
            displayUrl: 'en.wikipedia.org',
            snippet: descriptions[i] || 'Encyclopedia entry on Wikipedia.',
            source: 'Wikipedia Reference',
          }));
        }
      }

      return res.json({ query: q, results, adsRemoved });
    } catch {
      return res.status(502).json({ error: 'Private search is temporarily unavailable. Try entering a full URL directly.' });
    }
  });

  // Ultra-fast translation helper using gemini-3.5-flash-lite with minimal thinking (sub-second first token)
  const TRANSLATION_MODEL = 'gemini-3.5-flash-lite';

  function formatTranslateError(err: unknown): { status: number; message: string } {
    const msg = err instanceof Error ? err.message : 'Translation failed.';
    if (msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
      return {
        status: 403,
        message: 'Could not verify the translation key. Please check Settings > Secrets.',
      };
    }
    if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Rate limit')) {
      return {
        status: 429,
        message: 'Translation quota reached temporarily. Please wait a moment and try again.',
      };
    }
    return {
      status: 502,
      message: 'Could not translate right now. Please try again.',
    };
  }

  // Instant single-phrase / highlighted text translation endpoint
  app.get('/api/suggest', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q || q.length > 120 || /^https?:\/\//i.test(q) || q.startsWith('omara://')) {
      return res.json({ suggestions: [] });
    }
    try {
      const resp = await fetch(
        `https://duckduckgo.com/ac/?q=${encodeURIComponent(q)}&type=list`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
            Accept: 'application/json',
            DNT: '1',
          },
        }
      );
      if (!resp.ok) return res.json({ suggestions: [] });
      const data = (await resp.json()) as [string, string[]];
      const suggestions = Array.isArray(data?.[1])
        ? data[1].filter((s): s is string => typeof s === 'string').slice(0, 8)
        : [];
      return res.json({ suggestions });
    } catch {
      return res.json({ suggestions: [] });
    }
  });

  app.post('/api/translate/snippet', async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 2000) : '';
      const targetLanguage =
        typeof req.body?.targetLanguage === 'string'
          ? req.body.targetLanguage.trim().slice(0, 60)
          : '';
      if (!text || !targetLanguage) {
        return res.status(400).json({ error: 'Text and target language are required.' });
      }
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error: 'Translation service is not configured yet. Please check Settings > Secrets.',
        });
      }

      const interaction = await ai.interactions.create({
        model: TRANSLATION_MODEL,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction: `Translate the user's text naturally and accurately into ${targetLanguage}.
Return JSON with "detectedLanguage" (language name in English) and "translation" (translated text only).`,
        input: text,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              detectedLanguage: { type: 'string' },
              translation: { type: 'string' },
            },
            required: ['detectedLanguage', 'translation'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        return res.status(502).json({ error: 'Empty translation response.' });
      }
      const parsed = JSON.parse(raw) as { detectedLanguage?: string; translation?: string };
      return res.json({
        targetLanguage,
        detectedLanguage: parsed.detectedLanguage || 'Detected',
        translation: parsed.translation || text,
      });
    } catch (err) {
      const formatted = formatTranslateError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Non-streaming JSON fallback translation endpoint
  app.post('/api/translate', async (req, res) => {
    try {
      const targetLanguage =
        typeof req.body?.targetLanguage === 'string'
          ? req.body.targetLanguage.trim().slice(0, 60)
          : '';
      const title =
        typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 400) : '';
      const description =
        typeof req.body?.description === 'string'
          ? req.body.description.trim().slice(0, 800)
          : '';
      const rawTexts = Array.isArray(req.body?.texts) ? req.body.texts : [];

      if (!targetLanguage) {
        return res.status(400).json({ error: 'Please select a target language.' });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error: 'Translation service is not configured yet. Please check Settings > Secrets.',
        });
      }

      const texts: string[] = [];
      let totalChars = title.length + description.length;
      for (const item of rawTexts) {
        if (texts.length >= 90) break;
        if (typeof item !== 'string') continue;
        const snippet = item.slice(0, 1200);
        if (totalChars + snippet.length > 28_000) break;
        texts.push(snippet);
        totalChars += snippet.length;
      }

      const interaction = await ai.interactions.create({
        model: TRANSLATION_MODEL,
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction: `Translate "title", "description", and each string in "texts" naturally into ${targetLanguage}. Return exact same array length and order in "translations", plus "detectedLanguage" in English.`,
        input: JSON.stringify({ title, description, texts }),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              detectedLanguage: { type: 'string' },
              title: { type: 'string' },
              description: { type: 'string' },
              translations: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['detectedLanguage', 'title', 'description', 'translations'],
          },
        },
      });

      const rawOutput = interaction.output_text?.trim();
      if (!rawOutput) {
        return res.status(502).json({ error: 'Translation returned an empty response.' });
      }

      const parsed = JSON.parse(rawOutput) as {
        detectedLanguage?: string;
        title?: string;
        description?: string;
        translations?: string[];
      };

      const translatedList = Array.isArray(parsed.translations) ? parsed.translations : [];
      const aligned = texts.map((orig, idx) =>
        typeof translatedList[idx] === 'string' && translatedList[idx].length > 0
          ? translatedList[idx]
          : orig
      );

      return res.json({
        targetLanguage,
        detectedLanguage: parsed.detectedLanguage || 'Detected',
        title: typeof parsed.title === 'string' && parsed.title ? parsed.title : title,
        description:
          typeof parsed.description === 'string' ? parsed.description : description,
        translations: aligned,
      });
    } catch (err) {
      const formatted = formatTranslateError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Live streaming page translation endpoint (updates title, description & paragraphs in real time)
  app.post('/api/translate/stream', async (req, res) => {
    const targetLanguage =
      typeof req.body?.targetLanguage === 'string'
        ? req.body.targetLanguage.trim().slice(0, 60)
        : '';
    const title =
      typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 400) : '';
    const description =
      typeof req.body?.description === 'string'
        ? req.body.description.trim().slice(0, 800)
        : '';
    const rawTexts = Array.isArray(req.body?.texts) ? req.body.texts : [];

    if (!targetLanguage) {
      return res.status(400).json({ error: 'Please select a target language.' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'Translation service is not configured yet. Please check Settings > Secrets.',
      });
    }

    const texts: string[] = [];
    let totalChars = title.length + description.length;
    for (const item of rawTexts) {
      if (texts.length >= 90) break;
      if (typeof item !== 'string') continue;
      const snippet = item.replace(/\r?\n+/g, ' ').trim().slice(0, 1200);
      if (totalChars + snippet.length > 28_000) break;
      texts.push(snippet);
      totalChars += snippet.length;
    }

    const cleanSingleLine = (value: string) => value.replace(/\r?\n+/g, ' ').trim();
    const inputLines = [
      `T|${cleanSingleLine(title)}`,
      `D|${cleanSingleLine(description)}`,
      ...texts.map((t, idx) => `${idx}|${t}`),
    ];

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.flushHeaders?.();

    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    try {
      const stream = await ai.interactions.create({
        model: TRANSLATION_MODEL,
        store: false,
        stream: true,
        generation_config: { thinking_level: 'minimal' },
        system_instruction: `You are a fast, accurate browser page translator. Translate each line naturally into ${targetLanguage}.
Format rules (STRICT):
- Output ONLY plain text lines using the exact prefix from each line in exact order. No markdown fences, no commentary, no blank lines.
- Line 1: LANG|<Detected source language in English, e.g. English, Turkish, Arabic>
- Line 2: T|<translated title>
- Line 3: D|<translated description> (or D| if empty)
- Next lines: 0|<translated line 0>, 1|<translated line 1>, etc., one line per item, no embedded line breaks.`,
        input: inputLines.join('\n'),
      });

      for await (const event of stream) {
        if (clientClosed) break;
        if (
          event.event_type === 'step.delta' &&
          event.delta?.type === 'text' &&
          typeof event.delta.text === 'string' &&
          event.delta.text.length > 0
        ) {
          res.write(event.delta.text);
        }
      }

      if (!clientClosed) {
        res.write('\n');
        res.end();
      }
    } catch (err) {
      if (!clientClosed) {
        const formatted = formatTranslateError(err);
        res.write(`\nERR|${formatted.message}\n`);
        res.end();
      }
    }
  });

  // Built-in AI Side Panel streaming chat endpoint (Gemini via Interactions API, stateless)
  const AI_CHAT_MODEL = 'gemini-4-hydrogen';

  function formatAiChatError(err: unknown): { status: number; message: string } {
    const msg = err instanceof Error ? err.message : 'AI assistant failed to respond.';
    if (msg.includes('API_KEY') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
      return {
        status: 403,
        message: 'Could not verify the Gemini API key. Please check Settings > Secrets.',
      };
    }
    if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Rate limit')) {
      return {
        status: 429,
        message: 'AI rate limit reached temporarily. Please wait a moment and try again.',
      };
    }
    return {
      status: 502,
      message: 'Could not reach Gemini right now. Please try again in a moment.',
    };
  }

  app.post('/api/ai/chat/stream', async (req, res) => {
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const cleanedMessages: { role: 'user' | 'assistant'; content: string }[] = [];

    for (const item of rawMessages.slice(-16)) {
      if (!item || typeof item !== 'object') continue;
      const role = (item as { role?: unknown }).role;
      const content = (item as { content?: unknown }).content;
      if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') continue;
      const trimmed = content.trim().slice(0, 8000);
      if (!trimmed) continue;
      cleanedMessages.push({ role, content: trimmed });
    }

    if (cleanedMessages.length === 0 || cleanedMessages[cleanedMessages.length - 1].role !== 'user') {
      return res.status(400).json({ error: 'Please enter a message to ask the assistant.' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'Gemini assistant is not configured yet. Please check Settings > Secrets.',
      });
    }

    const rawContext = req.body?.pageContext;
    let pageContextBlock = '';
    if (rawContext && typeof rawContext === 'object') {
      const ctxTitle =
        typeof (rawContext as { title?: unknown }).title === 'string'
          ? (rawContext as { title: string }).title.trim().slice(0, 300)
          : '';
      const ctxUrl =
        typeof (rawContext as { url?: unknown }).url === 'string'
          ? (rawContext as { url: string }).url.trim().slice(0, 500)
          : '';
      const ctxExcerpt =
        typeof (rawContext as { excerpt?: unknown }).excerpt === 'string'
          ? (rawContext as { excerpt: string }).excerpt.trim().slice(0, 12_000)
          : '';

      if (ctxTitle || ctxExcerpt) {
        pageContextBlock = `\n\nThe user currently has this webpage open in Omara Browser (use it when relevant to their question):\nTitle: ${ctxTitle || 'Untitled'}\nURL: ${ctxUrl || 'Unknown'}\nPage content excerpt:\n${ctxExcerpt}`;
      }
    }

    const systemInstruction =
      `You are the built-in Gemini AI assistant inside Omara Browser. Be helpful, clear, accurate, and concise. Use short paragraphs or bullet points when summarizing or explaining. Never invent facts about a webpage that are not present in the provided excerpt.` +
      pageContextBlock;

    // Replay multi-turn history statelessly with store: false
    const inputPayload =
      cleanedMessages.length === 1
        ? cleanedMessages[0].content
        : cleanedMessages.map((m) => ({
            type: m.role === 'user' ? ('user_input' as const) : ('model_output' as const),
            content: [{ type: 'text' as const, text: m.content }],
          }));

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.flushHeaders?.();

    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    try {
      const stream = await ai.interactions.create({
        model: AI_CHAT_MODEL,
        store: false,
        stream: true,
        system_instruction: systemInstruction,
        input: inputPayload,
      });

      for await (const event of stream) {
        if (clientClosed) break;
        if (
          event.event_type === 'step.delta' &&
          event.delta?.type === 'text' &&
          typeof event.delta.text === 'string' &&
          event.delta.text.length > 0
        ) {
          res.write(event.delta.text);
        }
      }

      if (!clientClosed) {
        res.end();
      }
    } catch (err) {
      if (!clientClosed) {
        const formatted = formatAiChatError(err);
        res.write(`\n[OMARA_AI_ERROR]${formatted.message}`);
        res.end();
      }
    }
  });

  // SSRF-hardened resumable download chunk proxy (supports HTTP Range pause/resume)
  const MAX_DOWNLOAD_TOTAL_BYTES = 20 * 1024 * 1024; // 20 MB per file safety cap
  const MAX_CHUNK_BYTES = 1024 * 1024; // 1 MB max per chunk request

  function sanitizeHeaderFilename(raw: string): string {
    const cleaned = raw
      .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
      .replace(/[/\\]+/g, '_')
      .replace(/\.\.+/g, '.')
      .replace(/[<>:"|?*]/g, '_')
      .trim()
      .slice(0, 120);
    return cleaned || 'downloaded_file';
  }

  function extractRemoteFilename(contentDisposition: string | null, finalUrl: string): string {
    if (contentDisposition) {
      const utf8Match = contentDisposition.match(/filename\*\s*=\s*UTF-8''([^;\r\n]+)/i);
      if (utf8Match?.[1]) {
        try {
          return sanitizeHeaderFilename(decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, '')));
        } catch {
          // fallback below
        }
      }
      const basicMatch = contentDisposition.match(/filename\s*=\s*"?([^";\r\n]+)"?/i);
      if (basicMatch?.[1]) {
        return sanitizeHeaderFilename(basicMatch[1]);
      }
    }
    try {
      const parsed = new URL(finalUrl);
      const segs = parsed.pathname.split('/').filter(Boolean);
      const last = segs[segs.length - 1];
      if (last) {
        return sanitizeHeaderFilename(decodeURIComponent(last));
      }
      return sanitizeHeaderFilename(`${parsed.hostname}.html`);
    } catch {
      return 'downloaded_file';
    }
  }

  app.post('/api/download/chunk', async (req, res) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      if (!rawUrl) {
        return res.status(400).json({ error: 'Please provide a valid file URL.' });
      }
      const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;

      const startByteRaw = Number(req.body?.startByte ?? 0);
      const startByte =
        Number.isFinite(startByteRaw) && startByteRaw >= 0 ? Math.floor(startByteRaw) : 0;
      if (startByte >= MAX_DOWNLOAD_TOTAL_BYTES) {
        return res.status(413).json({ error: 'File exceeds the 20 MB offline download safety cap.' });
      }

      const chunkSizeRaw = Number(req.body?.chunkSize ?? 262_144);
      const safeChunkSize = Math.min(
        MAX_CHUNK_BYTES,
        Math.max(32_768, Number.isFinite(chunkSizeRaw) ? Math.floor(chunkSizeRaw) : 262_144)
      );
      const familySafe = req.body?.familySafe === true;
      const customBlockedDomains = Array.isArray(req.body?.customBlockedDomains)
        ? req.body.customBlockedDomains.filter((d: unknown): d is string => typeof d === 'string')
        : [];

      let currentUrl = (await assertSafePublicUrl(normalizedUrl)).toString();
      const checkPolicy = (urlStr: string) => {
        const parsed = new URL(urlStr);
        if (familySafe && matchesFamilySafeBlock(parsed.hostname + parsed.pathname)) {
          throw new Error('Blocked because Family-Safe Mode is turned on.');
        }
        const customHit = matchesDomainList(parsed.hostname, customBlockedDomains);
        if (customHit) {
          throw new Error(`Blocked by your custom shield rule: ${customHit}`);
        }
      };
      checkPolicy(currentUrl);

      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15_000);
        try {
          const rangeEnd = Math.min(startByte + safeChunkSize - 1, MAX_DOWNLOAD_TOTAL_BYTES - 1);
          const upstream = await fetch(currentUrl, {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              Range: `bytes=${startByte}-${rangeEnd}`,
              DNT: '1',
              'Sec-GPC': '1',
            },
          });

          if (upstream.status >= 300 && upstream.status < 400) {
            const loc = upstream.headers.get('location');
            if (!loc) throw new Error('Redirect received without a destination.');
            const nextResolved = new URL(loc, currentUrl).toString();
            currentUrl = (await assertSafePublicUrl(nextResolved)).toString();
            checkPolicy(currentUrl);
            continue;
          }

          if (upstream.status === 416) {
            res.setHeader('X-Omara-Is-Complete', '1');
            res.setHeader('X-Omara-Resumable', '1');
            return res.status(204).end();
          }

          if (!upstream.ok && upstream.status !== 206) {
            return res.status(502).json({
              error: `Remote server returned HTTP ${upstream.status}.`,
            });
          }

          const rawContentType = (
            upstream.headers.get('content-type') || 'application/octet-stream'
          )
            .split(';')[0]
            .trim()
            .toLowerCase();
          const contentType =
            rawContentType.replace(/[^a-z0-9.+\/-]/g, '').slice(0, 80) ||
            'application/octet-stream';
          const filename = extractRemoteFilename(
            upstream.headers.get('content-disposition'),
            currentUrl
          );

          const isPartial = upstream.status === 206;
          let totalBytes: number | null = null;
          let resumable = isPartial || upstream.headers.get('accept-ranges')?.toLowerCase() === 'bytes';
          let rangeStartOut = isPartial ? startByte : 0;

          if (isPartial) {
            const contentRange = upstream.headers.get('content-range') || '';
            const match = contentRange.match(/bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
            if (match) {
              rangeStartOut = Number(match[1]);
              if (match[3] !== '*') {
                totalBytes = Number(match[3]);
              }
            }
          } else {
            const cl = Number(upstream.headers.get('content-length') || '');
            if (Number.isFinite(cl) && cl > 0) {
              totalBytes = cl;
              if (cl > MAX_DOWNLOAD_TOTAL_BYTES) {
                return res.status(413).json({
                  error: 'File exceeds the 20 MB offline download safety cap.',
                });
              }
            }
          }

          const capBytes = isPartial ? safeChunkSize : MAX_DOWNLOAD_TOTAL_BYTES;
          const reader = upstream.body?.getReader();
          const parts: Buffer[] = [];
          let readBytes = 0;

          if (reader) {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                const remaining = capBytes - readBytes;
                if (remaining <= 0) {
                  reader.cancel().catch(() => undefined);
                  break;
                }
                const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
                parts.push(Buffer.from(slice));
                readBytes += slice.byteLength;
              }
            }
          }

          const bodyBuffer = Buffer.concat(parts);
          const isComplete = !isPartial
            ? true
            : totalBytes !== null
              ? rangeStartOut + bodyBuffer.byteLength >= totalBytes
              : bodyBuffer.byteLength < safeChunkSize;

          res.setHeader('Content-Type', 'application/octet-stream');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-Omara-Final-Url', encodeURIComponent(currentUrl));
          res.setHeader('X-Omara-Filename', encodeURIComponent(filename));
          res.setHeader('X-Omara-Content-Type', contentType);
          res.setHeader('X-Omara-Total-Bytes', totalBytes !== null ? String(totalBytes) : '-1');
          res.setHeader('X-Omara-Resumable', resumable ? '1' : '0');
          res.setHeader('X-Omara-Is-Complete', isComplete ? '1' : '0');
          res.setHeader('X-Omara-Range-Start', String(rangeStartOut));

          return res.status(200).send(bodyBuffer);
        } finally {
          clearTimeout(timer);
        }
      }

      return res.status(400).json({ error: 'Too many redirects while downloading file.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to download this file.';
      return res.status(400).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Omara Private Browser server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
