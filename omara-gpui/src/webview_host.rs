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
    ShieldRedirect {
        tab_id: u64,
        url: String,
        utm_stripped: bool,
        https_upgraded: bool,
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

fn default_user_agent() -> &'static str {
    #[cfg(target_os = "macos")]
    {
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15"
    }
    #[cfg(not(target_os = "macos"))]
    {
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36"
    }
}

/// Spawn a native OS child WebView (Edge WebView2 on Windows, WKWebView on macOS,
/// WebKitGTK on Linux) wired directly to Omara's Rust Shield Core, VPN proxy, IPC bridge, and downloads.
pub fn create_tab_webview(
    tab_id: u64,
    initial_url: &str,
    shield_engine: NativeShieldEngine,
    shield_prefs: &ShieldPreferences,
    vpn: &VpnConfig,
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

    let mut builder = WebViewBuilder::new()
        .with_url(initial_url)
        .with_user_agent(default_user_agent())
        .with_autoplay(true)
        .with_clipboard(true)
        .with_initialization_script(init_script)
        .with_navigation_handler(move |target_url: String| {
            if !target_url.starts_with("http://") && !target_url.starts_with("https://") {
                return true;
            }
            match nav_shield.evaluate_navigation(&target_url, &initial_page) {
                Action::Allow => true,
                Action::Cancel { category, .. } => {
                    let _ = nav_tx.send(WebViewEvent::ShieldBlocked {
                        category: category.to_string(),
                    });
                    false
                }
                Action::Redirect {
                    redirect_url,
                    category,
                    ..
                } => {
                    let utm_stripped = category == Some("utm");
                    let https_upgraded =
                        target_url.starts_with("http://") && redirect_url.starts_with("https://");
                    let _ = nav_tx.send(WebViewEvent::ShieldRedirect {
                        tab_id,
                        url: redirect_url,
                        utm_stripped,
                        https_upgraded,
                    });
                    false
                }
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

    if let Some(proxy_cfg) = vpn.to_wry_proxy() {
        builder = builder.with_proxy_config(proxy_cfg);
    }

    let webview = WebView::build(builder, window, cx)
        .map_err(|err| format!("Failed to initialize native OS WebView: {err}"))?;
    Ok(cx.new(|_| webview))
}
