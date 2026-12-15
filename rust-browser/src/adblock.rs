use scraper::{Html, Selector};
use std::collections::HashSet;
use url::Url;

pub const AD_DOMAINS: &[&str] = &[
    "doubleclick.net",
    "googlesyndication.com",
    "googleadservices.com",
    "adservice.google.com",
    "adnxs.com",
    "taboola.com",
    "outbrain.com",
    "criteo.com",
    "pubmatic.com",
    "rubiconproject.com",
    "amazon-adsystem.com",
    "moatads.com",
    "mediavine.com",
    "adthrive.com",
    "mgid.com",
    "revcontent.com",
    "popads.net",
];

pub const TRACKER_DOMAINS: &[&str] = &[
    "google-analytics.com",
    "googletagmanager.com",
    "scorecardresearch.com",
    "hotjar.com",
    "mixpanel.com",
    "segment.com",
    "fullstory.com",
    "clarity.ms",
    "quantserve.com",
    "chartbeat.com",
    "optimizely.com",
    "newrelic.com",
    "amplitude.com",
    "heapanalytics.com",
    "hs-scripts.com",
    "omtrdc.net",
    "demdex.net",
];

pub const SOCIAL_TRACKERS: &[&str] = &[
    "connect.facebook.net",
    "pixel.facebook.com",
    "ads-twitter.com",
    "analytics.twitter.com",
    "px.ads.linkedin.com",
    "analytics.tiktok.com",
    "ct.pinterest.com",
    "bat.bing.com",
];

const TRACKING_PARAMS: &[&str] = &[
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "fbclid",
    "gclid",
    "msclkid",
    "yclid",
    "mc_cid",
    "mc_eid",
    "igshid",
];

#[derive(Clone, Debug)]
pub struct ShieldConfig {
    pub enabled: bool,
    pub block_ads: bool,
    pub block_trackers: bool,
    pub block_social: bool,
    pub block_cookie_nags: bool,
    pub strip_utm: bool,
    pub https_only: bool,
    pub custom_blocked_domains: Vec<String>,
}

impl Default for ShieldConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            block_ads: true,
            block_trackers: true,
            block_social: true,
            block_cookie_nags: true,
            strip_utm: true,
            https_only: true,
            custom_blocked_domains: vec![
                "doubleclick.net".into(),
                "taboola.com".into(),
                "outbrain.com".into(),
            ],
        }
    }
}

#[derive(Clone, Debug)]
pub enum BlockCategory {
    Ad,
    Tracker,
    Social,
    CookieNag,
    Script,
    UtmParam,
    Custom,
}

#[derive(Clone, Debug)]
pub struct BlockedEntry {
    pub category: BlockCategory,
    pub target: String,
    pub reason: String,
}

#[derive(Clone, Debug)]
pub enum ReaderBlock {
    Heading(u8, String),
    Paragraph(String),
    Bullet(String),
    Quote(String),
}

#[derive(Clone, Debug)]
pub struct CleanPage {
    pub final_url: String,
    pub title: String,
    pub blocks: Vec<ReaderBlock>,
    pub links: Vec<(String, String)>,
    pub blocked: Vec<BlockedEntry>,
    pub utm_stripped: usize,
}

fn match_domain<'a>(candidate: &str, list: &'a [&'a str]) -> Option<&'a str> {
    let lower = candidate.to_ascii_lowercase();
    list.iter().copied().find(|d| lower.contains(d))
}

pub fn strip_tracking_query_params(raw_url: &str) -> (String, usize) {
    let Ok(mut parsed) = Url::parse(raw_url) else {
        return (raw_url.to_string(), 0);
    };
    let tracking_set: HashSet<&str> = TRACKING_PARAMS.iter().copied().collect();
    let mut kept: Vec<(String, String)> = Vec::new();
    let mut removed = 0usize;

    for (k, v) in parsed.query_pairs() {
        if tracking_set.contains(k.to_ascii_lowercase().as_str()) {
            removed += 1;
        } else {
            kept.push((k.into_owned(), v.into_owned()));
        }
    }

    if removed > 0 {
        if kept.is_empty() {
            parsed.set_query(None);
        } else {
            let mut pairs = parsed.query_pairs_mut();
            pairs.clear();
            for (k, v) in kept {
                pairs.append_pair(&k, &v);
            }
        }
    }

    (parsed.to_string(), removed)
}

pub fn sanitize_and_extract(raw_html: &str, final_url: &str, config: &ShieldConfig) -> CleanPage {
    let document = Html::parse_document(raw_html);
    let mut blocked = Vec::new();
    let mut utm_stripped = 0usize;

    if config.enabled {
        // Inspect <script> tags for ads, trackers, social beacons, and custom rules
        if let Ok(sel) = Selector::parse("script") {
            for el in document.select(&sel) {
                let src = el.value().attr("src").unwrap_or("");
                let body: String = el.text().collect();
                let hay = if src.is_empty() { &body } else { src };

                if let Some(custom) = config
                    .custom_blocked_domains
                    .iter()
                    .find(|d| !d.is_empty() && hay.to_ascii_lowercase().contains(&d.to_ascii_lowercase()))
                {
                    blocked.push(BlockedEntry {
                        category: BlockCategory::Custom,
                        target: custom.clone(),
                        reason: "Custom blocklist script stripped".into(),
                    });
                } else if config.block_ads {
                    if let Some(m) = match_domain(hay, AD_DOMAINS) {
                        blocked.push(BlockedEntry {
                            category: BlockCategory::Ad,
                            target: m.into(),
                            reason: "Ad network script blocked".into(),
                        });
                        continue;
                    }
                }

                if config.block_trackers {
                    if let Some(m) = match_domain(hay, TRACKER_DOMAINS) {
                        blocked.push(BlockedEntry {
                            category: BlockCategory::Tracker,
                            target: m.into(),
                            reason: "Analytics tracker blocked".into(),
                        });
                        continue;
                    }
                }

                if config.block_social {
                    if let Some(m) = match_domain(hay, SOCIAL_TRACKERS) {
                        blocked.push(BlockedEntry {
                            category: BlockCategory::Social,
                            target: m.into(),
                            reason: "Social tracking pixel blocked".into(),
                        });
                        continue;
                    }
                }

                if !src.is_empty() {
                    blocked.push(BlockedEntry {
                        category: BlockCategory::Script,
                        target: src.chars().take(60).collect(),
                        reason: "Third-party script disabled".into(),
                    });
                }
            }
        }

        // Detect 1x1 tracking pixels
        if config.block_trackers {
            if let Ok(sel) = Selector::parse("img") {
                for el in document.select(&sel) {
                    let w = el.value().attr("width").unwrap_or("");
                    let h = el.value().attr("height").unwrap_or("");
                    if w == "1" || h == "1" || w == "0" || h == "0" {
                        let src = el.value().attr("src").unwrap_or("tracking-pixel");
                        blocked.push(BlockedEntry {
                            category: BlockCategory::Tracker,
                            target: src.chars().take(60).collect(),
                            reason: "1x1 tracking pixel removed".into(),
                        });
                    }
                }
            }
        }

        // Detect cookie consent banners
        if config.block_cookie_nags {
            for pattern in [
                "[id*=\"onetrust\"]",
                "[class*=\"cookie-banner\"]",
                "[id*=\"cookie-consent\"]",
                "[class*=\"gdpr-banner\"]",
            ] {
                if let Ok(sel) = Selector::parse(pattern) {
                    for _ in document.select(&sel) {
                        blocked.push(BlockedEntry {
                            category: BlockCategory::CookieNag,
                            target: pattern.into(),
                            reason: "Cookie consent overlay removed".into(),
                        });
                    }
                }
            }
        }
    }

    let title = Selector::parse("title")
        .ok()
        .and_then(|s| document.select(&s).next())
        .map(|el| el.text().collect::<String>().trim().to_string())
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| final_url.to_string());

    let mut blocks = Vec::new();
    let mut seen = HashSet::new();

    if let Ok(sel) = Selector::parse("h1, h2, h3, p, li, blockquote") {
        for el in document.select(&sel) {
            if blocks.len() >= 140 {
                break;
            }
            let text = el
                .text()
                .collect::<Vec<_>>()
                .join(" ")
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ");

            if text.len() < 4 || !seen.insert(text.clone()) {
                continue;
            }

            match el.value().name() {
                "h1" => blocks.push(ReaderBlock::Heading(1, text)),
                "h2" => blocks.push(ReaderBlock::Heading(2, text)),
                "h3" => blocks.push(ReaderBlock::Heading(3, text)),
                "blockquote" => blocks.push(ReaderBlock::Quote(text)),
                "li" => blocks.push(ReaderBlock::Bullet(text)),
                _ if text.len() >= 24 => blocks.push(ReaderBlock::Paragraph(text)),
                _ => {}
            }
        }
    }

    let base = Url::parse(final_url).ok();
    let mut links = Vec::new();
    let mut seen_links = HashSet::new();

    if let Ok(sel) = Selector::parse("a[href]") {
        for el in document.select(&sel) {
            if links.len() >= 30 {
                break;
            }
            let Some(href) = el.value().attr("href") else {
                continue;
            };
            let resolved = match &base {
                Some(b) => b.join(href).ok(),
                None => Url::parse(href).ok(),
            };
            let Some(url) = resolved else {
                continue;
            };
            if url.scheme() != "http" && url.scheme() != "https" {
                continue;
            }
            let (clean_url, stripped) = if config.enabled && config.strip_utm {
                strip_tracking_query_params(url.as_str())
            } else {
                (url.to_string(), 0)
            };
            utm_stripped += stripped;

            let label = el.text().collect::<String>().trim().to_string();
            if label.len() >= 3 && seen_links.insert(clean_url.clone()) {
                links.push((label, clean_url));
            }
        }
    }

    if utm_stripped > 0 {
        blocked.push(BlockedEntry {
            category: BlockCategory::UtmParam,
            target: format!("{utm_stripped} query params"),
            reason: "URL tracking parameters stripped".into(),
        });
    }

    CleanPage {
        final_url: final_url.to_string(),
        title,
        blocks,
        links,
        blocked,
        utm_stripped,
    }
}
