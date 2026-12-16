export interface DesktopShieldConfig {
  enabled: boolean;
  blockAds: boolean;
  blockTrackers: boolean;
  blockSocial: boolean;
  blockCookieNags: boolean;
  stripUtm: boolean;
  httpsOnly: boolean;
  familySafe: boolean;
  blockThirdPartyCookies?: boolean;
  antiFingerprint?: boolean;
  autoBurnOnExit?: boolean;
  customBlockedDomains: string[];
  pausedHosts?: string[];
}

export interface DesktopBlockedEvent {
  category: 'ad' | 'tracker' | 'social' | 'utm-param' | 'custom';
  target: string;
  host: string;
  pageHost: string;
  reason: string;
  timestamp: number;
}

export const AD_DOMAINS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'pagead2.googlesyndication.com',
  'tpc.googlesyndication.com',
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
  'propellerads.net',
  'propellerads.com',
  'adroll.com',
  'adsrvr.org',
  'smartadserver.com',
  'indexww.com',
  'lijit.com',
  '33across.com',
  'sharethrough.com',
  'teads.tv',
];

export const TRACKER_DOMAINS = [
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

export const SOCIAL_TRACKERS = [
  'connect.facebook.net',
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

export const YOUTUBE_AD_PATH_PATTERNS = [
  '/pagead/',
  '/api/stats/ads',
  '/ptracking',
  '/get_midroll_info',
  '/youtubei/v1/log_event',
];

export const FAMILY_SAFE_BLOCKED_TERMS = [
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

export const TRACKING_QUERY_PARAMS = new Set([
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
  'si',
]);

// Essential auth, encyclopedia, & media CDNs allowed to receive cookies/assets cleanly
const ESSENTIAL_AUTH_AND_MEDIA_ROOTS = new Set([
  'google.com',
  'gstatic.com',
  'googleapis.com',
  'googleusercontent.com',
  'ggpht.com',
  'youtube.com',
  'youtu.be',
  'googlevideo.com',
  'ytimg.com',
  'wikipedia.org',
  'wikimedia.org',
  'wiktionary.org',
  'microsoftonline.com',
  'live.com',
  'apple.com',
  'github.com',
  'githubusercontent.com',
  'githubassets.com',
  'cloudflare.com',
  'challenges.cloudflare.com',
  'hcaptcha.com',
  'recaptcha.net',
  'stripe.com',
  'paypal.com',
  'openai.com',
  'chatgpt.com',
  'anthropic.com',
  'claude.ai',
  'redd.it',
  'redditstatic.com',
  'redditmedia.com',
  'twimg.com',
  'fbcdn.net',
  'cdninstagram.com',
  'cloudfront.net',
  'fastly.net',
  'akamaihd.net',
]);

export function getRegistrableDomain(hostname: string): string {
  const clean = hostname.toLowerCase().replace(/\.$/, '');
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  const lastTwo = parts.slice(-2).join('.');
  const multiTlds = new Set(['co.uk', 'org.uk', 'com.au', 'co.jp', 'com.tr', 'com.br', 'co.in']);
  if (multiTlds.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

export function isThirdPartyRequest(requestUrl: string, pageUrl: string): boolean {
  try {
    const reqHost = new URL(requestUrl).hostname.toLowerCase();
    const pageHost = new URL(pageUrl).hostname.toLowerCase();
    const reqRoot = getRegistrableDomain(reqHost);
    const pageRoot = getRegistrableDomain(pageHost);
    if (reqRoot === pageRoot) return false;
    if (ESSENTIAL_AUTH_AND_MEDIA_ROOTS.has(reqRoot)) return false;
    return true;
  } catch {
    return false;
  }
}

export function resolveDoHServers(dnsProvider?: string): string[] {
  const lower = (dnsProvider || '').toLowerCase();
  if (lower.includes('system') || lower.includes('off') || lower.includes('default')) {
    return [];
  }
  if (lower.includes('quad9')) {
    return ['https://dns.quad9.net/dns-query', 'https://cloudflare-dns.com/dns-query'];
  }
  if (lower.includes('cloudflare') || lower.includes('1.1.1.1')) {
    return ['https://cloudflare-dns.com/dns-query', 'https://dns.quad9.net/dns-query'];
  }
  if (lower.includes('mullvad')) {
    return [
      'https://adblock.dns.mullvad.net/dns-query',
      'https://cloudflare-dns.com/dns-query',
    ];
  }
  return ['https://cloudflare-dns.com/dns-query', 'https://dns.quad9.net/dns-query'];
}

function hostMatchesList(hostname: string, domains: string[]): string | null {
  const lower = hostname.toLowerCase();
  for (const domain of domains) {
    const clean = domain.trim().toLowerCase().replace(/^\*\./, '');
    if (!clean) continue;
    if (lower === clean || lower.endsWith(`.${clean}`)) {
      return clean;
    }
  }
  return null;
}

export function stripTrackingParamsFromUrl(rawUrl: string): {
  cleanedUrl: string;
  strippedParams: string[];
} {
  try {
    const parsed = new URL(rawUrl);
    const strippedParams: string[] = [];
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_QUERY_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
        strippedParams.push(key);
      }
    }
    return {
      cleanedUrl: parsed.toString(),
      strippedParams,
    };
  } catch {
    return { cleanedUrl: rawUrl, strippedParams: [] };
  }
}

export interface RequestEvaluation {
  action: 'allow' | 'cancel' | 'redirect';
  redirectURL?: string;
  event?: DesktopBlockedEvent;
}

export function evaluateNetworkRequest(
  rawUrl: string,
  resourceType: string,
  pageUrl: string,
  config: DesktopShieldConfig
): RequestEvaluation {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { action: 'allow' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { action: 'allow' };
  }

  const reqHost = parsed.hostname.toLowerCase();
  let pageHost = reqHost;
  try {
    if (pageUrl && (pageUrl.startsWith('http://') || pageUrl.startsWith('https://'))) {
      pageHost = new URL(pageUrl).hostname.toLowerCase();
    }
  } catch {
    pageHost = reqHost;
  }

  // Family Safe guard applies even if ad shields are paused on the site
  if (config.familySafe) {
    const lowerUrl = rawUrl.toLowerCase();
    const hit = FAMILY_SAFE_BLOCKED_TERMS.find((term) => lowerUrl.includes(term));
    if (hit) {
      return {
        action: 'cancel',
        event: {
          category: 'custom',
          target: reqHost,
          host: reqHost,
          pageHost,
          reason: `Blocked by Family Safe filter (${hit})`,
          timestamp: Date.now(),
        },
      };
    }
  }

  // Respect per-site pause
  if (!config.enabled) {
    return { action: 'allow' };
  }
  if (config.pausedHosts?.some((h) => pageHost === h || pageHost.endsWith(`.${h}`))) {
    return { action: 'allow' };
  }

  // Upgrade HTTP top-level navigation to HTTPS when HTTPS-Only is enabled
  if (
    config.httpsOnly &&
    resourceType === 'mainFrame' &&
    parsed.protocol === 'http:' &&
    reqHost !== 'localhost' &&
    reqHost !== '127.0.0.1' &&
    !reqHost.endsWith('.local')
  ) {
    parsed.protocol = 'https:';
    return {
      action: 'redirect',
      redirectURL: parsed.toString(),
    };
  }

  // Strip UTM & tracking parameters on top-level navigations
  if (config.stripUtm && resourceType === 'mainFrame') {
    const { cleanedUrl, strippedParams } = stripTrackingParamsFromUrl(rawUrl);
    if (strippedParams.length > 0 && cleanedUrl !== rawUrl) {
      return {
        action: 'redirect',
        redirectURL: cleanedUrl,
        event: {
          category: 'utm-param',
          target: strippedParams.join(', '),
          host: reqHost,
          pageHost,
          reason: `Stripped ${strippedParams.length} tracking parameter(s)`,
          timestamp: Date.now(),
        },
      };
    }
  }

  // Custom user-blocked domains
  if (config.customBlockedDomains.length > 0) {
    const customHit = hostMatchesList(reqHost, config.customBlockedDomains);
    if (customHit) {
      return {
        action: 'cancel',
        event: {
          category: 'custom',
          target: customHit,
          host: reqHost,
          pageHost,
          reason: 'Blocked by your custom rule',
          timestamp: Date.now(),
        },
      };
    }
  }

  // Never block first-party mainFrame loads via ad/tracker lists
  const isMainFrame = resourceType === 'mainFrame';

  // YouTube-specific ad/telemetry subrequests (never touch googlevideo.com or player core)
  if (
    !isMainFrame &&
    config.blockAds &&
    (reqHost === 'www.youtube.com' || reqHost === 'm.youtube.com' || reqHost === 'youtube.com')
  ) {
    const pathLower = parsed.pathname.toLowerCase();
    const ytHit = YOUTUBE_AD_PATH_PATTERNS.find((pat) => pathLower.includes(pat));
    if (ytHit) {
      return {
        action: 'cancel',
        event: {
          category: 'ad',
          target: `${reqHost}${ytHit}`,
          host: reqHost,
          pageHost,
          reason: 'YouTube ad request blocked',
          timestamp: Date.now(),
        },
      };
    }
  }

  if (!isMainFrame && config.blockAds) {
    const adHit = hostMatchesList(reqHost, AD_DOMAINS);
    if (adHit) {
      return {
        action: 'cancel',
        event: {
          category: 'ad',
          target: adHit,
          host: reqHost,
          pageHost,
          reason: 'Ad network blocked',
          timestamp: Date.now(),
        },
      };
    }
  }

  if (!isMainFrame && config.blockTrackers) {
    const trackerHit = hostMatchesList(reqHost, TRACKER_DOMAINS);
    if (trackerHit) {
      return {
        action: 'cancel',
        event: {
          category: 'tracker',
          target: trackerHit,
          host: reqHost,
          pageHost,
          reason: 'Analytics tracker blocked',
          timestamp: Date.now(),
        },
      };
    }
  }

  if (!isMainFrame && config.blockSocial) {
    const socialHit = hostMatchesList(reqHost, SOCIAL_TRACKERS);
    const isSamePlatform =
      (pageHost.includes('facebook.com') && reqHost.includes('facebook')) ||
      (pageHost.includes('twitter.com') && reqHost.includes('twitter')) ||
      (pageHost.includes('x.com') && reqHost.includes('twitter')) ||
      (pageHost.includes('linkedin.com') && reqHost.includes('licdn')) ||
      (pageHost.includes('tiktok.com') && reqHost.includes('tiktok')) ||
      (pageHost.includes('pinterest.com') && reqHost.includes('pinterest'));

    if (socialHit && !isSamePlatform) {
      return {
        action: 'cancel',
        event: {
          category: 'social',
          target: socialHit,
          host: reqHost,
          pageHost,
          reason: 'Third-party social pixel blocked',
          timestamp: Date.now(),
        },
      };
    }
  }

  return { action: 'allow' };
}
