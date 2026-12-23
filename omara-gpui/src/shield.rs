use crate::state::ShieldPreferences;
use omara_shield_core::{Action, OmaraShieldState, ShieldConfig};
use std::sync::{Arc, Mutex};

/// Native Rust Shield Core wrapping `omara_shield_core::OmaraShieldState` directly
/// (zero WASM/IPC overhead — sub-microsecond evaluation).
#[derive(Clone)]
pub struct NativeShieldEngine {
    inner: Arc<Mutex<OmaraShieldState>>,
}

impl NativeShieldEngine {
    pub fn new(prefs: &ShieldPreferences) -> Self {
        let mut state = OmaraShieldState::new();
        state.config = to_core_config(prefs);
        Self {
            inner: Arc::new(Mutex::new(state)),
        }
    }

    pub fn update_preferences(&self, prefs: &ShieldPreferences) {
        if let Ok(mut guard) = self.inner.lock() {
            guard.config = to_core_config(prefs);
        }
    }

    pub fn rule_count(&self) -> usize {
        self.inner.lock().map(|g| g.rule_count()).unwrap_or(0)
    }

    pub fn evaluate_navigation(&self, raw_url: &str, page_url: &str) -> Action {
        self.inner
            .lock()
            .map(|g| g.evaluate(raw_url, "main_frame", page_url))
            .unwrap_or(Action::Allow)
    }

    #[allow(dead_code)]
    pub fn evaluate_subresource(&self, raw_url: &str, resource_type: &str, page_url: &str) -> Action {
        self.inner
            .lock()
            .map(|g| g.evaluate(raw_url, resource_type, page_url))
            .unwrap_or(Action::Allow)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_shield_allows_youtube_and_wikipedia_and_blocks_ads() {
        let prefs = ShieldPreferences::default();
        let engine = NativeShieldEngine::new(&prefs);
        assert!(engine.rule_count() > 50);

        // YouTube & Wikipedia must load cleanly
        assert_eq!(
            engine.evaluate_navigation("https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com"),
            Action::Allow
        );
        assert_eq!(
            engine.evaluate_navigation("https://en.wikipedia.org/wiki/Rust_(programming_language)", "https://en.wikipedia.org"),
            Action::Allow
        );

        // Tracking parameters stripped on main navigation
        match engine.evaluate_navigation("https://example.com/article?utm_source=twitter&id=7", "https://example.com") {
            Action::Redirect { redirect_url, .. } => assert_eq!(redirect_url, "https://example.com/article?id=7"),
            other => panic!("expected UTM strip redirect, got {other:?}"),
        }

        // Ad subresources blocked
        match engine.evaluate_subresource("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js", "script", "https://example.com") {
            Action::Cancel { .. } => {}
            other => panic!("expected ad subresource cancel, got {other:?}"),
        }
    }
}

fn to_core_config(prefs: &ShieldPreferences) -> ShieldConfig {
    ShieldConfig {
        enabled: prefs.enabled,
        block_ads: prefs.block_ads,
        block_trackers: prefs.block_trackers,
        block_social: prefs.block_social,
        strip_utm: prefs.strip_utm,
        https_only: prefs.https_only,
        family_safe: prefs.family_safe,
        custom_blocked_domains: prefs.custom_blocked_domains.clone(),
        paused_hosts: prefs.paused_hosts.clone(),
    }
}

/// JavaScript initialization script injected natively into every OS WebView on document start.
/// Handles:
/// 1. In-page ad & cookie-nag cosmetic hiding + YouTube ad acceleration/skipping
/// 2. Live URL / document title sync back to GPUI via `window.ipc.postMessage`
/// 3. Two-finger horizontal trackpad swipe gestures (Back / Forward)
/// 4. Hover link target URL reporting
pub fn build_webview_init_script(prefs: &ShieldPreferences, block_webrtc: bool) -> String {
    let shield_enabled = prefs.enabled;
    let block_ads = prefs.enabled && prefs.block_ads;
    let block_nags = prefs.enabled && prefs.block_cookie_nags;
    let webrtc_guard = if block_webrtc {
        r#"
  // 0. WebRTC IP Leak Guard (prevents sites from bypassing Omara VPN/Proxy via ICE candidates)
  try {
    const OrigRTC = window.RTCPeerConnection || window.webkitRTCPeerConnection;
    if (OrigRTC) {
      const GuardedRTC = function(config, constraints) {
        const safe = Object.assign({}, config || {}, { iceTransportPolicy: 'relay' });
        return new OrigRTC(safe, constraints);
      };
      GuardedRTC.prototype = OrigRTC.prototype;
      window.RTCPeerConnection = GuardedRTC;
      if (window.webkitRTCPeerConnection) window.webkitRTCPeerConnection = GuardedRTC;
    }
  } catch (_) {}
"#
    } else {
        ""
    };

    format!(
        r#"(() => {{
  if (window.__omaraInjected) return;
  window.__omaraInjected = true;
{webrtc_guard}
  const post = (payload) => {{
    try {{
      if (window.ipc && typeof window.ipc.postMessage === 'function') {{
        window.ipc.postMessage(JSON.stringify(payload));
      }}
    }} catch (_) {{}}
  }};

  // 1. Report title & URL changes to Rust GPUI shell
  let lastTitle = '';
  let lastHref = '';
  const syncMeta = () => {{
    const title = document.title || location.hostname || 'Omara';
    const href = location.href || '';
    if (title !== lastTitle || href !== lastHref) {{
      lastTitle = title;
      lastHref = href;
      post({{ type: 'meta', title, url: href }});
    }}
  }};
  window.addEventListener('DOMContentLoaded', syncMeta);
  window.addEventListener('load', syncMeta);
  window.addEventListener('popstate', syncMeta);
  window.addEventListener('hashchange', syncMeta);
  setInterval(syncMeta, 900);

  // 2. Hover link preview
  let lastHover = '';
  document.addEventListener('mouseover', (e) => {{
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    const href = a ? a.href : '';
    if (href !== lastHover) {{
      lastHover = href;
      post({{ type: 'hover', url: href }});
    }}
  }}, {{ passive: true }});

  // 3. Two-finger horizontal trackpad swipe gesture -> Back / Forward
  let swipeAccum = 0;
  let swipeTimer = null;
  let swipeCooldown = 0;
  window.addEventListener('wheel', (e) => {{
    const now = Date.now();
    if (now < swipeCooldown) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.4 && Math.abs(e.deltaX) > 6) {{
      const el = e.target && e.target.closest ? e.target.closest('[style*="overflow"], pre, table') : null;
      if (el && el.scrollWidth > el.clientWidth + 4) return;
      swipeAccum += e.deltaX;
      clearTimeout(swipeTimer);
      swipeTimer = setTimeout(() => {{ swipeAccum = 0; }}, 180);
      if (swipeAccum <= -140) {{
        swipeAccum = 0;
        swipeCooldown = now + 500;
        post({{ type: 'swipe', dir: 'back' }});
      }} else if (swipeAccum >= 140) {{
        swipeAccum = 0;
        swipeCooldown = now + 500;
        post({{ type: 'swipe', dir: 'forward' }});
      }}
    }}
  }}, {{ passive: true }});

  // 4. Rust Shield Cosmetic & YouTube Ad Cleaner
  const shieldEnabled = {shield_enabled};
  const blockAds = {block_ads};
  const blockNags = {block_nags};

  if (shieldEnabled) {{
    const selectors = [];
    if (blockAds) {{
      selectors.push(
        'ins.adsbygoogle',
        '[id^="google_ads_iframe"]',
        '[id^="div-gpt-ad"]',
        'iframe[src*="doubleclick.net"]',
        'iframe[src*="googlesyndication.com"]',
        '.ad-container',
        '.sponsored-content',
        'ytd-ad-slot-renderer',
        'ytd-in-feed-ad-layout-renderer',
        'ytd-banner-promo-renderer',
        'ytd-display-ad-renderer',
        '#player-ads',
        '.ytp-ad-overlay-container',
        '.ytp-ad-text-overlay'
      );
    }}
    if (blockNags) {{
      selectors.push(
        '#onetrust-consent-sdk',
        '.fc-consent-root',
        '[id*="cookie-banner"]',
        '[class*="cookie-banner"]',
        '[id*="cookie-consent"]',
        '[class*="cookie-consent"]'
      );
    }}

    const injectStyle = () => {{
      if (!selectors.length || document.getElementById('__omara-shield-css')) return;
      const style = document.createElement('style');
      style.id = '__omara-shield-css';
      style.textContent = selectors.join(', ') + ' {{ display: none !important; visibility: hidden !important; }}';
      (document.head || document.documentElement).appendChild(style);
    }};

    if (document.documentElement) injectStyle();
    window.addEventListener('DOMContentLoaded', injectStyle);

    // YouTube auto-skip ad helper (keeps video playback smooth)
    if (blockAds && location.hostname.includes('youtube.com')) {{
      setInterval(() => {{
        try {{
          const skipBtn = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern');
          if (skipBtn) {{
            skipBtn.click();
            post({{ type: 'shield_hit', kind: 'ad' }});
          }}
          const player = document.querySelector('.html5-video-player');
          const video = document.querySelector('video');
          if (player && player.classList.contains('ad-showing') && video && isFinite(video.duration) && video.duration > 0) {{
            video.muted = true;
            video.currentTime = video.duration;
            post({{ type: 'shield_hit', kind: 'ad' }});
          }}
        }} catch (_) {{}}
      }}, 450);
    }}
  }}
}})();"#,
        shield_enabled = if shield_enabled { "true" } else { "false" },
        block_ads = if block_ads { "true" } else { "false" },
        block_nags = if block_nags { "true" } else { "false" },
    )
}
