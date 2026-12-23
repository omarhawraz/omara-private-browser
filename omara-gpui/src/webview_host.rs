use crate::downloads::{downloads_dir, unique_download_path};
use crate::shield::{build_webview_init_script, NativeShieldEngine};
use crate::state::ShieldPreferences;
use crate::vpn::VpnConfig;
use gpui_kit::{App, AppContext as _, Entity, Window};
use gpui_webview::WebView;
use omara_shield_core::Action;
use std::sync::mpsc::Sender;
use wry::{NewWindowResponse, WebViewBuilder};

/// Events pushed asynchronously from native OS WebViews (WebView2 / WKWebView / WebKitGTK)
/// into the GPUI browser state loop.
#[derive(Debug, Clone)]
pub enum WebViewEvent {
    MetaUpdated {
        tab_id: u64,
        title: String,
        url: String,
    },
    HoverUrl {
        tab_id: u64,
        url: String,
    },
    SwipeGesture {
        tab_id: u64,
        direction: SwipeDirection,
    },
    OpenInNewTab {
        url: String,
    },
    ShieldBlocked {
        category: String,
    },
    DownloadStarted {
        url: String,
        filename: String,
        path: String,
    },
    DownloadFinished {
        url: String,
        path: Option<String>,
        success: bool,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SwipeDirection {
    Back,
    Forward,
}

#[derive(serde::Deserialize)]
#[serde(tag = "type")]
enum PageIpcMessage {
    #[serde(rename = "meta")]
    Meta { title: String, url: String },
    #[serde(rename = "hover")]
    Hover { url: String },
    #[serde(rename = "swipe")]
    Swipe { dir: String },
    #[serde(rename = "shield_hit")]
    ShieldHit { kind: String },
}

#[cfg(target_os = "linux")]
fn linux_user_agent() -> &'static str {
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36"
}

/// Create a writable OS WebView data context inside Omara's app data directory so Windows
/// WebView2 never attempts to write next to the executable and never hits `ERROR_INVALID_STATE`
/// when switching proxy profiles.
pub fn create_web_context(vpn: &VpnConfig) -> wry::WebContext {
    let dir = crate::state::data_dir()
        .join("webview-data")
        .join(vpn.profile_key());
    let _ = std::fs::create_dir_all(&dir);
    wry::WebContext::new(Some(dir))
}

fn log_webview_error(url: &str, err: &str) {
    let dir = crate::state::data_dir();
    let _ = std::fs::create_dir_all(&dir);
    let log_path = dir.join("crash.log");
    let entry = format!(
        "[{}] WebView build failed for {url}: {err}\n",
        chrono::Utc::now().to_rfc3339()
    );
    if let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&log_path)
    {
        use std::io::Write as _;
        let _ = file.write_all(entry.as_bytes());
    }
}

/// Spawn a native OS child WebView (Edge WebView2 on Windows, WKWebView on macOS,
/// WebKitGTK on Linux) wired directly to Omara's Rust Shield Core, VPN proxy, IPC bridge, and downloads.
#[allow(clippy::too_many_arguments)]
pub fn create_tab_webview(
    tab_id: u64,
    initial_url: &str,
    shield_engine: NativeShieldEngine,
    shield_prefs: &ShieldPreferences,
    vpn: &VpnConfig,
    web_context: &mut wry::WebContext,
    event_tx: Sender<WebViewEvent>,
    window: &mut Window,
    cx: &mut App,
) -> Result<Entity<WebView>, String> {
    let block_webrtc = vpn.enabled && vpn.block_webrtc_leaks;
    let init_script = build_webview_init_script(shield_prefs, block_webrtc);

    let nav_shield = shield_engine.clone();
    let nav_tx = event_tx.clone();
    let initial_page = initial_url.to_string();

    let ipc_tx = event_tx.clone();
    let new_win_tx = event_tx.clone();
    let dl_start_tx = event_tx.clone();
    let dl_done_tx = event_tx.clone();

    let mut builder = WebViewBuilder::new_with_web_context(web_context)
        .with_url(initial_url)
        .with_autoplay(true)
        .with_clipboard(true)
        .with_back_forward_navigation_gestures(true)
        .with_initialization_script(init_script)
        .with_navigation_handler(move |target_url: String| {
            if !target_url.starts_with("http://") && !target_url.starts_with("https://") {
                return true;
            }
            // Only cancel explicit blocks (Family Safe / custom user-blocked domains).
            // Never cancel top-level redirects (like YouTube ?si=, Google auth, or http->https hops)
            // because WebView2 canceling NavigationStarting mid-redirect breaks page loading.
            match nav_shield.evaluate_navigation(&target_url, &initial_page) {
                Action::Cancel { category, .. } => {
                    let _ = nav_tx.send(WebViewEvent::ShieldBlocked {
                        category: category.to_string(),
                    });
                    false
                }
                Action::Allow | Action::Redirect { .. } => true,
            }
        })
        .with_ipc_handler(move |req| {
            let body = req.body();
            if let Ok(msg) = serde_json::from_str::<PageIpcMessage>(body) {
                match msg {
                    PageIpcMessage::Meta { title, url } => {
                        let _ = ipc_tx.send(WebViewEvent::MetaUpdated { tab_id, title, url });
                    }
                    PageIpcMessage::Hover { url } => {
                        let _ = ipc_tx.send(WebViewEvent::HoverUrl { tab_id, url });
                    }
                    PageIpcMessage::Swipe { dir } => {
                        let direction = if dir == "forward" {
                            SwipeDirection::Forward
                        } else {
                            SwipeDirection::Back
                        };
                        let _ = ipc_tx.send(WebViewEvent::SwipeGesture { tab_id, direction });
                    }
                    PageIpcMessage::ShieldHit { kind } => {
                        let _ = ipc_tx.send(WebViewEvent::ShieldBlocked { category: kind });
                    }
                }
            }
        })
        .with_new_window_req_handler(move |url, _features| {
            if url.starts_with("http://") || url.starts_with("https://") {
                let _ = new_win_tx.send(WebViewEvent::OpenInNewTab { url });
            }
            NewWindowResponse::Deny
        })
        .with_download_started_handler(move |url: String, dest_path: &mut std::path::PathBuf| {
            let dir = downloads_dir();
            let _ = std::fs::create_dir_all(&dir);
            let raw_name = dest_path
                .file_name()
                .and_then(|s| s.to_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| crate::downloads::infer_filename_from_url(&url));
            let (filename, unique_path) = unique_download_path(&dir, &raw_name);
            *dest_path = unique_path.clone();
            let _ = dl_start_tx.send(WebViewEvent::DownloadStarted {
                url,
                filename,
                path: unique_path.to_string_lossy().to_string(),
            });
            true
        })
        .with_download_completed_handler(move |url, path, success| {
            let _ = dl_done_tx.send(WebViewEvent::DownloadFinished {
                url,
                path: path.map(|p| p.to_string_lossy().to_string()),
                success,
            });
        });

    // Keep authentic native Chromium (WebView2) and Safari (WKWebView) User-Agent + Client Hints
    // on Windows and macOS so YouTube, Google, and Cloudflare never reject mismatched headers.
    #[cfg(target_os = "linux")]
    {
        builder = builder.with_user_agent(linux_user_agent());
    }

    if let Some(proxy_cfg) = vpn.to_wry_proxy() {
        builder = builder.with_proxy_config(proxy_cfg);
    }

    let webview = WebView::build(builder, window, cx).map_err(|err| {
        let msg = format!("Failed to initialize native OS WebView: {err}");
        log_webview_error(initial_url, &msg);
        msg
    })?;
    Ok(cx.new(|_| webview))
}
