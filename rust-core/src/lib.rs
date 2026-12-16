//! Omara Rust Shield Core
//!
//! Brave-inspired high-speed privacy, EasyList adblock, HTTPS-Only, Family Safe,
//! and URL tracker-stripping engine compiled to WebAssembly for Omara Private Browser.

pub mod easylist;
pub mod privacy;

use std::sync::{Mutex, OnceLock};

use easylist::{resource_type_bit, EasyListEngine, RT_MAIN_FRAME};
use privacy::{
    host_matches, host_matches_any, is_protected_core_host, is_third_party_hosts, parse_http_url,
    strip_tracking_params, AD_DOMAINS, FAMILY_SAFE_TERMS, SOCIAL_TRACKERS, TRACKER_DOMAINS,
    YOUTUBE_AD_PATHS,
};

#[derive(Debug, Clone)]
pub struct ShieldConfig {
    pub enabled: bool,
    pub block_ads: bool,
    pub block_trackers: bool,
    pub block_social: bool,
    pub strip_utm: bool,
    pub https_only: bool,
    pub family_safe: bool,
    pub custom_blocked_domains: Vec<String>,
    pub paused_hosts: Vec<String>,
}

impl Default for ShieldConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            block_ads: true,
            block_trackers: true,
            block_social: true,
            strip_utm: true,
            https_only: true,
            family_safe: false,
            custom_blocked_domains: Vec::new(),
            paused_hosts: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Action {
    Allow,
    Cancel {
        category: &'static str,
        target: String,
        host: String,
        page_host: String,
        reason: String,
    },
    Redirect {
        redirect_url: String,
        category: Option<&'static str>,
        target: String,
        host: String,
        page_host: String,
        reason: String,
    },
}

pub struct OmaraShieldState {
    pub config: ShieldConfig,
    pub easylist: EasyListEngine,
    pub last_output: Vec<u8>,
}

impl OmaraShieldState {
    pub fn new() -> Self {
        Self {
            config: ShieldConfig::default(),
            easylist: EasyListEngine::new(),
            last_output: Vec::new(),
        }
    }

    pub fn rule_count(&self) -> usize {
        AD_DOMAINS.len()
            + TRACKER_DOMAINS.len()
            + SOCIAL_TRACKERS.len()
            + YOUTUBE_AD_PATHS.len()
            + FAMILY_SAFE_TERMS.len()
            + self.easylist.total_rules
    }

    pub fn evaluate(&self, raw_url: &str, resource_type: &str, page_url: &str) -> Action {
        let Some(parsed) = parse_http_url(raw_url) else {
            return Action::Allow;
        };

        let req_host = parsed.host.as_str();
        let page_host_owned = parse_http_url(page_url)
            .map(|p| p.host)
            .unwrap_or_else(|| parsed.host.clone());
        let page_host = page_host_owned.as_str();
        let rt_bit = resource_type_bit(resource_type);
        let is_main_frame = rt_bit == RT_MAIN_FRAME;

        // 1. Family Safe guard applies even if shields are paused
        if self.config.family_safe {
            let lower_url = raw_url.to_ascii_lowercase();
            if let Some(&hit) = FAMILY_SAFE_TERMS.iter().find(|&&t| lower_url.contains(t)) {
                return Action::Cancel {
                    category: "custom",
                    target: req_host.to_string(),
                    host: req_host.to_string(),
                    page_host: page_host.to_string(),
                    reason: format!("Blocked by Rust Family Safe filter ({})", hit),
                };
            }
        }

        // 2. Respect global toggle & per-site pause
        if !self.config.enabled {
            return Action::Allow;
        }
        if self
            .config
            .paused_hosts
            .iter()
            .any(|h| !h.is_empty() && host_matches(page_host, h))
        {
            return Action::Allow;
        }

        // 3. HTTPS-Only upgrade on top-level navigations
        if self.config.https_only
            && is_main_frame
            && !parsed.is_https
            && req_host != "localhost"
            && req_host != "127.0.0.1"
            && !req_host.ends_with(".local")
        {
            let upgraded = format!("https://{}", &raw_url[7..]);
            return Action::Redirect {
                redirect_url: upgraded,
                category: None,
                target: String::new(),
                host: req_host.to_string(),
                page_host: page_host.to_string(),
                reason: String::new(),
            };
        }

        // 4. Strip UTM & ad-click tracking parameters on top-level navigations
        if self.config.strip_utm && is_main_frame {
            let (cleaned, stripped) = strip_tracking_params(raw_url);
            if !stripped.is_empty() && cleaned != raw_url {
                return Action::Redirect {
                    redirect_url: cleaned,
                    category: Some("utm-param"),
                    target: stripped.join(", "),
                    host: req_host.to_string(),
                    page_host: page_host.to_string(),
                    reason: format!("Rust Shield stripped {} tracking param(s)", stripped.len()),
                };
            }
        }

        // 5. Custom user-blocked domains
        for dom in &self.config.custom_blocked_domains {
            let clean = dom.trim().trim_start_matches("*.").to_ascii_lowercase();
            if !clean.is_empty() && host_matches(req_host, &clean) {
                return Action::Cancel {
                    category: "custom",
                    target: clean,
                    host: req_host.to_string(),
                    page_host: page_host.to_string(),
                    reason: "Blocked by your custom rule".to_string(),
                };
            }
        }

        // Never block top-level mainFrame navigations via ad/tracker lists
        if is_main_frame {
            return Action::Allow;
        }

        let path_lower = parsed.path_and_query.to_ascii_lowercase();

        // 6. YouTube ad/telemetry subrequests (never touch googlevideo.com or ytimg.com)
        if self.config.block_ads
            && (req_host == "www.youtube.com"
                || req_host == "m.youtube.com"
                || req_host == "youtube.com")
        {
            if let Some(&pat) = YOUTUBE_AD_PATHS.iter().find(|&&p| path_lower.contains(p)) {
                return Action::Cancel {
                    category: "ad",
                    target: format!("{}{}", req_host, pat),
                    host: req_host.to_string(),
                    page_host: page_host.to_string(),
                    reason: "YouTube ad request blocked by Rust Shield".to_string(),
                };
            }
        }

        // 7. Fast built-in ad, tracker, and social pixel lists
        if self.config.block_ads {
            if let Some(hit) = host_matches_any(req_host, AD_DOMAINS) {
                return Action::Cancel {
                    category: "ad",
                    target: hit.to_string(),
                    host: req_host.to_string(),
                    page_host: page_host.to_string(),
                    reason: "Ad network blocked by Rust Shield".to_string(),
                };
            }
        }

        if self.config.block_trackers {
            if let Some(hit) = host_matches_any(req_host, TRACKER_DOMAINS) {
                return Action::Cancel {
                    category: "tracker",
                    target: hit.to_string(),
                    host: req_host.to_string(),
                    page_host: page_host.to_string(),
                    reason: "Tracker blocked by Rust Shield".to_string(),
                };
            }
        }

        if self.config.block_social {
            if let Some(hit) = host_matches_any(req_host, SOCIAL_TRACKERS) {
                let same_platform = (page_host.contains("facebook.com")
                    && req_host.contains("facebook"))
                    || ((page_host.contains("twitter.com") || page_host.contains("x.com"))
                        && req_host.contains("twitter"))
                    || (page_host.contains("linkedin.com") && req_host.contains("licdn"))
                    || (page_host.contains("tiktok.com") && req_host.contains("tiktok"))
                    || (page_host.contains("pinterest.com") && req_host.contains("pinterest"));
                if !same_platform {
                    return Action::Cancel {
                        category: "social",
                        target: hit.to_string(),
                        host: req_host.to_string(),
                        page_host: page_host.to_string(),
                        reason: "Social tracker pixel blocked by Rust Shield".to_string(),
                    };
                }
            }
        }

        // 8. Full 80,000+ community EasyList / EasyPrivacy Rust engine (protects video & wiki CDNs)
        if (self.config.block_ads || self.config.block_trackers) && !is_protected_core_host(req_host)
        {
            let is_tp = is_third_party_hosts(req_host, page_host);
            if let Some(matched) = self.easylist.matches(req_host, &path_lower, is_tp, rt_bit) {
                return Action::Cancel {
                    category: if self.config.block_ads { "ad" } else { "tracker" },
                    target: matched,
                    host: req_host.to_string(),
                    page_host: page_host.to_string(),
                    reason: "Blocked by Omara Rust EasyList Engine".to_string(),
                };
            }
        }

        Action::Allow
    }
}

static GLOBAL_STATE: OnceLock<Mutex<OmaraShieldState>> = OnceLock::new();

fn state() -> &'static Mutex<OmaraShieldState> {
    GLOBAL_STATE.get_or_init(|| Mutex::new(OmaraShieldState::new()))
}

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {}
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn serialize_action(action: &Action) -> String {
    match action {
        Action::Allow => r#"{"action":"allow"}"#.to_string(),
        Action::Cancel {
            category,
            target,
            host,
            page_host,
            reason,
        } => format!(
            r#"{{"action":"cancel","category":{},"target":{},"host":{},"pageHost":{},"reason":{}}}"#,
            json_escape(category),
            json_escape(target),
            json_escape(host),
            json_escape(page_host),
            json_escape(reason)
        ),
        Action::Redirect {
            redirect_url,
            category,
            target,
            host,
            page_host,
            reason,
        } => match category {
            Some(cat) => format!(
                r#"{{"action":"redirect","redirectURL":{},"category":{},"target":{},"host":{},"pageHost":{},"reason":{}}}"#,
                json_escape(redirect_url),
                json_escape(cat),
                json_escape(target),
                json_escape(host),
                json_escape(page_host),
                json_escape(reason)
            ),
            None => format!(
                r#"{{"action":"redirect","redirectURL":{}}}"#,
                json_escape(redirect_url)
            ),
        },
    }
}

// =============================================================================
// Zero-dependency C-ABI WebAssembly Exports for Electron Main Process
// =============================================================================

#[no_mangle]
pub extern "C" fn omara_alloc(len: usize) -> *mut u8 {
    let mut buf = Vec::<u8>::with_capacity(len);
    let ptr = buf.as_mut_ptr();
    std::mem::forget(buf);
    ptr
}

#[no_mangle]
pub extern "C" fn omara_dealloc(ptr: *mut u8, len: usize) {
    if !ptr.is_null() && len > 0 {
        unsafe {
            let _ = Vec::from_raw_parts(ptr, 0, len);
        }
    }
}

unsafe fn read_utf8<'a>(ptr: *const u8, len: usize) -> &'a str {
    if ptr.is_null() || len == 0 {
        return "";
    }
    let slice = std::slice::from_raw_parts(ptr, len);
    std::str::from_utf8(slice).unwrap_or("")
}

/// Loads EasyList / EasyPrivacy / Hosts filter text into the Rust engine.
/// Returns total active rule count.
#[no_mangle]
pub extern "C" fn omara_load_filter_list(ptr: *const u8, len: usize) -> usize {
    let text = unsafe { read_utf8(ptr, len) };
    let mut guard = state().lock().unwrap();
    guard.easylist.load_list(text);
    guard.rule_count()
}

#[no_mangle]
pub extern "C" fn omara_get_rule_count() -> usize {
    state().lock().unwrap().rule_count()
}

/// Updates boolean flags + newline-separated custom blocked domains & paused hosts.
#[no_mangle]
pub extern "C" fn omara_set_config(
    flags: u32,
    custom_ptr: *const u8,
    custom_len: usize,
    paused_ptr: *const u8,
    paused_len: usize,
) {
    let custom_str = unsafe { read_utf8(custom_ptr, custom_len) };
    let paused_str = unsafe { read_utf8(paused_ptr, paused_len) };

    let mut guard = state().lock().unwrap();
    guard.config.enabled = (flags & (1 << 0)) != 0;
    guard.config.block_ads = (flags & (1 << 1)) != 0;
    guard.config.block_trackers = (flags & (1 << 2)) != 0;
    guard.config.block_social = (flags & (1 << 3)) != 0;
    guard.config.strip_utm = (flags & (1 << 4)) != 0;
    guard.config.https_only = (flags & (1 << 5)) != 0;
    guard.config.family_safe = (flags & (1 << 6)) != 0;
    guard.config.custom_blocked_domains = custom_str
        .lines()
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty())
        .collect();
    guard.config.paused_hosts = paused_str
        .lines()
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty())
        .collect();
}

/// Evaluates a network request in Rust. Returns length of JSON result buffer;
/// fast path returns 0 for `allow` without allocating JSON!
#[no_mangle]
pub extern "C" fn omara_evaluate_request(
    url_ptr: *const u8,
    url_len: usize,
    rt_ptr: *const u8,
    rt_len: usize,
    page_ptr: *const u8,
    page_len: usize,
) -> usize {
    let raw_url = unsafe { read_utf8(url_ptr, url_len) };
    let rt = unsafe { read_utf8(rt_ptr, rt_len) };
    let page_url = unsafe { read_utf8(page_ptr, page_len) };

    let mut guard = state().lock().unwrap();
    let action = guard.evaluate(raw_url, rt, page_url);
    if matches!(action, Action::Allow) {
        guard.last_output.clear();
        return 0;
    }
    let json = serialize_action(&action);
    guard.last_output = json.into_bytes();
    guard.last_output.len()
}

#[no_mangle]
pub extern "C" fn omara_result_ptr() -> *const u8 {
    state().lock().unwrap().last_output.as_ptr()
}

#[no_mangle]
pub extern "C" fn omara_is_third_party(
    url_ptr: *const u8,
    url_len: usize,
    page_ptr: *const u8,
    page_len: usize,
) -> u32 {
    let raw_url = unsafe { read_utf8(url_ptr, url_len) };
    let page_url = unsafe { read_utf8(page_ptr, page_len) };
    let (Some(u), Some(p)) = (parse_http_url(raw_url), parse_http_url(page_url)) else {
        return 0;
    };
    if is_third_party_hosts(&u.host, &p.host) {
        1
    } else {
        0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_ads_and_youtube_telemetry_but_allows_video_and_wikipedia() {
        let mut engine = OmaraShieldState::new();
        engine.easylist.load_list(
            r#"
! EasyList sample
||adserver.example.com^
||tracker.example.net^$third-party,script
@@||allowed.adserver.example.com^
0.0.0.0 metrics.badcorp.io
"#,
        );

        // Blocks EasyList domain
        assert!(matches!(
            engine.evaluate("https://adserver.example.com/banner.js", "script", "https://news.com"),
            Action::Cancel { .. }
        ));
        // Respects EasyList exception
        assert_eq!(
            engine.evaluate(
                "https://allowed.adserver.example.com/ok.js",
                "script",
                "https://news.com"
            ),
            Action::Allow
        );
        // Blocks YouTube ad path
        assert!(matches!(
            engine.evaluate(
                "https://www.youtube.com/pagead/interaction/?ai=1",
                "xhr",
                "https://www.youtube.com/watch?v=abc"
            ),
            Action::Cancel { .. }
        ));
        // Allows YouTube video stream
        assert_eq!(
            engine.evaluate(
                "https://rr1---sn-abc.googlevideo.com/videoplayback?id=1",
                "media",
                "https://www.youtube.com/watch?v=abc"
            ),
            Action::Allow
        );
        // Allows Wikipedia & Wikimedia CDN
        assert_eq!(
            engine.evaluate(
                "https://upload.wikimedia.org/wikipedia/commons/logo.png",
                "image",
                "https://en.wikipedia.org/wiki/Rust"
            ),
            Action::Allow
        );
        // Strips UTM tracking parameters on top-level navigation
        match engine.evaluate(
            "https://example.com/article?utm_source=x&id=42&fbclid=abc",
            "mainFrame",
            "https://example.com/",
        ) {
            Action::Redirect { redirect_url, .. } => {
                assert_eq!(redirect_url, "https://example.com/article?id=42");
            }
            other => panic!("Expected redirect, got {:?}", other),
        }
        // Upgrades HTTP to HTTPS
        match engine.evaluate("http://wikipedia.org/wiki/Main_Page", "mainFrame", "") {
            Action::Redirect { redirect_url, .. } => {
                assert_eq!(redirect_url, "https://wikipedia.org/wiki/Main_Page");
            }
            other => panic!("Expected HTTPS upgrade, got {:?}", other),
        }
    }
}
