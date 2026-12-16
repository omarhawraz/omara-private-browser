//! Built-in high-speed privacy rules, domain classification, HTTPS upgrade, and UTM stripping.

pub const AD_DOMAINS: &[&str] = &[
    "doubleclick.net",
    "googlesyndication.com",
    "googleadservices.com",
    "adservice.google.com",
    "pagead2.googlesyndication.com",
    "tpc.googlesyndication.com",
    "adnxs.com",
    "taboola.com",
    "outbrain.com",
    "criteo.com",
    "criteo.net",
    "pubmatic.com",
    "rubiconproject.com",
    "openx.net",
    "amazon-adsystem.com",
    "advertising.com",
    "moatads.com",
    "casalemedia.com",
    "mediavine.com",
    "adthrive.com",
    "mgid.com",
    "revcontent.com",
    "zedo.com",
    "bidswitch.net",
    "popads.net",
    "propellerads.net",
    "propellerads.com",
    "adroll.com",
    "adsrvr.org",
    "smartadserver.com",
    "indexww.com",
    "lijit.com",
    "33across.com",
    "sharethrough.com",
    "teads.tv",
    "adform.net",
    "gumgum.com",
    "yieldmo.com",
    "spotxchange.com",
    "media.net",
];

pub const TRACKER_DOMAINS: &[&str] = &[
    "google-analytics.com",
    "googletagmanager.com",
    "analytics.google.com",
    "scorecardresearch.com",
    "hotjar.com",
    "mixpanel.com",
    "segment.com",
    "segment.io",
    "fullstory.com",
    "clarity.ms",
    "quantserve.com",
    "chartbeat.com",
    "chartbeat.net",
    "optimizely.com",
    "newrelic.com",
    "nr-data.net",
    "amplitude.com",
    "heapanalytics.com",
    "mouseflow.com",
    "crazyegg.com",
    "kissmetrics.com",
    "pardot.com",
    "hs-scripts.com",
    "hs-analytics.net",
    "marketo.net",
    "omtrdc.net",
    "demdex.net",
    "bluekai.com",
    "krxd.net",
    "sentry-cdn.com",
    "bugsnag.com",
    "datadoghq-browser-agent.com",
    "branch.io",
    "appsflyer.com",
    "adjust.com",
];

pub const SOCIAL_TRACKERS: &[&str] = &[
    "connect.facebook.net",
    "pixel.facebook.com",
    "ads-twitter.com",
    "analytics.twitter.com",
    "static.ads-twitter.com",
    "px.ads.linkedin.com",
    "snap.licdn.com",
    "analytics.tiktok.com",
    "ct.pinterest.com",
    "sc-static.net",
    "bat.bing.com",
];

pub const YOUTUBE_AD_PATHS: &[&str] = &[
    "/pagead/",
    "/api/stats/ads",
    "/ptracking",
    "/get_midroll_info",
    "/youtubei/v1/log_event",
];

pub const FAMILY_SAFE_TERMS: &[&str] = &[
    "pornhub",
    "xvideos",
    "xnxx",
    "xhamster",
    "redtube",
    "youporn",
    "onlyfans",
    "chaturbate",
    "brazzers",
    "bet365",
    "draftkings",
    "fanduel",
    "pokerstars",
    "888casino",
    "stake.com",
];

pub const TRACKING_PARAMS: &[&str] = &[
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "utm_id",
    "fbclid",
    "gclid",
    "dclid",
    "msclkid",
    "yclid",
    "mc_cid",
    "mc_eid",
    "_hsenc",
    "_hsmi",
    "igshid",
    "ref_src",
    "ref_url",
    "vero_id",
    "wickedid",
    "oly_anon_id",
    "oly_enc_id",
    "si",
];

pub const ESSENTIAL_CDN_ROOTS: &[&str] = &[
    "google.com",
    "gstatic.com",
    "googleapis.com",
    "googleusercontent.com",
    "ggpht.com",
    "youtube.com",
    "youtu.be",
    "googlevideo.com",
    "ytimg.com",
    "wikipedia.org",
    "wikimedia.org",
    "wiktionary.org",
    "microsoftonline.com",
    "live.com",
    "apple.com",
    "github.com",
    "githubusercontent.com",
    "githubassets.com",
    "cloudflare.com",
    "hcaptcha.com",
    "recaptcha.net",
    "stripe.com",
    "paypal.com",
    "openai.com",
    "chatgpt.com",
    "anthropic.com",
    "claude.ai",
    "redd.it",
    "redditstatic.com",
    "redditmedia.com",
    "twimg.com",
    "fbcdn.net",
    "cdninstagram.com",
    "cloudfront.net",
    "fastly.net",
    "akamaihd.net",
];

pub const PROTECTED_CORE_ROOTS: &[&str] = &[
    "googlevideo.com",
    "ytimg.com",
    "ggpht.com",
    "wikipedia.org",
    "wikimedia.org",
];

/// Fast zero-allocation HTTP(S) URL parser extracting scheme, lowercase host, and path+query.
#[derive(Debug, Clone)]
pub struct ParsedUrl {
    pub is_https: bool,
    pub host: String,
    pub path_and_query: String,
}

pub fn parse_http_url(raw: &str) -> Option<ParsedUrl> {
    let trimmed = raw.trim();
    let (is_https, rest) = if let Some(r) = trimmed.strip_prefix("https://") {
        (true, r)
    } else if let Some(r) = trimmed.strip_prefix("http://") {
        (false, r)
    } else if trimmed.len() >= 8 && trimmed[..8].eq_ignore_ascii_case("https://") {
        (true, &trimmed[8..])
    } else if trimmed.len() >= 7 && trimmed[..7].eq_ignore_ascii_case("http://") {
        (false, &trimmed[7..])
    } else {
        return None;
    };

    let authority_end = rest
        .find(|c| c == '/' || c == '?' || c == '#')
        .unwrap_or(rest.len());
    let authority = &rest[..authority_end];
    let host_port = authority.rsplit('@').next().unwrap_or(authority);
    let host_raw = if host_port.starts_with('[') {
        host_port.split(']').next().unwrap_or(host_port).trim_start_matches('[')
    } else {
        host_port.split(':').next().unwrap_or(host_port)
    };

    if host_raw.is_empty() {
        return None;
    }

    let path_and_query = if authority_end < rest.len() {
        rest[authority_end..].to_string()
    } else {
        "/".to_string()
    };

    Some(ParsedUrl {
        is_https,
        host: host_raw.to_ascii_lowercase().trim_end_matches('.').to_string(),
        path_and_query,
    })
}

pub fn host_matches(host: &str, domain: &str) -> bool {
    if host == domain {
        return true;
    }
    if host.len() > domain.len() && host.ends_with(domain) {
        let prefix_idx = host.len() - domain.len() - 1;
        return host.as_bytes()[prefix_idx] == b'.';
    }
    false
}

pub fn host_matches_any<'a>(host: &str, list: &'a [&'a str]) -> Option<&'a str> {
    for &dom in list {
        if host_matches(host, dom) {
            return Some(dom);
        }
    }
    None
}

pub fn is_protected_core_host(host: &str) -> bool {
    host_matches_any(host, PROTECTED_CORE_ROOTS).is_some()
}

pub fn registrable_domain(host: &str) -> String {
    let clean = host.trim_end_matches('.');
    let parts: Vec<&str> = clean.split('.').filter(|p| !p.is_empty()).collect();
    if parts.len() <= 2 {
        return clean.to_string();
    }
    let last_two = format!("{}.{}", parts[parts.len() - 2], parts[parts.len() - 1]);
    let is_multi_tld = matches!(
        last_two.as_str(),
        "co.uk" | "org.uk" | "com.au" | "co.jp" | "com.tr" | "com.br" | "co.in"
    );
    if is_multi_tld && parts.len() >= 3 {
        format!(
            "{}.{}.{}",
            parts[parts.len() - 3],
            parts[parts.len() - 2],
            parts[parts.len() - 1]
        )
    } else {
        last_two
    }
}

pub fn is_third_party_hosts(req_host: &str, page_host: &str) -> bool {
    if req_host.is_empty() || page_host.is_empty() {
        return false;
    }
    let req_root = registrable_domain(req_host);
    let page_root = registrable_domain(page_host);
    if req_root == page_root {
        return false;
    }
    if ESSENTIAL_CDN_ROOTS.iter().any(|&r| r == req_root) {
        return false;
    }
    true
}

/// Strips UTM & ad-click tracking parameters from a URL in pure Rust.
/// Returns `(cleaned_url, stripped_param_names)`.
pub fn strip_tracking_params(raw_url: &str) -> (String, Vec<String>) {
    let Some(q_idx) = raw_url.find('?') else {
        return (raw_url.to_string(), Vec::new());
    };

    let base = &raw_url[..q_idx];
    let after_q = &raw_url[q_idx + 1..];
    let (query, fragment) = match after_q.find('#') {
        Some(h_idx) => (&after_q[..h_idx], &after_q[h_idx..]),
        None => (after_q, ""),
    };

    let mut kept = Vec::new();
    let mut stripped = Vec::new();

    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        let key_raw = pair.split('=').next().unwrap_or(pair);
        let key_lower = key_raw.to_ascii_lowercase();
        if TRACKING_PARAMS.iter().any(|&p| p == key_lower) {
            stripped.push(key_raw.to_string());
        } else {
            kept.push(pair);
        }
    }

    if stripped.is_empty() {
        return (raw_url.to_string(), stripped);
    }

    let mut out = String::with_capacity(raw_url.len());
    out.push_str(base);
    if !kept.is_empty() {
        out.push('?');
        out.push_str(&kept.join("&"));
    }
    out.push_str(fragment);
    (out, stripped)
}
