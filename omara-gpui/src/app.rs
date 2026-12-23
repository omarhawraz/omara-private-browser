use crate::burn::render_burn_overlay;
use crate::downloads::{
    format_bytes, looks_like_download_url, open_downloads_folder_native, open_file_native,
    refresh_download_existence, spawn_background_download,
};
use crate::search::{fetch_suggestions, resolve_omnibox_input, run_omara_search, OmniboxResolution};
use crate::shield::NativeShieldEngine;
use crate::state::{
    clear_webview_profile_dir, load_state, save_state, AiProvider, Bookmark, BrowserTab,
    ColorThemeId, DownloadItem, DownloadStatus, HistoryEntry, PersistedState, QuickShortcut,
    SearchEngine, SearchResultItem, TabKind, ThemeMode,
};
use crate::theme::OmaraPalette;
use crate::vpn::{
    fetch_live_ip, test_proxy_reachable, IpCheckResult, ProxyProtocol, VpnConfig,
};
use crate::webview_host::{create_tab_webview, create_web_context, SwipeDirection, WebViewEvent};
use chrono::Utc;
use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::component::TitleBar;
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    actions, div, img, px, rgb, rgba, svg, App, AppContext as _, Context, Entity, FocusHandle,
    Focusable, FontWeight, Hsla, Image, ImageFormat, InteractiveElement, IntoElement, KeyBinding,
    ParentElement as _, Render, SharedString, StatefulInteractiveElement as _, Styled as _,
    Subscription, Window,
};
use gpui_webview::WebView;
use std::collections::HashMap;
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

const PANGOLIN_LOGO_PNG: &[u8] = include_bytes!("../../build/icon.png");

actions!(
    omara,
    [
        NewTab,
        CloseTab,
        FocusOmnibox,
        ReloadPage,
        OpenDownloads,
        OpenHistory,
        OpenSettings,
        ZoomIn,
        ZoomOut,
        ZoomReset,
        DismissOverlay,
    ]
);

pub fn bind_keys(cx: &mut App) {
    #[cfg(target_os = "macos")]
    let bindings = [
        KeyBinding::new("cmd-t", NewTab, None),
        KeyBinding::new("cmd-w", CloseTab, None),
        KeyBinding::new("cmd-l", FocusOmnibox, None),
        KeyBinding::new("cmd-r", ReloadPage, None),
        KeyBinding::new("f5", ReloadPage, None),
        KeyBinding::new("cmd-j", OpenDownloads, None),
        KeyBinding::new("cmd-h", OpenHistory, None),
        KeyBinding::new("cmd-,", OpenSettings, None),
        KeyBinding::new("cmd-=", ZoomIn, None),
        KeyBinding::new("cmd--", ZoomOut, None),
        KeyBinding::new("cmd-0", ZoomReset, None),
        KeyBinding::new("escape", DismissOverlay, None),
    ];

    #[cfg(not(target_os = "macos"))]
    let bindings = [
        KeyBinding::new("ctrl-t", NewTab, None),
        KeyBinding::new("ctrl-w", CloseTab, None),
        KeyBinding::new("ctrl-l", FocusOmnibox, None),
        KeyBinding::new("ctrl-r", ReloadPage, None),
        KeyBinding::new("f5", ReloadPage, None),
        KeyBinding::new("ctrl-j", OpenDownloads, None),
        KeyBinding::new("ctrl-h", OpenHistory, None),
        KeyBinding::new("ctrl-,", OpenSettings, None),
        KeyBinding::new("ctrl-=", ZoomIn, None),
        KeyBinding::new("ctrl--", ZoomOut, None),
        KeyBinding::new("ctrl-0", ZoomReset, None),
        KeyBinding::new("escape", DismissOverlay, None),
    ];

    cx.bind_keys(bindings);
}

#[cfg(test)]
mod keybinding_tests {
    use super::*;

    #[test]
    fn all_keybindings_parse_without_panicking() {
        let keys = [
            "ctrl-t", "ctrl-w", "ctrl-l", "ctrl-r", "f5", "ctrl-j", "ctrl-h", "ctrl-,", "ctrl-=",
            "ctrl--", "ctrl-0", "cmd-t", "cmd-w", "cmd-l", "cmd-r", "cmd-j", "cmd-h", "cmd-,",
            "cmd-=", "cmd--", "cmd-0", "escape",
        ];
        for k in keys {
            let _ = KeyBinding::new(k, NewTab, None);
        }
    }
}

fn lucide(path: &'static str, size_px: f32, color: Hsla) -> impl IntoElement {
    svg()
        .path(path)
        .size(px(size_px))
        .flex_shrink_0()
        .text_color(color)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ActivePopover {
    Shields,
    Vpn,
    Downloads,
    BurnConfirm,
    Menu,
    TabSearch,
}

#[derive(Debug, Clone)]
enum BackgroundMsg {
    Suggestions {
        generation: u64,
        items: Vec<String>,
    },
    SearchResults {
        tab_id: u64,
        query: String,
        result: Result<Vec<SearchResultItem>, String>,
    },
    VpnConnectChecked {
        config: VpnConfig,
        result: Result<(), String>,
    },
    LiveIpChecked {
        result: Result<IpCheckResult, String>,
    },
}

pub struct OmaraBrowserView {
    focus_handle: FocusHandle,
    pangolin_logo: Arc<Image>,
    persisted: PersistedState,
    shield_engine: NativeShieldEngine,
    tabs: Vec<BrowserTab>,
    active_tab_id: u64,
    next_id: u64,

    // Native OS WebViews keyed by tab_id (destroyed on close, Burn, or Tab Sleep)
    webviews: HashMap<u64, Entity<WebView>>,
    // Persistent per-proxy-profile WebContext pool (outlives all child WebViews per wry docs)
    web_contexts: HashMap<String, wry::WebContext>,
    // Right-hand side panels
    ai_panel_open: bool,
    customize_panel_open: bool,
    ai_webview: Option<Entity<WebView>>,

    // Input entities
    omnibox_input: Entity<InputState>,
    newtab_search_input: Entity<InputState>,
    custom_domain_input: Entity<InputState>,
    download_url_input: Entity<InputState>,
    shortcut_name_input: Entity<InputState>,
    shortcut_url_input: Entity<InputState>,
    vpn_host_input: Entity<InputState>,
    vpn_port_input: Entity<InputState>,
    adding_shortcut: bool,
    _subscriptions: Vec<Subscription>,

    // Live VPN / IP verification state
    vpn_checking: bool,
    vpn_status_error: Option<String>,
    live_ip: Option<IpCheckResult>,
    live_ip_loading: bool,
    pending_webview_rebuild: bool,

    // Live suggestions
    suggestions: Vec<String>,
    suggestions_open: bool,
    suggestion_gen: u64,

    // UI overlays & transient feedback
    active_popover: Option<ActivePopover>,
    hover_url: String,
    toast_message: Option<(String, Instant)>,
    burn_started_at: Option<Instant>,
    webview_error: Option<String>,

    // Async event bridges
    wv_tx: Sender<WebViewEvent>,
    wv_rx: Receiver<WebViewEvent>,
    bg_tx: Sender<BackgroundMsg>,
    bg_rx: Receiver<BackgroundMsg>,
    shared_downloads: Arc<Mutex<Vec<DownloadItem>>>,
    last_sleep_check: Instant,
}

impl Focusable for OmaraBrowserView {
    fn focus_handle(&self, _cx: &App) -> FocusHandle {
        self.focus_handle.clone()
    }
}

impl OmaraBrowserView {
    pub fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let mut persisted = load_state();
        refresh_download_existence(&mut persisted.downloads);
        let shield_engine = NativeShieldEngine::new(&persisted.shields);
        let pangolin_logo = Arc::new(Image::from_bytes(
            ImageFormat::Png,
            PANGOLIN_LOGO_PNG.to_vec(),
        ));

        let initial_vpn_host = persisted.vpn.host.clone();
        let initial_vpn_port = persisted.vpn.port.clone();

        let omnibox_input = cx.new(|cx| {
            InputState::new(window, cx).placeholder("Search privately or enter address")
        });
        let newtab_search_input = cx.new(|cx| {
            InputState::new(window, cx).placeholder("Search privately or enter address")
        });
        let custom_domain_input = cx.new(|cx| {
            InputState::new(window, cx).placeholder("e.g., ads.example.com")
        });
        let download_url_input = cx.new(|cx| {
            InputState::new(window, cx).placeholder("Paste direct file URL to download privately...")
        });
        let shortcut_name_input = cx.new(|cx| {
            InputState::new(window, cx).placeholder("Name (e.g., Netflix)")
        });
        let shortcut_url_input = cx.new(|cx| {
            InputState::new(window, cx).placeholder("URL (e.g., netflix.com)")
        });
        let vpn_host_input = cx.new(|cx| {
            InputState::new(window, cx)
                .placeholder("127.0.0.1")
                .default_value(initial_vpn_host)
        });
        let vpn_port_input = cx.new(|cx| {
            InputState::new(window, cx)
                .placeholder("40000")
                .default_value(initial_vpn_port)
        });

        let mut subscriptions = Vec::new();

        subscriptions.push(cx.subscribe_in(
            &omnibox_input,
            window,
            |this, input, event: &InputEvent, window, cx| match event {
                InputEvent::Change => {
                    let val = input.read(cx).value().to_string();
                    this.request_suggestions(val);
                    cx.notify();
                }
                InputEvent::PressEnter { .. } => {
                    let val = input.read(cx).value().to_string();
                    this.dismiss_suggestions();
                    this.active_popover = None;
                    this.navigate_active_tab(&val, window, cx);
                }
                InputEvent::Focus => {
                    let val = input.read(cx).value().to_string();
                    let is_webpage = this
                        .active_tab()
                        .map(|t| t.kind == TabKind::WebPage)
                        .unwrap_or(false);
                    if !is_webpage
                        && val.trim().len() >= 2
                        && !val.starts_with("omara://")
                        && !val.starts_with("http://")
                        && !val.starts_with("https://")
                    {
                        this.suggestions_open = !this.suggestions.is_empty();
                    }
                    cx.notify();
                }
                InputEvent::Blur => {
                    cx.notify();
                }
            },
        ));

        subscriptions.push(cx.subscribe_in(
            &newtab_search_input,
            window,
            |this, input, event: &InputEvent, window, cx| match event {
                InputEvent::Change => {
                    let val = input.read(cx).value().to_string();
                    this.request_suggestions(val);
                    cx.notify();
                }
                InputEvent::PressEnter { .. } => {
                    let val = input.read(cx).value().to_string();
                    this.dismiss_suggestions();
                    this.navigate_active_tab(&val, window, cx);
                }
                _ => {}
            },
        ));

        subscriptions.push(cx.subscribe_in(
            &custom_domain_input,
            window,
            |this, input, event: &InputEvent, window, cx| {
                if let InputEvent::PressEnter { .. } = event {
                    let val = input.read(cx).value().to_string();
                    this.add_custom_blocked_domain(&val, window, cx);
                }
            },
        ));

        subscriptions.push(cx.subscribe_in(
            &download_url_input,
            window,
            |this, input, event: &InputEvent, window, cx| {
                if let InputEvent::PressEnter { .. } = event {
                    let val = input.read(cx).value().to_string();
                    this.start_manual_download(&val, window, cx);
                }
            },
        ));

        let (wv_tx, wv_rx) = mpsc::channel();
        let (bg_tx, bg_rx) = mpsc::channel();
        let shared_downloads = Arc::new(Mutex::new(persisted.downloads.clone()));
        let initial_tab = BrowserTab::new_tab(1);

        cx.spawn(async move |weak, cx| loop {
            let sleep_ms = weak
                .read_with(cx, |this, _| {
                    if this.burn_started_at.is_some() {
                        16
                    } else {
                        120
                    }
                })
                .unwrap_or(150);

            cx.background_executor()
                .timer(Duration::from_millis(sleep_ms))
                .await;

            let keep_going = weak
                .update(cx, |this, cx| {
                    this.poll_async_events(cx);
                })
                .is_ok();
            if !keep_going {
                break;
            }
        })
        .detach();

        Self {
            focus_handle: cx.focus_handle(),
            pangolin_logo,
            persisted,
            shield_engine,
            tabs: vec![initial_tab],
            active_tab_id: 1,
            next_id: 100,
            webviews: HashMap::new(),
            web_contexts: HashMap::new(),
            ai_panel_open: false,
            customize_panel_open: false,
            ai_webview: None,
            omnibox_input,
            newtab_search_input,
            custom_domain_input,
            download_url_input,
            shortcut_name_input,
            shortcut_url_input,
            vpn_host_input,
            vpn_port_input,
            adding_shortcut: false,
            _subscriptions: subscriptions,
            vpn_checking: false,
            vpn_status_error: None,
            live_ip: None,
            live_ip_loading: false,
            pending_webview_rebuild: false,
            suggestions: Vec::new(),
            suggestions_open: false,
            suggestion_gen: 0,
            active_popover: None,
            hover_url: String::new(),
            toast_message: None,
            burn_started_at: None,
            webview_error: None,
            wv_tx,
            wv_rx,
            bg_tx,
            bg_rx,
            shared_downloads,
            last_sleep_check: Instant::now(),
        }
    }

    fn alloc_id(&mut self) -> u64 {
        self.next_id += 1;
        self.next_id
    }

    fn active_tab(&self) -> Option<&BrowserTab> {
        self.tabs.iter().find(|t| t.id == self.active_tab_id)
    }

    fn active_tab_mut(&mut self) -> Option<&mut BrowserTab> {
        let id = self.active_tab_id;
        self.tabs.iter_mut().find(|t| t.id == id)
    }

    fn show_toast(&mut self, msg: impl Into<String>, cx: &mut Context<Self>) {
        self.toast_message = Some((msg.into(), Instant::now()));
        cx.notify();
    }

    fn persist(&self) {
        save_state(&self.persisted);
    }

    fn sync_omnibox_to_active(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let display = self
            .active_tab()
            .map(|t| {
                if t.kind == TabKind::NewTab {
                    String::new()
                } else {
                    t.url.clone()
                }
            })
            .unwrap_or_default();
        self.omnibox_input
            .update(cx, |input, cx| input.set_value(display, window, cx));
    }

    fn dismiss_suggestions(&mut self) {
        self.suggestion_gen += 1;
        self.suggestions_open = false;
        self.suggestions.clear();
    }

    fn request_suggestions(&mut self, query: String) {
        let trimmed = query.trim().to_string();
        if trimmed.len() < 2
            || trimmed.starts_with("http://")
            || trimmed.starts_with("https://")
            || trimmed.starts_with("omara://")
        {
            self.dismiss_suggestions();
            return;
        }
        self.suggestion_gen += 1;
        let gen = self.suggestion_gen;
        let tx = self.bg_tx.clone();
        let vpn = self.persisted.vpn.clone();
        std::thread::spawn(move || {
            let items = fetch_suggestions(&trimmed, &vpn);
            let _ = tx.send(BackgroundMsg::Suggestions {
                generation: gen,
                items,
            });
        });
    }

    fn sync_native_webview_visibility(&self, cx: &App) {
        let overlay_blocking = self.active_popover.is_some()
            || (self.suggestions_open && !self.suggestions.is_empty())
            || self.burn_started_at.is_some();

        let active_is_web = self
            .active_tab()
            .map(|t| t.kind == TabKind::WebPage && !t.sleeping)
            .unwrap_or(false);

        for (tab_id, wv) in &self.webviews {
            let should_show = !overlay_blocking && active_is_web && *tab_id == self.active_tab_id;
            let wv_ref = wv.read(cx);
            if wv_ref.visible() != should_show {
                let _ = wv_ref.set_visible(should_show);
            }
        }

        if let Some(ai_wv) = &self.ai_webview {
            let show_ai = self.ai_panel_open && !self.customize_panel_open && !overlay_blocking;
            let ai_ref = ai_wv.read(cx);
            if ai_ref.visible() != show_ai {
                let _ = ai_ref.set_visible(show_ai);
            }
        }
    }

    fn spawn_webview_with_context(
        &mut self,
        tab_id: u64,
        url: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) -> Result<Entity<WebView>, String> {
        let profile_key = self.persisted.vpn.profile_key();
        let vpn = self.persisted.vpn.clone();
        let shields = self.persisted.shields.clone();
        let shield_engine = self.shield_engine.clone();
        let tx = self.wv_tx.clone();
        let web_context = self
            .web_contexts
            .entry(profile_key)
            .or_insert_with(|| create_web_context(&vpn));
        create_tab_webview(
            tab_id,
            url,
            shield_engine,
            &shields,
            &vpn,
            web_context,
            tx,
            window,
            cx,
        )
    }

    fn ensure_tab_webview(
        &mut self,
        tab_id: u64,
        url: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if let Some(existing) = self.webviews.get(&tab_id) {
            let _ = existing.read(cx).raw().load_url(url);
            return;
        }

        match self.spawn_webview_with_context(tab_id, url, window, cx) {
            Ok(wv) => {
                self.webview_error = None;
                self.webviews.insert(tab_id, wv);
            }
            Err(err) => {
                self.webview_error = Some(err);
            }
        }
    }

    fn open_new_tab(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let id = self.alloc_id();
        self.tabs.push(BrowserTab::new_tab(id));
        self.active_tab_id = id;
        self.active_popover = None;
        self.dismiss_suggestions();
        self.adding_shortcut = false;
        self.sync_omnibox_to_active(window, cx);
        self.sync_native_webview_visibility(cx);
        self.newtab_search_input
            .update(cx, |inp, cx| inp.set_value("", window, cx));
        cx.notify();
    }

    fn open_internal_tab(
        &mut self,
        kind: TabKind,
        title: &str,
        url: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if let Some(existing) = self.tabs.iter().find(|t| t.kind == kind) {
            let id = existing.id;
            self.select_tab(id, window, cx);
            return;
        }
        let id = self.alloc_id();
        self.tabs.push(BrowserTab::internal(id, kind, title, url));
        self.active_tab_id = id;
        self.active_popover = None;
        self.dismiss_suggestions();
        self.sync_omnibox_to_active(window, cx);
        self.sync_native_webview_visibility(cx);
        cx.notify();
    }

    fn select_tab(&mut self, tab_id: u64, window: &mut Window, cx: &mut Context<Self>) {
        if !self.tabs.iter().any(|t| t.id == tab_id) {
            return;
        }
        self.active_tab_id = tab_id;
        self.active_popover = None;
        self.dismiss_suggestions();

        let wake_url = if let Some(tab) = self.active_tab_mut() {
            tab.last_active_ts = Utc::now().timestamp();
            if tab.kind == TabKind::WebPage && tab.sleeping {
                tab.sleeping = false;
                tab.is_loading = true;
                Some(tab.url.clone())
            } else {
                None
            }
        } else {
            None
        };

        if let Some(url) = wake_url {
            self.ensure_tab_webview(tab_id, &url, window, cx);
        }

        self.sync_omnibox_to_active(window, cx);
        self.sync_native_webview_visibility(cx);
        cx.notify();
    }

    fn close_tab(&mut self, tab_id: u64, window: &mut Window, cx: &mut Context<Self>) {
        if let Some(wv) = self.webviews.remove(&tab_id) {
            let _ = wv.read(cx).set_visible(false);
        }
        let idx = self.tabs.iter().position(|t| t.id == tab_id);
        self.tabs.retain(|t| t.id != tab_id);

        if self.tabs.is_empty() {
            let new_id = self.alloc_id();
            self.tabs.push(BrowserTab::new_tab(new_id));
            self.active_tab_id = new_id;
        } else if self.active_tab_id == tab_id {
            let next_idx = idx.unwrap_or(0).min(self.tabs.len() - 1);
            self.active_tab_id = self.tabs[next_idx].id;
            if let Some(tab) = self.active_tab_mut() {
                tab.last_active_ts = Utc::now().timestamp();
            }
        }

        self.dismiss_suggestions();
        self.sync_omnibox_to_active(window, cx);
        self.sync_native_webview_visibility(cx);
        cx.notify();
    }

    fn navigate_active_tab(&mut self, raw: &str, window: &mut Window, cx: &mut Context<Self>) {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return;
        }
        self.active_popover = None;
        self.dismiss_suggestions();

        if looks_like_download_url(trimmed) {
            self.start_manual_download(trimmed, window, cx);
            return;
        }

        let engine = self.persisted.search_engine;
        match resolve_omnibox_input(trimmed, engine) {
            OmniboxResolution::Internal(route) => {
                let lower = route.to_ascii_lowercase();
                if lower.starts_with("omara://search?q=") {
                    let q_enc = &route["omara://search?q=".len()..];
                    let q = url::form_urlencoded::parse(format!("q={q_enc}").as_bytes())
                        .next()
                        .map(|(_, v)| v.into_owned())
                        .unwrap_or_else(|| q_enc.to_string());
                    self.start_omara_search(q, window, cx);
                    return;
                }
                let (kind, title) = match lower.as_str() {
                    "omara://shields" => (TabKind::Shields, "Privacy Protection"),
                    "omara://history" => (TabKind::History, "History"),
                    "omara://bookmarks" => (TabKind::Bookmarks, "Bookmarks"),
                    "omara://downloads" => (TabKind::Downloads, "Downloads"),
                    "omara://settings" => (TabKind::Settings, "Settings"),
                    _ => (TabKind::NewTab, "Home"),
                };
                let tab_id = self.active_tab_id;
                if let Some(wv) = self.webviews.remove(&tab_id) {
                    let _ = wv.read(cx).set_visible(false);
                }
                if let Some(tab) = self.active_tab_mut() {
                    tab.kind = kind;
                    tab.title = title.into();
                    tab.url = route;
                    tab.is_loading = false;
                    tab.sleeping = false;
                }
                self.sync_omnibox_to_active(window, cx);
                self.sync_native_webview_visibility(cx);
                cx.notify();
            }
            OmniboxResolution::OmaraSearch(query) => {
                self.start_omara_search(query, window, cx);
            }
            OmniboxResolution::WebUrl(mut url) => {
                // Apply upfront UTM/HTTPS cleaning cleanly before loading in WebView2
                // so native redirect chains inside the page are never canceled mid-flight.
                if let omara_shield_core::Action::Redirect {
                    redirect_url,
                    category,
                    ..
                } = self.shield_engine.evaluate_navigation(&url, &url)
                {
                    if category == Some("utm-param") {
                        self.persisted.stats.utm_stripped += 1;
                    } else if url.starts_with("http://") && redirect_url.starts_with("https://") {
                        self.persisted.stats.https_upgrades += 1;
                    }
                    url = redirect_url;
                }
                let tab_id = self.active_tab_id;
                let host = url::Url::parse(&url)
                    .ok()
                    .and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string()))
                    .unwrap_or_else(|| url.clone());
                if let Some(tab) = self.active_tab_mut() {
                    tab.kind = TabKind::WebPage;
                    tab.url = url.clone();
                    tab.title = host.clone();
                    tab.is_loading = true;
                    tab.sleeping = false;
                    tab.last_active_ts = Utc::now().timestamp();
                }
                self.ensure_tab_webview(tab_id, &url, window, cx);
                self.record_history(&host, &url);
                self.persisted.stats.pages_cleaned += 1;
                self.persist();
                self.sync_omnibox_to_active(window, cx);
                self.sync_native_webview_visibility(cx);
                cx.notify();
            }
        }
    }

    fn start_omara_search(&mut self, query: String, window: &mut Window, cx: &mut Context<Self>) {
        let tab_id = self.active_tab_id;
        if let Some(wv) = self.webviews.remove(&tab_id) {
            let _ = wv.read(cx).set_visible(false);
        }
        let encoded = url::form_urlencoded::byte_serialize(query.as_bytes()).collect::<String>();
        let route = format!("omara://search?q={encoded}");
        if let Some(tab) = self.active_tab_mut() {
            tab.kind = TabKind::SearchResults;
            tab.title = format!("{query} — Omara");
            tab.url = route;
            tab.search_query = query.clone();
            tab.search_results.clear();
            tab.search_loading = true;
            tab.search_error = None;
            tab.is_loading = true;
        }
        self.sync_omnibox_to_active(window, cx);
        self.sync_native_webview_visibility(cx);

        let tx = self.bg_tx.clone();
        let vpn = self.persisted.vpn.clone();
        std::thread::spawn(move || {
            let result = run_omara_search(&query, &vpn);
            let _ = tx.send(BackgroundMsg::SearchResults {
                tab_id,
                query,
                result,
            });
        });
        cx.notify();
    }

    fn record_history(&mut self, title: &str, url: &str) {
        if !url.starts_with("http://") && !url.starts_with("https://") {
            return;
        }
        let now = Utc::now().timestamp();
        if let Some(first) = self.persisted.history.first_mut() {
            if first.url == url {
                first.title = title.to_string();
                first.visited_at = now;
                self.persist();
                return;
            }
        }
        let id = self.alloc_id();
        self.persisted.history.insert(
            0,
            HistoryEntry {
                id,
                title: title.to_string(),
                url: url.to_string(),
                visited_at: now,
            },
        );
        self.persisted.history.truncate(250);
        self.persist();
    }

    fn toggle_bookmark_active(&mut self, cx: &mut Context<Self>) {
        let Some(tab) = self.active_tab() else {
            return;
        };
        if tab.kind != TabKind::WebPage {
            return;
        }
        let url = tab.url.clone();
        let title = tab.title.clone();
        if self.persisted.bookmarks.iter().any(|b| b.url == url) {
            self.persisted.bookmarks.retain(|b| b.url != url);
            self.persist();
            self.show_toast("Removed from Bookmarks", cx);
        } else {
            let id = self.alloc_id();
            self.persisted.bookmarks.insert(
                0,
                Bookmark {
                    id,
                    title,
                    url,
                    created_at: Utc::now().timestamp(),
                },
            );
            self.persist();
            self.show_toast("Saved to Bookmarks", cx);
        }
    }

    fn save_new_shortcut(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let name = self.shortcut_name_input.read(cx).value().trim().to_string();
        let mut raw_url = self.shortcut_url_input.read(cx).value().trim().to_string();
        if raw_url.is_empty() {
            return;
        }
        if !raw_url.starts_with("http://") && !raw_url.starts_with("https://") {
            raw_url = format!("https://{raw_url}");
        }
        let label = if name.is_empty() {
            url::Url::parse(&raw_url)
                .ok()
                .and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string()))
                .unwrap_or_else(|| "Site".into())
        } else {
            name
        };
        let badge = label
            .chars()
            .next()
            .unwrap_or('O')
            .to_uppercase()
            .to_string();
        self.persisted.shortcuts.push(QuickShortcut {
            label: label.clone(),
            url: raw_url,
            badge,
        });
        self.persist();
        self.adding_shortcut = false;
        self.shortcut_name_input
            .update(cx, |i, cx| i.set_value("", window, cx));
        self.shortcut_url_input
            .update(cx, |i, cx| i.set_value("", window, cx));
        self.show_toast(format!("Added {label} shortcut"), cx);
    }

    fn go_back(&mut self, cx: &mut Context<Self>) {
        if let Some(wv) = self.webviews.get(&self.active_tab_id) {
            let _ = wv.read(cx).evaluate_script("window.history.back();");
        }
    }

    fn go_forward(&mut self, cx: &mut Context<Self>) {
        if let Some(wv) = self.webviews.get(&self.active_tab_id) {
            let _ = wv.read(cx).evaluate_script("window.history.forward();");
        }
    }

    fn reload_active(&mut self, cx: &mut Context<Self>) {
        if let Some(wv) = self.webviews.get(&self.active_tab_id) {
            let _ = wv.read(cx).reload();
            if let Some(tab) = self.active_tab_mut() {
                tab.is_loading = true;
            }
            cx.notify();
        }
    }

    fn adjust_zoom(&mut self, delta: i32, reset: bool, cx: &mut Context<Self>) {
        let new_pct = if let Some(tab) = self.active_tab_mut() {
            if reset {
                tab.zoom_percent = 100;
            } else {
                let next = (tab.zoom_percent as i32 + delta).clamp(50, 250) as u32;
                tab.zoom_percent = next;
            }
            tab.zoom_percent
        } else {
            return;
        };
        if let Some(wv) = self.webviews.get(&self.active_tab_id) {
            let _ = wv.read(cx).set_zoom(new_pct as f64 / 100.0);
        }
        cx.notify();
    }

    fn sleep_idle_tabs(&mut self, force_all_background: bool, cx: &mut Context<Self>) {
        let sleep_secs = (self.persisted.sleep_minutes as i64) * 60;
        if !force_all_background && sleep_secs == 0 {
            return;
        }
        let now = Utc::now().timestamp();
        let active_id = self.active_tab_id;
        let mut slept = 0usize;

        for tab in &mut self.tabs {
            if tab.id == active_id || tab.kind != TabKind::WebPage || tab.sleeping {
                continue;
            }
            if force_all_background || (now - tab.last_active_ts >= sleep_secs) {
                tab.sleeping = true;
                if let Some(wv) = self.webviews.remove(&tab.id) {
                    let _ = wv.read(cx).set_visible(false);
                }
                slept += 1;
            }
        }
        if slept > 0 {
            self.show_toast(
                format!(
                    "Memory Saver put {} idle {} to sleep",
                    slept,
                    if slept == 1 { "tab" } else { "tabs" }
                ),
                cx,
            );
        } else if force_all_background {
            self.show_toast("RAM is already light — no idle web tabs running", cx);
        }
    }

    fn toggle_ai_panel(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.ai_panel_open = !self.ai_panel_open;
        if self.ai_panel_open {
            self.customize_panel_open = false;
        }
        self.active_popover = None;
        if self.ai_panel_open && self.ai_webview.is_none() {
            let url = self.persisted.ai_provider.url();
            if let Ok(wv) = self.spawn_webview_with_context(u64::MAX, url, window, cx) {
                self.ai_webview = Some(wv);
            }
        }
        self.sync_native_webview_visibility(cx);
        cx.notify();
    }

    fn toggle_customize_panel(&mut self, cx: &mut Context<Self>) {
        self.customize_panel_open = !self.customize_panel_open;
        if self.customize_panel_open {
            self.ai_panel_open = false;
        }
        self.active_popover = None;
        self.sync_native_webview_visibility(cx);
        cx.notify();
    }

    fn select_ai_provider(
        &mut self,
        provider: AiProvider,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.persisted.ai_provider = provider;
        self.persist();
        if let Some(wv) = &self.ai_webview {
            let _ = wv.read(cx).raw().load_url(provider.url());
        } else if self.ai_panel_open {
            if let Ok(wv) =
                self.spawn_webview_with_context(u64::MAX, provider.url(), window, cx)
            {
                self.ai_webview = Some(wv);
            }
        }
        self.sync_native_webview_visibility(cx);
        cx.notify();
    }

    fn start_burn_session(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.active_popover = None;
        self.dismiss_suggestions();
        self.customize_panel_open = false;
        self.burn_started_at = Some(Instant::now());

        for (_, wv) in self.webviews.drain() {
            let _ = wv.read(cx).set_visible(false);
        }
        if let Some(ai_wv) = self.ai_webview.take() {
            let _ = ai_wv.read(cx).set_visible(false);
        }
        self.ai_panel_open = false;

        self.persisted.history.clear();
        self.persisted.downloads.clear();
        if let Ok(mut list) = self.shared_downloads.lock() {
            list.clear();
        }
        clear_webview_profile_dir();
        self.persist();

        let fresh_id = self.alloc_id();
        self.tabs = vec![BrowserTab::new_tab(fresh_id)];
        self.active_tab_id = fresh_id;
        self.hover_url.clear();
        self.sync_omnibox_to_active(window, cx);
        self.newtab_search_input
            .update(cx, |inp, cx| inp.set_value("", window, cx));
        cx.notify();
    }

    fn add_custom_blocked_domain(
        &mut self,
        raw: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let cleaned = raw
            .trim()
            .to_ascii_lowercase()
            .trim_start_matches("https://")
            .trim_start_matches("http://")
            .split('/')
            .next()
            .unwrap_or("")
            .to_string();
        if cleaned.is_empty() || self.persisted.shields.custom_blocked_domains.contains(&cleaned) {
            return;
        }
        self.persisted
            .shields
            .custom_blocked_domains
            .insert(0, cleaned.clone());
        self.shield_engine
            .update_preferences(&self.persisted.shields);
        self.persist();
        self.custom_domain_input
            .update(cx, |inp, cx| inp.set_value("", window, cx));
        self.show_toast(format!("Blocked {cleaned} in Rust Shield Core"), cx);
    }

    fn start_manual_download(
        &mut self,
        raw_url: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        let trimmed = raw_url.trim();
        if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
            self.show_toast("Enter a valid https:// file link to download", cx);
            return;
        }
        let id = self.alloc_id();
        let item = spawn_background_download(
            id,
            trimmed.to_string(),
            self.persisted.vpn.clone(),
            self.shared_downloads.clone(),
        );
        self.persisted.downloads.insert(0, item.clone());
        self.persist();
        self.download_url_input
            .update(cx, |inp, cx| inp.set_value("", window, cx));
        self.active_popover = Some(ActivePopover::Downloads);
        self.sync_native_webview_visibility(cx);
        self.show_toast(format!("Downloading {}...", item.filename), cx);
    }

    fn refresh_live_ip(&mut self, cx: &mut Context<Self>) {
        self.live_ip_loading = true;
        let vpn = self.persisted.vpn.clone();
        let tx = self.bg_tx.clone();
        std::thread::spawn(move || {
            let result = fetch_live_ip(&vpn);
            let _ = tx.send(BackgroundMsg::LiveIpChecked { result });
        });
        cx.notify();
    }

    fn connect_vpn_with_test(&mut self, mut next: VpnConfig, cx: &mut Context<Self>) {
        next.enabled = true;
        next.host = next.normalized_host();
        next.port = next.normalized_port();
        self.vpn_checking = true;
        self.vpn_status_error = None;
        let tx = self.bg_tx.clone();
        let host = next.host.clone();
        let port = next.port.clone();
        std::thread::spawn(move || {
            let result = test_proxy_reachable(&host, &port);
            let _ = tx.send(BackgroundMsg::VpnConnectChecked {
                config: next,
                result,
            });
        });
        cx.notify();
    }

    fn disconnect_vpn(&mut self, cx: &mut Context<Self>) {
        self.persisted.vpn.enabled = false;
        self.persisted.vpn.preset_name = "Direct / System VPN".into();
        self.vpn_status_error = None;
        self.vpn_checking = false;
        self.persist();
        self.pending_webview_rebuild = true;
        self.refresh_live_ip(cx);
        self.show_toast("Switched to Direct / System VPN", cx);
    }

    fn apply_vpn_preset(
        &mut self,
        name: &str,
        protocol: ProxyProtocol,
        host: &str,
        port: &str,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        self.vpn_host_input
            .update(cx, |i, cx| i.set_value(host.to_string(), window, cx));
        self.vpn_port_input
            .update(cx, |i, cx| i.set_value(port.to_string(), window, cx));
        let next = VpnConfig {
            enabled: true,
            protocol,
            host: host.into(),
            port: port.into(),
            block_webrtc_leaks: self.persisted.vpn.block_webrtc_leaks,
            preset_name: name.into(),
        };
        self.connect_vpn_with_test(next, cx);
    }

    fn rebuild_open_webviews_if_needed(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if !self.pending_webview_rebuild {
            return;
        }
        self.pending_webview_rebuild = false;

        // Drop old OS WebViews so new ones spawn with the updated wry::ProxyConfig & WebRTC guard
        for (_, wv) in self.webviews.drain() {
            let _ = wv.read(cx).set_visible(false);
        }
        if let Some(ai_wv) = self.ai_webview.take() {
            let _ = ai_wv.read(cx).set_visible(false);
        }

        // Put background web tabs to sleep; immediately recreate active web tab if any
        let active_id = self.active_tab_id;
        let mut active_web_url: Option<String> = None;
        for tab in &mut self.tabs {
            if tab.kind == TabKind::WebPage {
                if tab.id == active_id && !tab.sleeping {
                    active_web_url = Some(tab.url.clone());
                } else {
                    tab.sleeping = true;
                }
            }
        }

        if let Some(url) = active_web_url {
            self.ensure_tab_webview(active_id, &url, window, cx);
        }
        if self.ai_panel_open {
            let ai_url = self.persisted.ai_provider.url();
            if let Ok(wv) = self.spawn_webview_with_context(u64::MAX, ai_url, window, cx) {
                self.ai_webview = Some(wv);
            }
        }
        self.sync_native_webview_visibility(cx);
    }

    fn poll_async_events(&mut self, cx: &mut Context<Self>) {
        let mut changed = false;

        if let Some(started) = self.burn_started_at {
            if started.elapsed().as_secs_f32() >= 1.18 {
                self.burn_started_at = None;
                self.show_toast("Session burned — all tabs & caches cleared", cx);
            }
            changed = true;
        }

        if let Some((_, ts)) = &self.toast_message {
            if ts.elapsed() > Duration::from_secs(3) {
                self.toast_message = None;
                changed = true;
            }
        }

        while let Ok(ev) = self.wv_rx.try_recv() {
            changed = true;
            match ev {
                WebViewEvent::MetaUpdated { tab_id, title, url } => {
                    if tab_id == u64::MAX {
                        continue;
                    }
                    if let Some(tab) = self.tabs.iter_mut().find(|t| t.id == tab_id) {
                        if !title.trim().is_empty() {
                            tab.title = title.clone();
                        }
                        if url.starts_with("http://") || url.starts_with("https://") {
                            tab.url = url.clone();
                        }
                        tab.is_loading = false;
                    }
                    if url.starts_with("http://") || url.starts_with("https://") {
                        self.record_history(&title, &url);
                    }
                }
                WebViewEvent::HoverUrl { tab_id, url } => {
                    if tab_id == self.active_tab_id {
                        self.hover_url = url;
                    }
                }
                WebViewEvent::SwipeGesture { tab_id, direction } => {
                    if tab_id == self.active_tab_id {
                        match direction {
                            SwipeDirection::Back => self.go_back(cx),
                            SwipeDirection::Forward => self.go_forward(cx),
                        }
                    }
                }
                WebViewEvent::OpenInNewTab { url } => {
                    let id = self.alloc_id();
                    let mut tab = BrowserTab::web(id, url);
                    tab.sleeping = true;
                    self.tabs.push(tab);
                    self.show_toast("Opened link in new tab", cx);
                }
                WebViewEvent::ShieldBlocked { category } => {
                    if category == "ad" {
                        self.persisted.stats.ads_blocked += 1;
                    } else {
                        self.persisted.stats.trackers_blocked += 1;
                    }
                    self.persist();
                }
                WebViewEvent::DownloadStarted {
                    url,
                    filename,
                    path,
                } => {
                    let id = self.alloc_id();
                    let item = DownloadItem {
                        id,
                        filename: filename.clone(),
                        url,
                        path,
                        bytes_received: 0,
                        total_bytes: None,
                        status: DownloadStatus::InProgress,
                        started_at: Utc::now().timestamp(),
                        error: None,
                    };
                    if let Ok(mut list) = self.shared_downloads.lock() {
                        list.insert(0, item.clone());
                    }
                    self.persisted.downloads.insert(0, item);
                    self.persist();
                    self.active_popover = Some(ActivePopover::Downloads);
                    self.sync_native_webview_visibility(cx);
                    self.toast_message = Some((format!("Downloading {filename}..."), Instant::now()));
                }
                WebViewEvent::DownloadFinished { url, path, success } => {
                    if let Ok(mut list) = self.shared_downloads.lock() {
                        if let Some(item) = list.iter_mut().find(|d| d.url == url) {
                            if let Some(p) = &path {
                                item.path = p.clone();
                                if let Ok(meta) = std::fs::metadata(p) {
                                    item.bytes_received = meta.len();
                                    item.total_bytes = Some(meta.len());
                                }
                            }
                            item.status = if success {
                                DownloadStatus::Completed
                            } else {
                                DownloadStatus::Failed
                            };
                        }
                    }
                }
            }
        }

        if let Ok(mut list) = self.shared_downloads.lock() {
            refresh_download_existence(&mut list);
            if list.len() != self.persisted.downloads.len()
                || list
                    .iter()
                    .zip(self.persisted.downloads.iter())
                    .any(|(a, b)| a.bytes_received != b.bytes_received || a.status != b.status)
            {
                self.persisted.downloads = list.clone();
                self.persist();
                changed = true;
            }
        }

        while let Ok(msg) = self.bg_rx.try_recv() {
            changed = true;
            match msg {
                BackgroundMsg::Suggestions { generation, items } => {
                    if generation == self.suggestion_gen {
                        self.suggestions_open = !items.is_empty();
                        self.suggestions = items;
                        self.sync_native_webview_visibility(cx);
                    }
                }
                BackgroundMsg::SearchResults {
                    tab_id,
                    query,
                    result,
                } => {
                    if let Some(tab) = self.tabs.iter_mut().find(|t| t.id == tab_id) {
                        if tab.search_query == query {
                            tab.search_loading = false;
                            tab.is_loading = false;
                            match result {
                                Ok(items) => tab.search_results = items,
                                Err(e) => tab.search_error = Some(e),
                            }
                        }
                    }
                }
                BackgroundMsg::VpnConnectChecked { config, result } => {
                    self.vpn_checking = false;
                    match result {
                        Ok(()) => {
                            let label = config.preset_name.clone();
                            self.persisted.vpn = config;
                            self.vpn_status_error = None;
                            self.persist();
                            self.pending_webview_rebuild = true;
                            self.refresh_live_ip(cx);
                            self.show_toast(format!("Connected via {label} tunnel"), cx);
                        }
                        Err(err) => {
                            self.vpn_status_error = Some(err);
                        }
                    }
                }
                BackgroundMsg::LiveIpChecked { result } => {
                    self.live_ip_loading = false;
                    match result {
                        Ok(info) => {
                            self.live_ip = Some(info);
                        }
                        Err(err) => {
                            if self.persisted.vpn.enabled {
                                self.vpn_status_error = Some(err);
                            }
                        }
                    }
                }
            }
        }

        if self.last_sleep_check.elapsed() >= Duration::from_secs(15) {
            self.last_sleep_check = Instant::now();
            self.sleep_idle_tabs(false, cx);
        }

        if changed {
            cx.notify();
        }
    }

    fn sleeping_tab_count(&self) -> usize {
        self.tabs.iter().filter(|t| t.sleeping).count()
    }

    // -------------------------------------------------------------------------
    // Top Tab Strip — Merged directly into native TitleBar (no separate green OS bar!)
    // -------------------------------------------------------------------------
    fn render_tab_bar(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        let active_id = self.active_tab_id;
        let sleeping_count = self.sleeping_tab_count();

        TitleBar::new()
            .h(px(38.0))
            .bg(pal.frame)
            .text_color(pal.frame_text)
            .border_b_0()
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .h_full()
                    .pt(px(5.0))
                    .pr(px(8.0))
                    .flex()
                    .items_end()
                    .justify_between()
                    .gap(px(8.0))
                    // Left: Real Pangolin logo + Tab Search chevron + Connected Tabs + Plus
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .h_full()
                            .flex()
                            .items_end()
                            .gap(px(4.0))
                            .overflow_hidden()
                            // Real Omara Pangolin Logo
                            .child(
                                div()
                                    .id("omara-logo-top")
                                    .mb(px(4.0))
                                    .w(px(24.0))
                                    .h(px(24.0))
                                    .rounded(px(6.0))
                                    .overflow_hidden()
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, window, cx| {
                                        this.open_internal_tab(
                                            TabKind::NewTab,
                                            "Home",
                                            "omara://newtab",
                                            window,
                                            cx,
                                        );
                                    }))
                                    .child(
                                        img(self.pangolin_logo.clone())
                                            .size(px(24.0))
                                            .rounded(px(6.0)),
                                    ),
                            )
                            // Tab Search chevron (like omara-preview.png)
                            .child(
                                div()
                                    .id("tab-search-chevron")
                                    .mb(px(4.0))
                                    .w(px(24.0))
                                    .h(px(24.0))
                                    .rounded(px(6.0))
                                    .hover(|s| s.bg(pal.tab_hover))
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, _, cx| {
                                        this.active_popover =
                                            if this.active_popover == Some(ActivePopover::TabSearch)
                                            {
                                                None
                                            } else {
                                                Some(ActivePopover::TabSearch)
                                            };
                                        this.sync_native_webview_visibility(cx);
                                        cx.notify();
                                    }))
                                    .child(lucide("icons/chevron-down.svg", 14.0, pal.frame_muted)),
                            )
                            // Connected Chrome/Omara top-rounded tabs
                            .children(self.tabs.iter().map(|tab| {
                                let tab_id = tab.id;
                                let is_active = tab_id == active_id;
                                let mut label = tab.title.clone();
                                if label.chars().count() > 20 {
                                    label = format!(
                                        "{}…",
                                        label.chars().take(19).collect::<String>()
                                    );
                                }
                                if tab.sleeping {
                                    label = format!("💤 {label}");
                                }

                                div()
                                    .id(SharedString::from(format!("tab-{tab_id}")))
                                    .h(px(33.0))
                                    .min_w(px(136.0))
                                    .max_w(px(210.0))
                                    .px(px(11.0))
                                    .rounded_t(px(10.0))
                                    .bg(if is_active {
                                        pal.toolbar
                                    } else {
                                        rgba(0x00000000).into()
                                    })
                                    .hover(|s| {
                                        s.bg(if is_active {
                                            pal.toolbar
                                        } else {
                                            pal.tab_hover
                                        })
                                    })
                                    .flex()
                                    .items_center()
                                    .justify_between()
                                    .gap(px(8.0))
                                    .cursor_pointer()
                                    .on_click(cx.listener(move |this, _, window, cx| {
                                        this.select_tab(tab_id, window, cx);
                                    }))
                                    .child(
                                        div()
                                            .flex()
                                            .items_center()
                                            .gap(px(7.0))
                                            .min_w_0()
                                            .child(lucide(
                                                if tab.kind == TabKind::Shields {
                                                    "icons/shield-check.svg"
                                                } else {
                                                    "icons/globe.svg"
                                                },
                                                13.0,
                                                if tab.is_loading {
                                                    pal.accent
                                                } else {
                                                    pal.frame_muted
                                                },
                                            ))
                                            .child(
                                                div()
                                                    .text_xs()
                                                    .font_weight(if is_active {
                                                        FontWeight::MEDIUM
                                                    } else {
                                                        FontWeight::NORMAL
                                                    })
                                                    .text_color(if is_active {
                                                        pal.text_primary
                                                    } else {
                                                        pal.frame_text
                                                    })
                                                    .child(label),
                                            ),
                                    )
                                    .child(
                                        div()
                                            .id(SharedString::from(format!("close-tab-{tab_id}")))
                                            .w(px(18.0))
                                            .h(px(18.0))
                                            .rounded(px(5.0))
                                            .hover(|s| s.bg(pal.toolbar_hover))
                                            .flex()
                                            .items_center()
                                            .justify_center()
                                            .cursor_pointer()
                                            .on_click(cx.listener(move |this, _, window, cx| {
                                                cx.stop_propagation();
                                                this.close_tab(tab_id, window, cx);
                                            }))
                                            .child(lucide("icons/x.svg", 12.0, pal.frame_muted)),
                                    )
                            }))
                            // New Tab (+) button
                            .child(
                                div()
                                    .id("new-tab-btn")
                                    .mb(px(4.0))
                                    .ml(px(2.0))
                                    .w(px(26.0))
                                    .h(px(26.0))
                                    .rounded(px(7.0))
                                    .hover(|s| s.bg(pal.tab_hover))
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, window, cx| {
                                        this.open_new_tab(window, cx);
                                    }))
                                    .child(lucide("icons/plus.svg", 15.0, pal.frame_text)),
                            ),
                    )
                    // Right: Subtle Memory Saver badge (sits right beside native min/max/close!)
                    .child(
                        div()
                            .id("memory-saver-pill")
                            .mb(px(4.0))
                            .px(px(8.0))
                            .h(px(24.0))
                            .rounded(px(7.0))
                            .hover(|s| s.bg(pal.tab_hover))
                            .flex()
                            .items_center()
                            .gap(px(4.0))
                            .cursor_pointer()
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.sleep_idle_tabs(true, cx);
                            }))
                            .child(lucide("icons/zap.svg", 12.0, pal.shield_green))
                            .child(
                                div()
                                    .text_xs()
                                    .font_weight(FontWeight::MEDIUM)
                                    .text_color(pal.frame_muted)
                                    .child(if sleeping_count > 0 {
                                        format!("Rust GPUI · {sleeping_count} asleep")
                                    } else {
                                        "Rust GPUI".into()
                                    }),
                            ),
                    ),
            )
    }

    // -------------------------------------------------------------------------
    // Main Navigation Toolbar — Clean v1.6.0 layout & Lucide icons
    // -------------------------------------------------------------------------
    fn render_toolbar(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        let active_tab = self.active_tab();
        let active_url = active_tab.map(|t| t.url.clone()).unwrap_or_default();
        let active_zoom = active_tab.map(|t| t.zoom_percent).unwrap_or(100);
        let is_bookmarked = self.persisted.bookmarks.iter().any(|b| b.url == active_url);
        let vpn_on = self.persisted.vpn.enabled;
        let vpn_badge_text: String = if vpn_on {
            self.live_ip
                .as_ref()
                .filter(|info| info.via_proxy && info.country_code.len() == 2 && info.country_code != "--")
                .map(|info| info.country_code.clone())
                .unwrap_or_else(|| "VPN".into())
        } else {
            "VPN".into()
        };
        let active_dl_count = self
            .persisted
            .downloads
            .iter()
            .filter(|d| d.status == DownloadStatus::InProgress)
            .count();
        let shields_on = self.persisted.shields.enabled;

        div()
            .h(px(46.0))
            .w_full()
            .bg(pal.toolbar)
            .px(px(10.0))
            .flex()
            .items_center()
            .gap(px(4.0))
            // Left: Back, Forward, Reload, Home
            .child(self.toolbar_svg_btn("nav-back", "icons/arrow-left.svg", pal.text_secondary, pal, cx.listener(|this, _, _, cx| {
                this.go_back(cx);
            })))
            .child(self.toolbar_svg_btn("nav-fwd", "icons/arrow-right.svg", pal.text_secondary, pal, cx.listener(|this, _, _, cx| {
                this.go_forward(cx);
            })))
            .child(self.toolbar_svg_btn("nav-reload", "icons/rotate-cw.svg", pal.text_primary, pal, cx.listener(|this, _, _, cx| {
                this.reload_active(cx);
            })))
            .child(self.toolbar_svg_btn("nav-home", "icons/house.svg", pal.text_primary, pal, cx.listener(|this, _, window, cx| {
                this.navigate_active_tab("omara://newtab", window, cx);
            })))
            // Center: Omnibox capsule (#f6efe7 warm sand pill)
            .child(
                div()
                    .flex_1()
                    .min_w(px(220.0))
                    .h(px(34.0))
                    .mx(px(4.0))
                    .px(px(10.0))
                    .rounded(px(10.0))
                    .bg(pal.omnibox)
                    .border_1()
                    .border_color(pal.border)
                    .flex()
                    .items_center()
                    .gap(px(8.0))
                    // Green Shield icon inside left of omnibox
                    .child(
                        div()
                            .id("omnibox-shield-btn")
                            .w(px(24.0))
                            .h(px(24.0))
                            .rounded(px(6.0))
                            .hover(|s| s.bg(pal.toolbar_hover))
                            .flex()
                            .items_center()
                            .justify_center()
                            .cursor_pointer()
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.active_popover =
                                    if this.active_popover == Some(ActivePopover::Shields) {
                                        None
                                    } else {
                                        Some(ActivePopover::Shields)
                                    };
                                this.suggestions_open = false;
                                this.sync_native_webview_visibility(cx);
                                cx.notify();
                            }))
                            .child(lucide(
                                "icons/shield-check.svg",
                                15.0,
                                if shields_on {
                                    pal.shield_green
                                } else {
                                    pal.text_muted
                                },
                            )),
                    )
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .text_color(pal.text_primary)
                            .child(Input::new(&self.omnibox_input).appearance(false)),
                    )
                    .when(active_zoom != 100, |el| {
                        el.child(
                            div()
                                .id("zoom-reset-pill")
                                .px(px(7.0))
                                .h(px(22.0))
                                .rounded(px(6.0))
                                .bg(pal.accent_soft)
                                .text_xs()
                                .font_weight(FontWeight::SEMIBOLD)
                                .text_color(pal.accent_text)
                                .flex()
                                .items_center()
                                .cursor_pointer()
                                .on_click(cx.listener(|this, _, _, cx| {
                                    this.adjust_zoom(0, true, cx);
                                }))
                                .child(format!("{active_zoom}%")),
                        )
                    })
                    .when(
                        active_tab.map(|t| t.kind == TabKind::WebPage).unwrap_or(false),
                        |el| {
                            el.child(
                                div()
                                    .id("bookmark-star-btn")
                                    .w(px(24.0))
                                    .h(px(24.0))
                                    .rounded(px(6.0))
                                    .hover(|s| s.bg(pal.toolbar_hover))
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, _, cx| {
                                        this.toggle_bookmark_active(cx);
                                    }))
                                    .child(lucide(
                                        "icons/star.svg",
                                        14.0,
                                        if is_bookmarked {
                                            pal.warning_amber
                                        } else {
                                            pal.text_muted
                                        },
                                    )),
                            )
                        },
                    ),
            )
            // Right toolbar icons — matching omara-preview.png exact visual hierarchy!
            // 1. Red Flame Burn icon
            .child(
                div()
                    .id("toolbar-burn-btn")
                    .w(px(32.0))
                    .h(px(32.0))
                    .rounded(px(8.0))
                    .bg(if self.active_popover == Some(ActivePopover::BurnConfirm) {
                        pal.burn_soft
                    } else {
                        rgba(0x00000000).into()
                    })
                    .hover(|s| s.bg(pal.burn_soft))
                    .flex()
                    .items_center()
                    .justify_center()
                    .cursor_pointer()
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.active_popover =
                            if this.active_popover == Some(ActivePopover::BurnConfirm) {
                                None
                            } else {
                                Some(ActivePopover::BurnConfirm)
                            };
                        this.suggestions_open = false;
                        this.sync_native_webview_visibility(cx);
                        cx.notify();
                    }))
                    .child(lucide("icons/flame.svg", 16.0, pal.burn_red)),
            )
            // 2. Omara VPN & Proxy lock pill (green + country code when tunneled, muted when Direct/System VPN)
            .child(
                div()
                    .id("toolbar-vpn-pill")
                    .px(px(8.0))
                    .h(px(30.0))
                    .rounded(px(8.0))
                    .bg(if self.active_popover == Some(ActivePopover::Vpn) || vpn_on {
                        pal.shield_soft
                    } else {
                        rgba(0x00000000).into()
                    })
                    .hover(|s| s.bg(pal.toolbar_hover))
                    .flex()
                    .items_center()
                    .gap(px(4.0))
                    .cursor_pointer()
                    .on_click(cx.listener(|this, _, _, cx| {
                        let opening = this.active_popover != Some(ActivePopover::Vpn);
                        this.active_popover = if opening {
                            Some(ActivePopover::Vpn)
                        } else {
                            None
                        };
                        this.suggestions_open = false;
                        if opening && this.live_ip.is_none() && !this.live_ip_loading {
                            this.refresh_live_ip(cx);
                        }
                        this.sync_native_webview_visibility(cx);
                        cx.notify();
                    }))
                    .child(lucide(
                        "icons/lock.svg",
                        14.0,
                        if vpn_on {
                            pal.shield_green
                        } else {
                            pal.text_muted
                        },
                    ))
                    .child(
                        div()
                            .text_xs()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(if vpn_on {
                                pal.shield_green
                            } else {
                                pal.text_muted
                            })
                            .child(vpn_badge_text),
                    ),
            )
            // 3. Downloads button
            .child(
                div()
                    .id("toolbar-downloads-btn")
                    .px(px(7.0))
                    .h(px(32.0))
                    .rounded(px(8.0))
                    .bg(if self.active_popover == Some(ActivePopover::Downloads) {
                        pal.toolbar_hover
                    } else {
                        rgba(0x00000000).into()
                    })
                    .hover(|s| s.bg(pal.toolbar_hover))
                    .flex()
                    .items_center()
                    .gap(px(4.0))
                    .cursor_pointer()
                    .on_click(cx.listener(|this, _, _, cx| {
                        refresh_download_existence(&mut this.persisted.downloads);
                        this.active_popover =
                            if this.active_popover == Some(ActivePopover::Downloads) {
                                None
                            } else {
                                Some(ActivePopover::Downloads)
                            };
                        this.suggestions_open = false;
                        this.sync_native_webview_visibility(cx);
                        cx.notify();
                    }))
                    .child(lucide("icons/download.svg", 16.0, pal.text_primary))
                    .when(active_dl_count > 0, |el| {
                        el.child(
                            div()
                                .text_xs()
                                .font_weight(FontWeight::BOLD)
                                .text_color(pal.accent_text)
                                .child(format!("{active_dl_count}")),
                        )
                    }),
            )
            // 4. Customize Palette button
            .child(
                div()
                    .id("toolbar-customize-btn")
                    .w(px(32.0))
                    .h(px(32.0))
                    .rounded(px(8.0))
                    .bg(if self.customize_panel_open {
                        pal.accent_soft
                    } else {
                        rgba(0x00000000).into()
                    })
                    .hover(|s| s.bg(pal.toolbar_hover))
                    .flex()
                    .items_center()
                    .justify_center()
                    .cursor_pointer()
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.toggle_customize_panel(cx);
                    }))
                    .child(lucide(
                        "icons/palette.svg",
                        16.0,
                        if self.customize_panel_open {
                            pal.accent_text
                        } else {
                            pal.text_primary
                        },
                    )),
            )
            // 5. Three-dot Browser Menu
            .child(
                div()
                    .id("toolbar-menu-btn")
                    .w(px(32.0))
                    .h(px(32.0))
                    .rounded(px(8.0))
                    .bg(if self.active_popover == Some(ActivePopover::Menu) {
                        pal.toolbar_hover
                    } else {
                        rgba(0x00000000).into()
                    })
                    .hover(|s| s.bg(pal.toolbar_hover))
                    .flex()
                    .items_center()
                    .justify_center()
                    .cursor_pointer()
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.active_popover = if this.active_popover == Some(ActivePopover::Menu) {
                            None
                        } else {
                            Some(ActivePopover::Menu)
                        };
                        this.suggestions_open = false;
                        this.sync_native_webview_visibility(cx);
                        cx.notify();
                    }))
                    .child(lucide("icons/ellipsis-vertical.svg", 16.0, pal.text_primary)),
            )
            // Subtle divider
            .child(div().w(px(1.0)).h(px(18.0)).mx(px(2.0)).bg(pal.border))
            // 6. AI Side Panel button (warm gold Sparkles + Provider name like omara-preview.png!)
            .child(
                div()
                    .id("toolbar-ai-btn")
                    .px(px(10.0))
                    .h(px(32.0))
                    .rounded(px(8.0))
                    .bg(if self.ai_panel_open {
                        pal.accent_soft
                    } else {
                        rgba(0x00000000).into()
                    })
                    .hover(|s| s.bg(pal.toolbar_hover))
                    .flex()
                    .items_center()
                    .gap(px(5.0))
                    .cursor_pointer()
                    .on_click(cx.listener(|this, _, window, cx| {
                        this.toggle_ai_panel(window, cx);
                    }))
                    .child(lucide("icons/sparkles.svg", 15.0, pal.accent))
                    .child(
                        div()
                            .text_xs()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(pal.text_primary)
                            .child(self.persisted.ai_provider.name()),
                    ),
            )
    }

    fn toolbar_svg_btn(
        &self,
        id: &'static str,
        icon_path: &'static str,
        color: Hsla,
        pal: OmaraPalette,
        on_click: impl Fn(&gpui_kit::ClickEvent, &mut Window, &mut App) + 'static,
    ) -> impl IntoElement {
        div()
            .id(id)
            .w(px(30.0))
            .h(px(30.0))
            .rounded(px(8.0))
            .hover(|s| s.bg(pal.toolbar_hover))
            .flex()
            .items_center()
            .justify_center()
            .cursor_pointer()
            .on_click(on_click)
            .child(lucide(icon_path, 15.0, color))
    }

    // -------------------------------------------------------------------------
    // Favorites / Bookmarks Bar — Directly below toolbar just like omara-preview.png
    // -------------------------------------------------------------------------
    fn render_bookmarks_bar(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .h(px(32.0))
            .w_full()
            .bg(pal.toolbar)
            .border_b_1()
            .border_color(pal.border)
            .px(px(14.0))
            .flex()
            .items_center()
            .gap(px(4.0))
            .overflow_hidden()
            .children(self.persisted.shortcuts.iter().enumerate().take(8).map(|(i, sc)| {
                let url = sc.url.clone();
                div()
                    .id(SharedString::from(format!("favbar-{i}")))
                    .px(px(8.0))
                    .h(px(24.0))
                    .rounded(px(6.0))
                    .hover(|s| s.bg(pal.toolbar_hover))
                    .flex()
                    .items_center()
                    .gap(px(6.0))
                    .cursor_pointer()
                    .on_click(cx.listener(move |this, _, window, cx| {
                        this.navigate_active_tab(&url, window, cx);
                    }))
                    .child(lucide("icons/globe.svg", 13.0, pal.text_muted))
                    .child(
                        div()
                            .text_xs()
                            .font_weight(FontWeight::MEDIUM)
                            .text_color(pal.text_secondary)
                            .child(sc.label.clone()),
                    )
            }))
    }

    // -------------------------------------------------------------------------
    // Home / New Tab Page — Pixel-faithful recreation of omara-preview.png
    // -------------------------------------------------------------------------
    fn render_new_tab_page(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        let total_blocked =
            self.persisted.stats.ads_blocked + self.persisted.stats.trackers_blocked;
        let shields_on = self.persisted.shields.enabled;
        let rule_count = self.shield_engine.rule_count();

        div()
            .size_full()
            .bg(pal.toolbar)
            .px(px(8.0))
            .pt(px(4.0))
            .child(
                div()
                    .size_full()
                    .bg(pal.ntp_bg)
                    .rounded_t(px(12.0))
                    .border_t_1()
                    .border_l_1()
                    .border_r_1()
                    .border_color(pal.border)
                    .flex()
                    .flex_col()
                    .items_center()
                    .justify_center()
                    .px(px(24.0))
                    .py(px(28.0))
                    .gap(px(24.0))
                    // 1. Centered Pangolin Emblem + Bold "Omara" wordmark
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .gap(px(12.0))
                            .child(
                                img(self.pangolin_logo.clone())
                                    .size(px(46.0))
                                    .rounded(px(12.0)),
                            )
                            .child(
                                div()
                                    .text_3xl()
                                    .font_weight(FontWeight::BOLD)
                                    .text_color(pal.text_primary)
                                    .child("Omara"),
                            ),
                    )
                    // 2. Wide Clean Search Input Box (white surface, search icon on right)
                    .child(
                        div()
                            .w(px(580.0))
                            .max_w_full()
                            .h(px(48.0))
                            .px(px(16.0))
                            .rounded(px(14.0))
                            .bg(pal.ntp_surface)
                            .border_1()
                            .border_color(pal.border_strong)
                            .flex()
                            .items_center()
                            .gap(px(10.0))
                            .child(
                                div()
                                    .flex_1()
                                    .min_w_0()
                                    .text_color(pal.text_primary)
                                    .child(Input::new(&self.newtab_search_input).appearance(false)),
                            )
                            .child(
                                div()
                                    .id("ntp-search-submit")
                                    .w(px(30.0))
                                    .h(px(30.0))
                                    .rounded(px(8.0))
                                    .hover(|s| s.bg(pal.surface_hover))
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, window, cx| {
                                        let q =
                                            this.newtab_search_input.read(cx).value().to_string();
                                        this.navigate_active_tab(&q, window, cx);
                                    }))
                                    .child(lucide("icons/search.svg", 17.0, pal.text_muted)),
                            ),
                    )
                    // 3. Clean Square Shortcut Tiles (64x64 white tiles + label underneath + Add tile)
                    .child(
                        div()
                            .w(px(580.0))
                            .max_w_full()
                            .flex()
                            .flex_wrap()
                            .justify_start()
                            .gap(px(22.0))
                            .children(self.persisted.shortcuts.iter().enumerate().map(|(idx, sc)| {
                                let url = sc.url.clone();
                                let initial = sc
                                    .label
                                    .chars()
                                    .next()
                                    .unwrap_or('O')
                                    .to_uppercase()
                                    .to_string();
                                let tile_color = OmaraPalette::tile_accent(idx);

                                div()
                                    .id(SharedString::from(format!("shortcut-{idx}")))
                                    .w(px(74.0))
                                    .flex()
                                    .flex_col()
                                    .items_center()
                                    .gap(px(8.0))
                                    .cursor_pointer()
                                    .on_click(cx.listener(move |this, _, window, cx| {
                                        this.navigate_active_tab(&url, window, cx);
                                    }))
                                    .child(
                                        div()
                                            .w(px(58.0))
                                            .h(px(58.0))
                                            .rounded(px(14.0))
                                            .bg(pal.ntp_surface)
                                            .border_1()
                                            .border_color(pal.border)
                                            .hover(|s| {
                                                s.bg(pal.surface_hover)
                                                    .border_color(pal.border_strong)
                                            })
                                            .flex()
                                            .items_center()
                                            .justify_center()
                                            .child(
                                                div()
                                                    .text_lg()
                                                    .font_weight(FontWeight::BOLD)
                                                    .text_color(tile_color)
                                                    .child(initial),
                                            ),
                                    )
                                    .child(
                                        div()
                                            .text_xs()
                                            .text_color(pal.text_secondary)
                                            .child(sc.label.clone()),
                                    )
                            }))
                            // Dashed-look "+ Add" tile matching omara-preview.png
                            .child(
                                div()
                                    .id("ntp-add-shortcut-tile")
                                    .w(px(74.0))
                                    .flex()
                                    .flex_col()
                                    .items_center()
                                    .gap(px(8.0))
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, _, cx| {
                                        this.adding_shortcut = !this.adding_shortcut;
                                        cx.notify();
                                    }))
                                    .child(
                                        div()
                                            .w(px(58.0))
                                            .h(px(58.0))
                                            .rounded(px(14.0))
                                            .border_1()
                                            .border_color(pal.border_strong)
                                            .hover(|s| s.bg(pal.surface_hover))
                                            .flex()
                                            .items_center()
                                            .justify_center()
                                            .child(lucide("icons/plus.svg", 18.0, pal.text_muted)),
                                    )
                                    .child(
                                        div()
                                            .text_xs()
                                            .text_color(pal.text_muted)
                                            .child("Add"),
                                    ),
                            ),
                    )
                    // Optional inline Add Shortcut form
                    .when(self.adding_shortcut, |el| {
                        el.child(
                            div()
                                .w(px(580.0))
                                .max_w_full()
                                .p(px(12.0))
                                .rounded(px(12.0))
                                .bg(pal.ntp_surface)
                                .border_1()
                                .border_color(pal.border_strong)
                                .flex()
                                .items_center()
                                .gap(px(8.0))
                                .child(
                                    div()
                                        .w(px(150.0))
                                        .h(px(32.0))
                                        .px(px(8.0))
                                        .rounded(px(8.0))
                                        .bg(pal.omnibox)
                                        .flex()
                                        .items_center()
                                        .text_color(pal.text_primary)
                                        .child(
                                            Input::new(&self.shortcut_name_input).appearance(false),
                                        ),
                                )
                                .child(
                                    div()
                                        .flex_1()
                                        .h(px(32.0))
                                        .px(px(8.0))
                                        .rounded(px(8.0))
                                        .bg(pal.omnibox)
                                        .flex()
                                        .items_center()
                                        .text_color(pal.text_primary)
                                        .child(
                                            Input::new(&self.shortcut_url_input).appearance(false),
                                        ),
                                )
                                .child(
                                    div()
                                        .id("save-shortcut-btn")
                                        .px(px(12.0))
                                        .h(px(32.0))
                                        .rounded(px(8.0))
                                        .bg(pal.accent)
                                        .hover(|s| s.bg(pal.accent_hover))
                                        .flex()
                                        .items_center()
                                        .text_xs()
                                        .font_weight(FontWeight::SEMIBOLD)
                                        .text_color(rgb(0xffffff))
                                        .cursor_pointer()
                                        .on_click(cx.listener(|this, _, window, cx| {
                                            this.save_new_shortcut(window, cx);
                                        }))
                                        .child("Save"),
                                ),
                        )
                    })
                    // 4. Slim Horizontal Privacy Protection Status Card (exact match to omara-preview.png)
                    .child(
                        div()
                            .w(px(580.0))
                            .max_w_full()
                            .px(px(16.0))
                            .py(px(12.0))
                            .rounded(px(12.0))
                            .bg(pal.ntp_surface)
                            .border_1()
                            .border_color(pal.border)
                            .flex()
                            .items_center()
                            .justify_between()
                            .gap(px(12.0))
                            .child(
                                div()
                                    .flex()
                                    .items_center()
                                    .gap(px(8.0))
                                    .child(lucide(
                                        "icons/shield-check.svg",
                                        16.0,
                                        if shields_on {
                                            pal.shield_green
                                        } else {
                                            pal.text_muted
                                        },
                                    ))
                                    .child(
                                        div()
                                            .text_xs()
                                            .font_weight(FontWeight::SEMIBOLD)
                                            .text_color(pal.text_primary)
                                            .child(if shields_on {
                                                "Privacy Protection is on"
                                            } else {
                                                "Privacy Protection is paused"
                                            }),
                                    )
                                    .child(div().text_xs().text_color(pal.text_muted).child("·"))
                                    .child(
                                        div()
                                            .text_xs()
                                            .text_color(pal.text_secondary)
                                            .child(format!(
                                                "{total_blocked} ads & trackers blocked"
                                            )),
                                    )
                                    .child(div().text_xs().text_color(pal.text_muted).child("·"))
                                    .child(
                                        div()
                                            .flex()
                                            .items_center()
                                            .gap(px(4.0))
                                            .child(lucide("icons/lock.svg", 12.0, pal.text_muted))
                                            .child(
                                                div()
                                                    .text_xs()
                                                    .text_color(pal.text_secondary)
                                                    .child(format!("Rust Core ({rule_count})")),
                                            ),
                                    ),
                            )
                            .child(
                                div()
                                    .id("ntp-privacy-details")
                                    .text_xs()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(pal.accent_text)
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, window, cx| {
                                        this.open_internal_tab(
                                            TabKind::Shields,
                                            "Privacy Protection",
                                            "omara://shields",
                                            window,
                                            cx,
                                        );
                                    }))
                                    .child("Details"),
                            ),
                    )
                    // 5. Subtle Horizontal Divider + Minimal Bottom Action Row
                    .child(
                        div()
                            .w(px(580.0))
                            .max_w_full()
                            .pt(px(14.0))
                            .border_t_1()
                            .border_color(pal.border)
                            .flex()
                            .items_center()
                            .justify_between()
                            .child(
                                div()
                                    .flex()
                                    .items_center()
                                    .gap(px(16.0))
                                    .child(self.ntp_footer_link(
                                        "ntp-foot-dl",
                                        "icons/download.svg",
                                        "Downloads",
                                        pal,
                                        cx.listener(|this, _, window, cx| {
                                            this.open_internal_tab(
                                                TabKind::Downloads,
                                                "Downloads",
                                                "omara://downloads",
                                                window,
                                                cx,
                                            );
                                        }),
                                    ))
                                    .child(self.ntp_footer_link(
                                        "ntp-foot-hist",
                                        "icons/globe.svg",
                                        "History",
                                        pal,
                                        cx.listener(|this, _, window, cx| {
                                            this.open_internal_tab(
                                                TabKind::History,
                                                "History",
                                                "omara://history",
                                                window,
                                                cx,
                                            );
                                        }),
                                    ))
                                    .child(self.ntp_footer_link(
                                        "ntp-foot-bm",
                                        "icons/star.svg",
                                        "Bookmarks",
                                        pal,
                                        cx.listener(|this, _, window, cx| {
                                            this.open_internal_tab(
                                                TabKind::Bookmarks,
                                                "Bookmarks",
                                                "omara://bookmarks",
                                                window,
                                                cx,
                                            );
                                        }),
                                    ))
                                    .child(self.ntp_footer_link(
                                        "ntp-foot-set",
                                        "icons/settings.svg",
                                        "Settings",
                                        pal,
                                        cx.listener(|this, _, window, cx| {
                                            this.open_internal_tab(
                                                TabKind::Settings,
                                                "Settings",
                                                "omara://settings",
                                                window,
                                                cx,
                                            );
                                        }),
                                    )),
                            )
                            .child(self.ntp_footer_link(
                                "ntp-foot-customize",
                                "icons/palette.svg",
                                "Customize",
                                pal,
                                cx.listener(|this, _, _, cx| {
                                    this.toggle_customize_panel(cx);
                                }),
                            )),
                    ),
            )
    }

    fn ntp_footer_link(
        &self,
        id: &'static str,
        icon_path: &'static str,
        label: &'static str,
        pal: OmaraPalette,
        on_click: impl Fn(&gpui_kit::ClickEvent, &mut Window, &mut App) + 'static,
    ) -> impl IntoElement {
        div()
            .id(id)
            .px(px(6.0))
            .py(px(4.0))
            .rounded(px(6.0))
            .hover(|s| s.bg(pal.surface_hover))
            .flex()
            .items_center()
            .gap(px(5.0))
            .text_xs()
            .font_weight(FontWeight::MEDIUM)
            .text_color(pal.text_secondary)
            .cursor_pointer()
            .on_click(on_click)
            .child(lucide(icon_path, 13.0, pal.text_muted))
            .child(label)
    }

    // -------------------------------------------------------------------------
    // Customize Omara Right Drawer (exact v1.6.0 theme swatches + Light/Dark!)
    // -------------------------------------------------------------------------
    fn render_customize_panel(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        let is_dark = self.persisted.theme == ThemeMode::WarmDark;
        let current_color = self.persisted.color_theme;
        let show_bm = self.persisted.show_bookmarks_bar;

        div()
            .w(px(310.0))
            .h_full()
            .bg(pal.toolbar)
            .border_l_1()
            .border_color(pal.border_strong)
            .p(px(16.0))
            .flex()
            .flex_col()
            .gap(px(18.0))
            // Header
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .pb(px(10.0))
                    .border_b_1()
                    .border_color(pal.border)
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .gap(px(8.0))
                            .child(lucide("icons/palette.svg", 16.0, pal.accent))
                            .child(
                                div()
                                    .text_sm()
                                    .font_weight(FontWeight::BOLD)
                                    .text_color(pal.text_primary)
                                    .child("Customize Omara"),
                            ),
                    )
                    .child(
                        div()
                            .id("close-customize-btn")
                            .w(px(26.0))
                            .h(px(26.0))
                            .rounded(px(7.0))
                            .hover(|s| s.bg(pal.toolbar_hover))
                            .flex()
                            .items_center()
                            .justify_center()
                            .cursor_pointer()
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.toggle_customize_panel(cx);
                            }))
                            .child(lucide("icons/x.svg", 14.0, pal.text_muted)),
                    ),
            )
            // Appearance Mode (Light / Dark)
            .child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(8.0))
                    .child(
                        div()
                            .text_xs()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(pal.text_secondary)
                            .child("Appearance"),
                    )
                    .child(
                        div()
                            .flex()
                            .gap(px(8.0))
                            .child(
                                div()
                                    .id("cust-mode-light")
                                    .flex_1()
                                    .py(px(8.0))
                                    .rounded(px(10.0))
                                    .bg(if !is_dark { pal.accent_soft } else { pal.omnibox })
                                    .border_1()
                                    .border_color(if !is_dark { pal.accent } else { pal.border })
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .gap(px(6.0))
                                    .text_xs()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(if !is_dark {
                                        pal.accent_text
                                    } else {
                                        pal.text_secondary
                                    })
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, _, cx| {
                                        this.persisted.theme = ThemeMode::WarmLight;
                                        this.persist();
                                        cx.notify();
                                    }))
                                    .child(lucide("icons/sun.svg", 14.0, pal.accent))
                                    .child("Light"),
                            )
                            .child(
                                div()
                                    .id("cust-mode-dark")
                                    .flex_1()
                                    .py(px(8.0))
                                    .rounded(px(10.0))
                                    .bg(if is_dark { pal.accent_soft } else { pal.omnibox })
                                    .border_1()
                                    .border_color(if is_dark { pal.accent } else { pal.border })
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .gap(px(6.0))
                                    .text_xs()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(if is_dark {
                                        pal.accent_text
                                    } else {
                                        pal.text_secondary
                                    })
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, _, cx| {
                                        this.persisted.theme = ThemeMode::WarmDark;
                                        this.persist();
                                        cx.notify();
                                    }))
                                    .child(lucide("icons/moon.svg", 14.0, pal.accent))
                                    .child("Dark"),
                            ),
                    ),
            )
            // Color Themes (all 6 Omara v1.6.0 palettes with two-tone swatches)
            .child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(8.0))
                    .child(
                        div()
                            .text_xs()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(pal.text_secondary)
                            .child("Color Theme"),
                    )
                    .child(
                        div()
                            .flex()
                            .flex_col()
                            .gap(px(6.0))
                            .children(ColorThemeId::ALL.iter().enumerate().map(|(i, tid)| {
                                let id = *tid;
                                let selected = id == current_color;
                                div()
                                    .id(SharedString::from(format!("cust-theme-{i}")))
                                    .px(px(10.0))
                                    .py(px(8.0))
                                    .rounded(px(10.0))
                                    .bg(if selected { pal.accent_soft } else { pal.ntp_surface })
                                    .border_1()
                                    .border_color(if selected { pal.accent } else { pal.border })
                                    .hover(|s| s.bg(pal.surface_hover))
                                    .flex()
                                    .items_center()
                                    .justify_between()
                                    .cursor_pointer()
                                    .on_click(cx.listener(move |this, _, _, cx| {
                                        this.persisted.color_theme = id;
                                        this.persist();
                                        cx.notify();
                                    }))
                                    .child(
                                        div()
                                            .flex()
                                            .items_center()
                                            .gap(px(10.0))
                                            .child(
                                                div()
                                                    .w(px(22.0))
                                                    .h(px(22.0))
                                                    .rounded_full()
                                                    .border_1()
                                                    .border_color(pal.border_strong)
                                                    .bg(rgb(id.swatch_frame_hex()))
                                                    .flex()
                                                    .items_center()
                                                    .justify_center()
                                                    .child(
                                                        div()
                                                            .w(px(10.0))
                                                            .h(px(10.0))
                                                            .rounded_full()
                                                            .bg(rgb(id.swatch_accent_hex())),
                                                    ),
                                            )
                                            .child(
                                                div()
                                                    .text_xs()
                                                    .font_weight(FontWeight::MEDIUM)
                                                    .text_color(pal.text_primary)
                                                    .child(id.name()),
                                            ),
                                    )
                                    .when(selected, |el| {
                                        el.child(
                                            div()
                                                .text_xs()
                                                .font_weight(FontWeight::BOLD)
                                                .text_color(pal.accent_text)
                                                .child("Active"),
                                        )
                                    })
                            })),
                    ),
            )
            // Bookmarks bar toggle
            .child(
                div()
                    .id("cust-bm-bar-toggle")
                    .px(px(12.0))
                    .py(px(10.0))
                    .rounded(px(10.0))
                    .bg(pal.ntp_surface)
                    .border_1()
                    .border_color(pal.border)
                    .hover(|s| s.bg(pal.surface_hover))
                    .flex()
                    .items_center()
                    .justify_between()
                    .cursor_pointer()
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.persisted.show_bookmarks_bar = !this.persisted.show_bookmarks_bar;
                        this.persist();
                        cx.notify();
                    }))
                    .child(
                        div()
                            .text_xs()
                            .font_weight(FontWeight::MEDIUM)
                            .text_color(pal.text_primary)
                            .child("Show Favorites Bar"),
                    )
                    .child(
                        div()
                            .px(px(8.0))
                            .py(px(2.0))
                            .rounded_full()
                            .bg(if show_bm { pal.shield_soft } else { pal.omnibox })
                            .text_xs()
                            .font_weight(FontWeight::BOLD)
                            .text_color(if show_bm {
                                pal.shield_green
                            } else {
                                pal.text_muted
                            })
                            .child(if show_bm { "ON" } else { "OFF" }),
                    ),
            )
    }

    // -------------------------------------------------------------------------
    // Internal Pages (Omara Search, Shields, Bookmarks, History, Downloads, Settings)
    // -------------------------------------------------------------------------
    fn render_search_results_page(
        &self,
        tab: &BrowserTab,
        pal: OmaraPalette,
        cx: &mut Context<Self>,
    ) -> impl IntoElement {
        let query = tab.search_query.clone();

        div()
            .size_full()
            .bg(pal.ntp_bg)
            .px(px(36.0))
            .py(px(24.0))
            .flex()
            .flex_col()
            .gap(px(16.0))
            .overflow_hidden()
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .gap(px(10.0))
                            .child(img(self.pangolin_logo.clone()).size(px(30.0)).rounded(px(8.0)))
                            .child(
                                div()
                                    .flex()
                                    .flex_col()
                                    .child(
                                        div()
                                            .text_base()
                                            .font_weight(FontWeight::BOLD)
                                            .text_color(pal.text_primary)
                                            .child(format!("Omara Private Search: \"{query}\"")),
                                    )
                                    .child(
                                        div()
                                            .text_xs()
                                            .text_color(pal.text_muted)
                                            .child("Zero-cookie Rust search · No tracking profile"),
                                    ),
                            ),
                    )
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .gap(px(6.0))
                            .children(
                                [
                                    ("DuckDuckGo", SearchEngine::DuckDuckGo),
                                    ("Brave", SearchEngine::Brave),
                                    ("Wikipedia", SearchEngine::Wikipedia),
                                ]
                                .into_iter()
                                .enumerate()
                                .map(|(i, (lbl, eng))| {
                                    let target = eng.search_url(&query);
                                    div()
                                        .id(SharedString::from(format!("alt-eng-{i}")))
                                        .px(px(10.0))
                                        .py(px(5.0))
                                        .rounded(px(8.0))
                                        .bg(pal.ntp_surface)
                                        .border_1()
                                        .border_color(pal.border)
                                        .hover(|s| s.bg(pal.surface_hover))
                                        .text_xs()
                                        .text_color(pal.text_secondary)
                                        .cursor_pointer()
                                        .on_click(cx.listener(move |this, _, window, cx| {
                                            this.navigate_active_tab(&target, window, cx);
                                        }))
                                        .child(lbl)
                                }),
                            ),
                    ),
            )
            .when(tab.search_loading, |el| {
                el.child(
                    div()
                        .p(px(16.0))
                        .rounded(px(12.0))
                        .bg(pal.ntp_surface)
                        .border_1()
                        .border_color(pal.border)
                        .text_sm()
                        .text_color(pal.text_secondary)
                        .child("Searching privately without cookies..."),
                )
            })
            .child(
                div()
                    .flex_1()
                    .flex()
                    .flex_col()
                    .gap(px(10.0))
                    .overflow_hidden()
                    .children(tab.search_results.iter().enumerate().take(8).map(|(i, item)| {
                        let url = item.url.clone();
                        div()
                            .id(SharedString::from(format!("search-res-{i}")))
                            .p(px(14.0))
                            .rounded(px(12.0))
                            .bg(pal.ntp_surface)
                            .border_1()
                            .border_color(pal.border)
                            .hover(|s| s.bg(pal.surface_hover).border_color(pal.accent))
                            .flex()
                            .flex_col()
                            .gap(px(4.0))
                            .cursor_pointer()
                            .on_click(cx.listener(move |this, _, window, cx| {
                                this.navigate_active_tab(&url, window, cx);
                            }))
                            .child(
                                div()
                                    .flex()
                                    .items_center()
                                    .gap(px(8.0))
                                    .child(
                                        div()
                                            .px(px(6.0))
                                            .py(px(2.0))
                                            .rounded(px(5.0))
                                            .bg(pal.accent_soft)
                                            .text_xs()
                                            .font_weight(FontWeight::SEMIBOLD)
                                            .text_color(pal.accent_text)
                                            .child(item.source.clone()),
                                    )
                                    .child(
                                        div()
                                            .text_sm()
                                            .font_weight(FontWeight::SEMIBOLD)
                                            .text_color(pal.text_primary)
                                            .child(item.title.clone()),
                                    ),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(pal.shield_green)
                                    .child(item.url.clone()),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(pal.text_secondary)
                                    .child(item.snippet.clone()),
                            )
                    })),
            )
    }

    fn render_shields_page(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        let s = &self.persisted.shields;
        let rule_count = self.shield_engine.rule_count();
        let toggles: &[(&'static str, &'static str, bool)] = &[
            ("enabled", "Omara Ad Blocker & Rust Shield Core (Master Switch)", s.enabled),
            ("block_ads", "Block Ads, Banners & YouTube Promos", s.block_ads),
            ("block_trackers", "Stop Hidden Trackers & Analytics", s.block_trackers),
            ("block_social", "Block Social Media Trackers", s.block_social),
            ("block_cookie_nags", "Hide Cookie Consent Pop-Up Banners", s.block_cookie_nags),
            ("strip_utm", "Clean Tracking Codes from Links (UTM / fbclid)", s.strip_utm),
            ("https_only", "Always Use Secure Connections (HTTPS)", s.https_only),
            ("family_safe", "Family-Safe Mode (Kids & Shared Devices)", s.family_safe),
        ];

        div()
            .size_full()
            .bg(pal.ntp_bg)
            .px(px(36.0))
            .py(px(24.0))
            .flex()
            .flex_col()
            .gap(px(16.0))
            .child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(4.0))
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .gap(px(6.0))
                            .child(lucide("icons/shield-check.svg", 15.0, pal.shield_green))
                            .child(
                                div()
                                    .text_xs()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(pal.shield_green)
                                    .child(format!(
                                        "Compiled Rust Shield Core · {rule_count} Rules Active"
                                    )),
                            ),
                    )
                    .child(
                        div()
                            .text_2xl()
                            .font_weight(FontWeight::BOLD)
                            .text_color(pal.text_primary)
                            .child("Omara Ad Blocker & Privacy"),
                    ),
            )
            .child(
                div()
                    .rounded(px(14.0))
                    .bg(pal.ntp_surface)
                    .border_1()
                    .border_color(pal.border)
                    .p(px(12.0))
                    .flex()
                    .flex_col()
                    .gap(px(4.0))
                    .children(toggles.iter().map(|(key, label, active)| {
                        let key_str = *key;
                        let is_on = *active;
                        div()
                            .id(SharedString::from(format!("shield-toggle-{key_str}")))
                            .px(px(10.0))
                            .py(px(8.0))
                            .rounded(px(9.0))
                            .hover(|st| st.bg(pal.surface_hover))
                            .flex()
                            .items_center()
                            .justify_between()
                            .cursor_pointer()
                            .on_click(cx.listener(move |this, _, _, cx| {
                                let p = &mut this.persisted.shields;
                                match key_str {
                                    "enabled" => p.enabled = !p.enabled,
                                    "block_ads" => p.block_ads = !p.block_ads,
                                    "block_trackers" => p.block_trackers = !p.block_trackers,
                                    "block_social" => p.block_social = !p.block_social,
                                    "block_cookie_nags" => p.block_cookie_nags = !p.block_cookie_nags,
                                    "strip_utm" => p.strip_utm = !p.strip_utm,
                                    "https_only" => p.https_only = !p.https_only,
                                    "family_safe" => p.family_safe = !p.family_safe,
                                    _ => {}
                                }
                                this.shield_engine.update_preferences(&this.persisted.shields);
                                this.persist();
                                cx.notify();
                            }))
                            .child(div().text_sm().text_color(pal.text_primary).child(*label))
                            .child(
                                div()
                                    .px(px(10.0))
                                    .py(px(3.0))
                                    .rounded_full()
                                    .bg(if is_on { pal.shield_soft } else { pal.omnibox })
                                    .text_xs()
                                    .font_weight(FontWeight::BOLD)
                                    .text_color(if is_on {
                                        pal.shield_green
                                    } else {
                                        pal.text_muted
                                    })
                                    .child(if is_on { "ON" } else { "OFF" }),
                            )
                    })),
            )
            .child(
                div()
                    .rounded(px(14.0))
                    .bg(pal.ntp_surface)
                    .border_1()
                    .border_color(pal.border)
                    .p(px(14.0))
                    .flex()
                    .flex_col()
                    .gap(px(10.0))
                    .child(
                        div()
                            .text_sm()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(pal.text_primary)
                            .child("Blocked Websites List"),
                    )
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .gap(px(8.0))
                            .child(
                                div()
                                    .flex_1()
                                    .h(px(34.0))
                                    .px(px(10.0))
                                    .rounded(px(9.0))
                                    .bg(pal.omnibox)
                                    .border_1()
                                    .border_color(pal.border)
                                    .flex()
                                    .items_center()
                                    .text_color(pal.text_primary)
                                    .child(Input::new(&self.custom_domain_input).appearance(false)),
                            )
                            .child(
                                div()
                                    .id("add-custom-domain-btn")
                                    .px(px(14.0))
                                    .h(px(34.0))
                                    .rounded(px(9.0))
                                    .bg(pal.accent)
                                    .hover(|st| st.bg(pal.accent_hover))
                                    .flex()
                                    .items_center()
                                    .text_xs()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(rgb(0xffffff))
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, window, cx| {
                                        let val =
                                            this.custom_domain_input.read(cx).value().to_string();
                                        this.add_custom_blocked_domain(&val, window, cx);
                                    }))
                                    .child("Block Site"),
                            ),
                    )
                    .child(
                        div()
                            .flex()
                            .flex_wrap()
                            .gap(px(6.0))
                            .children(
                                self.persisted
                                    .shields
                                    .custom_blocked_domains
                                    .iter()
                                    .enumerate()
                                    .map(|(i, dom)| {
                                        let d = dom.clone();
                                        div()
                                            .id(SharedString::from(format!("rm-dom-{i}")))
                                            .px(px(10.0))
                                            .py(px(4.0))
                                            .rounded_full()
                                            .bg(pal.burn_soft)
                                            .text_xs()
                                            .text_color(pal.burn_red)
                                            .cursor_pointer()
                                            .on_click(cx.listener(move |this, _, _, cx| {
                                                this.persisted
                                                    .shields
                                                    .custom_blocked_domains
                                                    .retain(|x| x != &d);
                                                this.shield_engine
                                                    .update_preferences(&this.persisted.shields);
                                                this.persist();
                                                cx.notify();
                                            }))
                                            .child(format!("{dom} ×"))
                                    }),
                            ),
                    ),
            )
    }

    fn render_bookmarks_page(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .bg(pal.ntp_bg)
            .px(px(36.0))
            .py(px(24.0))
            .flex()
            .flex_col()
            .gap(px(14.0))
            .child(
                div()
                    .text_2xl()
                    .font_weight(FontWeight::BOLD)
                    .text_color(pal.text_primary)
                    .child("Bookmarks"),
            )
            .child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(8.0))
                    .children(self.persisted.bookmarks.iter().map(|bm| {
                        let bm_id = bm.id;
                        let url = bm.url.clone();
                        div()
                            .id(SharedString::from(format!("bm-row-{bm_id}")))
                            .p(px(12.0))
                            .rounded(px(12.0))
                            .bg(pal.ntp_surface)
                            .border_1()
                            .border_color(pal.border)
                            .hover(|s| s.bg(pal.surface_hover))
                            .flex()
                            .items_center()
                            .justify_between()
                            .cursor_pointer()
                            .on_click(cx.listener(move |this, _, window, cx| {
                                this.navigate_active_tab(&url, window, cx);
                            }))
                            .child(
                                div()
                                    .flex()
                                    .flex_col()
                                    .gap(px(2.0))
                                    .child(
                                        div()
                                            .text_sm()
                                            .font_weight(FontWeight::SEMIBOLD)
                                            .text_color(pal.text_primary)
                                            .child(bm.title.clone()),
                                    )
                                    .child(
                                        div()
                                            .text_xs()
                                            .text_color(pal.text_muted)
                                            .child(bm.url.clone()),
                                    ),
                            )
                            .child(
                                div()
                                    .id(SharedString::from(format!("bm-del-{bm_id}")))
                                    .px(px(8.0))
                                    .py(px(4.0))
                                    .rounded(px(7.0))
                                    .text_xs()
                                    .text_color(pal.burn_red)
                                    .hover(|s| s.bg(pal.burn_soft))
                                    .cursor_pointer()
                                    .on_click(cx.listener(move |this, _, _, cx| {
                                        cx.stop_propagation();
                                        this.persisted.bookmarks.retain(|b| b.id != bm_id);
                                        this.persist();
                                        cx.notify();
                                    }))
                                    .child("Remove"),
                            )
                    })),
            )
    }

    fn render_history_page(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .bg(pal.ntp_bg)
            .px(px(36.0))
            .py(px(24.0))
            .flex()
            .flex_col()
            .gap(px(14.0))
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .child(
                        div()
                            .text_2xl()
                            .font_weight(FontWeight::BOLD)
                            .text_color(pal.text_primary)
                            .child("Local Browsing History"),
                    )
                    .child(
                        div()
                            .id("clear-history-btn")
                            .px(px(12.0))
                            .py(px(6.0))
                            .rounded(px(9.0))
                            .bg(pal.burn_soft)
                            .text_xs()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(pal.burn_red)
                            .cursor_pointer()
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.persisted.history.clear();
                                this.persist();
                                this.show_toast("History cleared", cx);
                            }))
                            .child("Clear History"),
                    ),
            )
            .when(self.persisted.history.is_empty(), |el| {
                el.child(
                    div()
                        .p(px(20.0))
                        .rounded(px(12.0))
                        .bg(pal.ntp_surface)
                        .border_1()
                        .border_color(pal.border)
                        .text_sm()
                        .text_color(pal.text_muted)
                        .child("No local browsing history yet — your activity never leaves this device."),
                )
            })
            .child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(8.0))
                    .children(self.persisted.history.iter().take(15).map(|h| {
                        let hid = h.id;
                        let url = h.url.clone();
                        div()
                            .id(SharedString::from(format!("hist-row-{hid}")))
                            .p(px(12.0))
                            .rounded(px(12.0))
                            .bg(pal.ntp_surface)
                            .border_1()
                            .border_color(pal.border)
                            .hover(|s| s.bg(pal.surface_hover))
                            .flex()
                            .flex_col()
                            .gap(px(2.0))
                            .cursor_pointer()
                            .on_click(cx.listener(move |this, _, window, cx| {
                                this.navigate_active_tab(&url, window, cx);
                            }))
                            .child(
                                div()
                                    .text_sm()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(pal.text_primary)
                                    .child(h.title.clone()),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(pal.text_muted)
                                    .child(h.url.clone()),
                            )
                    })),
            )
    }

    fn render_downloads_page(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .bg(pal.ntp_bg)
            .px(px(36.0))
            .py(px(24.0))
            .flex()
            .flex_col()
            .gap(px(14.0))
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .child(
                        div()
                            .text_2xl()
                            .font_weight(FontWeight::BOLD)
                            .text_color(pal.text_primary)
                            .child("Downloads"),
                    )
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .gap(px(8.0))
                            .child(
                                div()
                                    .id("dl-open-folder-btn")
                                    .px(px(12.0))
                                    .py(px(6.0))
                                    .rounded(px(9.0))
                                    .bg(pal.ntp_surface)
                                    .border_1()
                                    .border_color(pal.border)
                                    .hover(|s| s.bg(pal.surface_hover))
                                    .flex()
                                    .items_center()
                                    .gap(px(6.0))
                                    .text_xs()
                                    .text_color(pal.text_primary)
                                    .cursor_pointer()
                                    .on_click(|_, _, _| open_downloads_folder_native())
                                    .child(lucide("icons/folder.svg", 13.0, pal.text_secondary))
                                    .child("Open Downloads Folder"),
                            )
                            .child(
                                div()
                                    .id("dl-clear-list-btn")
                                    .px(px(12.0))
                                    .py(px(6.0))
                                    .rounded(px(9.0))
                                    .bg(pal.burn_soft)
                                    .text_xs()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(pal.burn_red)
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, _, cx| {
                                        this.persisted.downloads.clear();
                                        if let Ok(mut list) = this.shared_downloads.lock() {
                                            list.clear();
                                        }
                                        this.persist();
                                        cx.notify();
                                    }))
                                    .child("Clear List"),
                            ),
                    ),
            )
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(8.0))
                    .child(
                        div()
                            .flex_1()
                            .h(px(36.0))
                            .px(px(12.0))
                            .rounded(px(10.0))
                            .bg(pal.ntp_surface)
                            .border_1()
                            .border_color(pal.border_strong)
                            .flex()
                            .items_center()
                            .text_color(pal.text_primary)
                            .child(Input::new(&self.download_url_input).appearance(false)),
                    )
                    .child(
                        div()
                            .id("dl-start-btn")
                            .px(px(14.0))
                            .h(px(36.0))
                            .rounded(px(10.0))
                            .bg(pal.accent)
                            .hover(|s| s.bg(pal.accent_hover))
                            .flex()
                            .items_center()
                            .text_xs()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(rgb(0xffffff))
                            .cursor_pointer()
                            .on_click(cx.listener(|this, _, window, cx| {
                                let url = this.download_url_input.read(cx).value().to_string();
                                this.start_manual_download(&url, window, cx);
                            }))
                            .child("Start Download"),
                    ),
            )
            .when(self.persisted.downloads.is_empty(), |el| {
                el.child(
                    div()
                        .p(px(20.0))
                        .rounded(px(12.0))
                        .bg(pal.ntp_surface)
                        .border_1()
                        .border_color(pal.border)
                        .text_sm()
                        .text_color(pal.text_muted)
                        .child("No downloads yet. Files saved from websites or pasted above will appear here."),
                )
            })
            .child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(8.0))
                    .children(self.persisted.downloads.iter().take(12).map(|dl| {
                        let path = dl.path.clone();
                        let status_text = match dl.status {
                            DownloadStatus::InProgress => {
                                format!("Downloading · {}", format_bytes(dl.bytes_received))
                            }
                            DownloadStatus::Completed => {
                                format!("Saved · {}", format_bytes(dl.bytes_received))
                            }
                            DownloadStatus::Removed => "Removed from disk".into(),
                            DownloadStatus::Failed => dl
                                .error
                                .clone()
                                .unwrap_or_else(|| "Download failed".into()),
                        };
                        let is_removed = dl.status == DownloadStatus::Removed;
                        let is_done = dl.status == DownloadStatus::Completed;

                        div()
                            .p(px(12.0))
                            .rounded(px(12.0))
                            .bg(pal.ntp_surface)
                            .border_1()
                            .border_color(pal.border)
                            .flex()
                            .items_center()
                            .justify_between()
                            .child(
                                div()
                                    .flex()
                                    .flex_col()
                                    .gap(px(2.0))
                                    .child(
                                        div()
                                            .text_sm()
                                            .font_weight(FontWeight::SEMIBOLD)
                                            .text_color(if is_removed {
                                                pal.text_muted
                                            } else {
                                                pal.text_primary
                                            })
                                            .child(dl.filename.clone()),
                                    )
                                    .child(
                                        div()
                                            .text_xs()
                                            .text_color(pal.text_muted)
                                            .child(status_text),
                                    ),
                            )
                            .when(is_done, |el| {
                                let dl_id = dl.id;
                                el.child(
                                    div()
                                        .id(SharedString::from(format!("dl-open-{dl_id}")))
                                        .px(px(10.0))
                                        .py(px(5.0))
                                        .rounded(px(8.0))
                                        .bg(pal.accent_soft)
                                        .text_xs()
                                        .font_weight(FontWeight::SEMIBOLD)
                                        .text_color(pal.accent_text)
                                        .cursor_pointer()
                                        .on_click(move |_, _, _| open_file_native(&path))
                                        .child("Open file"),
                                )
                            })
                    })),
            )
    }

    fn render_settings_page(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        let current_engine = self.persisted.search_engine;
        let current_sleep = self.persisted.sleep_minutes;
        let current_ai = self.persisted.ai_provider;

        div()
            .size_full()
            .bg(pal.ntp_bg)
            .px(px(36.0))
            .py(px(24.0))
            .flex()
            .flex_col()
            .gap(px(16.0))
            .child(
                div()
                    .flex()
                    .items_center()
                    .justify_between()
                    .child(
                        div()
                            .flex()
                            .flex_col()
                            .gap(px(2.0))
                            .child(
                                div()
                                    .text_2xl()
                                    .font_weight(FontWeight::BOLD)
                                    .text_color(pal.text_primary)
                                    .child("Omara Settings"),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .text_color(pal.text_muted)
                                    .child("Omara Private Browser v2.2.1 · 100% Rust + GPUI Native Engine"),
                            ),
                    )
                    .child(
                        div()
                            .id("settings-open-customize")
                            .px(px(12.0))
                            .py(px(7.0))
                            .rounded(px(9.0))
                            .bg(pal.accent)
                            .hover(|s| s.bg(pal.accent_hover))
                            .flex()
                            .items_center()
                            .gap(px(6.0))
                            .text_xs()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(rgb(0xffffff))
                            .cursor_pointer()
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.toggle_customize_panel(cx);
                            }))
                            .child(lucide("icons/palette.svg", 13.0, rgb(0xffffff).into()))
                            .child("Customize Appearance"),
                    ),
            )
            // Search Engine Picker
            .child(
                div()
                    .p(px(16.0))
                    .rounded(px(14.0))
                    .bg(pal.ntp_surface)
                    .border_1()
                    .border_color(pal.border)
                    .flex()
                    .flex_col()
                    .gap(px(10.0))
                    .child(
                        div()
                            .text_sm()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(pal.text_primary)
                            .child("Default Search Engine"),
                    )
                    .child(
                        div()
                            .flex()
                            .flex_wrap()
                            .gap(px(8.0))
                            .children(SearchEngine::ALL.iter().enumerate().map(|(i, eng)| {
                                let engine = *eng;
                                let selected = engine == current_engine;
                                div()
                                    .id(SharedString::from(format!("set-eng-{i}")))
                                    .px(px(12.0))
                                    .py(px(7.0))
                                    .rounded(px(9.0))
                                    .bg(if selected { pal.accent } else { pal.omnibox })
                                    .border_1()
                                    .border_color(if selected { pal.accent } else { pal.border })
                                    .text_xs()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(if selected {
                                        rgb(0xffffff).into()
                                    } else {
                                        pal.text_primary
                                    })
                                    .cursor_pointer()
                                    .on_click(cx.listener(move |this, _, _, cx| {
                                        this.persisted.search_engine = engine;
                                        this.persist();
                                        this.show_toast(
                                            format!("Default search set to {}", engine.label()),
                                            cx,
                                        );
                                    }))
                                    .child(engine.short_label())
                            })),
                    ),
            )
            // Smart Tab Sleeping Memory Saver
            .child(
                div()
                    .p(px(16.0))
                    .rounded(px(14.0))
                    .bg(pal.ntp_surface)
                    .border_1()
                    .border_color(pal.border)
                    .flex()
                    .flex_col()
                    .gap(px(10.0))
                    .child(
                        div()
                            .text_sm()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(pal.text_primary)
                            .child("Smart Tab Sleeping (Low-RAM Memory Saver)"),
                    )
                    .child(
                        div()
                            .flex()
                            .flex_wrap()
                            .gap(px(8.0))
                            .children(
                                [(1u64, "1 min"), (3, "3 min"), (5, "5 min"), (15, "15 min"), (0, "Off")]
                                    .into_iter()
                                    .map(|(mins, lbl)| {
                                        let selected = mins == current_sleep;
                                        div()
                                            .id(SharedString::from(format!("set-sleep-{mins}")))
                                            .px(px(12.0))
                                            .py(px(7.0))
                                            .rounded(px(9.0))
                                            .bg(if selected {
                                                pal.shield_soft
                                            } else {
                                                pal.omnibox
                                            })
                                            .border_1()
                                            .border_color(if selected {
                                                pal.shield_green
                                            } else {
                                                pal.border
                                            })
                                            .text_xs()
                                            .font_weight(FontWeight::SEMIBOLD)
                                            .text_color(if selected {
                                                pal.shield_green
                                            } else {
                                                pal.text_primary
                                            })
                                            .cursor_pointer()
                                            .on_click(cx.listener(move |this, _, _, cx| {
                                                this.persisted.sleep_minutes = mins;
                                                this.persist();
                                                cx.notify();
                                            }))
                                            .child(lbl)
                                    }),
                            ),
                    ),
            )
            // AI Side Panel Provider
            .child(
                div()
                    .p(px(16.0))
                    .rounded(px(14.0))
                    .bg(pal.ntp_surface)
                    .border_1()
                    .border_color(pal.border)
                    .flex()
                    .flex_col()
                    .gap(px(10.0))
                    .child(
                        div()
                            .text_sm()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(pal.text_primary)
                            .child("AI Side Panel Provider"),
                    )
                    .child(
                        div()
                            .flex()
                            .flex_wrap()
                            .gap(px(8.0))
                            .children(AiProvider::ALL.iter().enumerate().map(|(i, prov)| {
                                let p = *prov;
                                let selected = p == current_ai;
                                div()
                                    .id(SharedString::from(format!("set-ai-{i}")))
                                    .px(px(12.0))
                                    .py(px(7.0))
                                    .rounded(px(9.0))
                                    .bg(if selected { pal.accent } else { pal.omnibox })
                                    .border_1()
                                    .border_color(if selected { pal.accent } else { pal.border })
                                    .text_xs()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(if selected {
                                        rgb(0xffffff).into()
                                    } else {
                                        pal.text_primary
                                    })
                                    .cursor_pointer()
                                    .on_click(cx.listener(move |this, _, window, cx| {
                                        this.select_ai_provider(p, window, cx);
                                    }))
                                    .child(p.name())
                            })),
                    ),
            )
    }

    fn render_ai_side_panel(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        let current = self.persisted.ai_provider;

        div()
            .w(px(380.0))
            .h_full()
            .bg(pal.toolbar)
            .border_l_1()
            .border_color(pal.border_strong)
            .flex()
            .flex_col()
            .child(
                div()
                    .p(px(10.0))
                    .border_b_1()
                    .border_color(pal.border)
                    .flex()
                    .flex_col()
                    .gap(px(8.0))
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .justify_between()
                            .child(
                                div()
                                    .flex()
                                    .items_center()
                                    .gap(px(6.0))
                                    .child(lucide("icons/sparkles.svg", 14.0, pal.accent))
                                    .child(
                                        div()
                                            .text_xs()
                                            .font_weight(FontWeight::BOLD)
                                            .text_color(pal.text_primary)
                                            .child(current.name()),
                                    ),
                            )
                            .child(
                                div()
                                    .id("close-ai-panel-btn")
                                    .w(px(24.0))
                                    .h(px(24.0))
                                    .rounded(px(6.0))
                                    .hover(|s| s.bg(pal.toolbar_hover))
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, window, cx| {
                                        this.toggle_ai_panel(window, cx);
                                    }))
                                    .child(lucide("icons/x.svg", 13.0, pal.text_muted)),
                            ),
                    )
                    .child(
                        div()
                            .flex()
                            .flex_wrap()
                            .gap(px(4.0))
                            .children(AiProvider::ALL.iter().enumerate().map(|(i, prov)| {
                                let p = *prov;
                                let sel = p == current;
                                div()
                                    .id(SharedString::from(format!("ai-tab-{i}")))
                                    .px(px(8.0))
                                    .py(px(4.0))
                                    .rounded(px(7.0))
                                    .bg(if sel { pal.accent } else { pal.omnibox })
                                    .text_xs()
                                    .font_weight(FontWeight::MEDIUM)
                                    .text_color(if sel {
                                        rgb(0xffffff).into()
                                    } else {
                                        pal.text_secondary
                                    })
                                    .cursor_pointer()
                                    .on_click(cx.listener(move |this, _, window, cx| {
                                        this.select_ai_provider(p, window, cx);
                                    }))
                                    .child(p.name())
                            })),
                    ),
            )
            .child(div().flex_1().w_full().min_h_0().children(self.ai_webview.clone()))
    }

    // -------------------------------------------------------------------------
    // Floating Popovers (Suggestions, Shields, Downloads, Burn, Menu, Tab Search)
    // -------------------------------------------------------------------------
    fn render_popovers(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        let mut layer = div()
            .id("popover-backdrop")
            .absolute()
            .inset_0()
            .on_click(cx.listener(|this, _, _, cx| {
                this.active_popover = None;
                this.suggestions_open = false;
                this.sync_native_webview_visibility(cx);
                cx.notify();
            }));

        if self.suggestions_open && !self.suggestions.is_empty() {
            layer = layer.child(
                div()
                    .id("suggestions-card")
                    .on_click(|_, _, cx| cx.stop_propagation())
                    .absolute()
                    .top(px(6.0))
                    .left(px(150.0))
                    .w(px(520.0))
                    .max_w_full()
                    .rounded(px(14.0))
                    .bg(pal.ntp_surface)
                    .border_1()
                    .border_color(pal.border_strong)
                    .p(px(6.0))
                    .flex()
                    .flex_col()
                    .gap(px(2.0))
                    .children(self.suggestions.iter().enumerate().map(|(i, item)| {
                        let s = item.clone();
                        div()
                            .id(SharedString::from(format!("suggest-{i}")))
                            .px(px(10.0))
                            .py(px(7.0))
                            .rounded(px(8.0))
                            .hover(|st| st.bg(pal.surface_hover))
                            .flex()
                            .items_center()
                            .gap(px(8.0))
                            .text_xs()
                            .text_color(pal.text_primary)
                            .cursor_pointer()
                            .on_click(cx.listener(move |this, _, window, cx| {
                                cx.stop_propagation();
                                this.suggestions_open = false;
                                this.navigate_active_tab(&s, window, cx);
                            }))
                            .child(lucide("icons/search.svg", 13.0, pal.accent))
                            .child(item.clone())
                    })),
            );
        }

        match self.active_popover {
            Some(ActivePopover::TabSearch) => {
                layer = layer.child(
                    div()
                        .id("tab-search-pop")
                        .on_click(|_, _, cx| cx.stop_propagation())
                        .absolute()
                        .top(px(4.0))
                        .left(px(12.0))
                        .w(px(280.0))
                        .rounded(px(14.0))
                        .bg(pal.ntp_surface)
                        .border_1()
                        .border_color(pal.border_strong)
                        .p(px(10.0))
                        .flex()
                        .flex_col()
                        .gap(px(4.0))
                        .child(
                            div()
                                .px(px(6.0))
                                .pb(px(6.0))
                                .border_b_1()
                                .border_color(pal.border)
                                .text_xs()
                                .font_weight(FontWeight::BOLD)
                                .text_color(pal.text_primary)
                                .child(format!("Open Tabs ({})", self.tabs.len())),
                        )
                        .children(self.tabs.iter().map(|t| {
                            let tid = t.id;
                            let is_cur = tid == self.active_tab_id;
                            div()
                                .id(SharedString::from(format!("ts-item-{tid}")))
                                .px(px(8.0))
                                .py(px(6.0))
                                .rounded(px(8.0))
                                .bg(if is_cur { pal.accent_soft } else { rgba(0x00000000).into() })
                                .hover(|s| s.bg(pal.surface_hover))
                                .flex()
                                .items_center()
                                .gap(px(7.0))
                                .text_xs()
                                .text_color(pal.text_primary)
                                .cursor_pointer()
                                .on_click(cx.listener(move |this, _, window, cx| {
                                    cx.stop_propagation();
                                    this.select_tab(tid, window, cx);
                                }))
                                .child(lucide("icons/globe.svg", 13.0, pal.text_muted))
                                .child(t.title.clone())
                        })),
                );
            }
            Some(ActivePopover::Menu) => {
                let is_dark = self.persisted.theme == ThemeMode::WarmDark;
                layer = layer.child(
                    div()
                        .id("browser-menu-pop")
                        .on_click(|_, _, cx| cx.stop_propagation())
                        .absolute()
                        .top(px(6.0))
                        .right(px(14.0))
                        .w(px(230.0))
                        .rounded(px(14.0))
                        .bg(pal.ntp_surface)
                        .border_1()
                        .border_color(pal.border_strong)
                        .p(px(6.0))
                        .flex()
                        .flex_col()
                        .gap(px(2.0))
                        .child(self.menu_row("menu-newtab", "icons/plus.svg", "New Tab", pal, cx.listener(|this, _, window, cx| {
                            cx.stop_propagation();
                            this.open_new_tab(window, cx);
                        })))
                        .child(self.menu_row("menu-history", "icons/globe.svg", "History", pal, cx.listener(|this, _, window, cx| {
                            cx.stop_propagation();
                            this.open_internal_tab(TabKind::History, "History", "omara://history", window, cx);
                        })))
                        .child(self.menu_row("menu-bookmarks", "icons/star.svg", "Bookmarks", pal, cx.listener(|this, _, window, cx| {
                            cx.stop_propagation();
                            this.open_internal_tab(TabKind::Bookmarks, "Bookmarks", "omara://bookmarks", window, cx);
                        })))
                        .child(self.menu_row("menu-downloads", "icons/download.svg", "Downloads", pal, cx.listener(|this, _, window, cx| {
                            cx.stop_propagation();
                            this.open_internal_tab(TabKind::Downloads, "Downloads", "omara://downloads", window, cx);
                        })))
                        .child(self.menu_row("menu-shields", "icons/shield-check.svg", "Privacy Protection", pal, cx.listener(|this, _, window, cx| {
                            cx.stop_propagation();
                            this.open_internal_tab(TabKind::Shields, "Privacy Protection", "omara://shields", window, cx);
                        })))
                        .child(div().h(px(1.0)).my(px(4.0)).bg(pal.border))
                        .child(self.menu_row(
                            "menu-theme",
                            if is_dark { "icons/sun.svg" } else { "icons/moon.svg" },
                            if is_dark { "Switch to Light Mode" } else { "Switch to Dark Mode" },
                            pal,
                            cx.listener(|this, _, _, cx| {
                                cx.stop_propagation();
                                this.persisted.theme = match this.persisted.theme {
                                    ThemeMode::WarmDark => ThemeMode::WarmLight,
                                    ThemeMode::WarmLight => ThemeMode::WarmDark,
                                };
                                this.persist();
                                this.active_popover = None;
                                this.sync_native_webview_visibility(cx);
                                cx.notify();
                            }),
                        ))
                        .child(self.menu_row("menu-ram", "icons/zap.svg", "Sleep Idle Tabs (Trim RAM)", pal, cx.listener(|this, _, _, cx| {
                            cx.stop_propagation();
                            this.active_popover = None;
                            this.sleep_idle_tabs(true, cx);
                            this.sync_native_webview_visibility(cx);
                        })))
                        .child(self.menu_row("menu-settings", "icons/settings.svg", "Settings", pal, cx.listener(|this, _, window, cx| {
                            cx.stop_propagation();
                            this.open_internal_tab(TabKind::Settings, "Settings", "omara://settings", window, cx);
                        }))),
                );
            }
            Some(ActivePopover::Shields) => {
                let stats = &self.persisted.stats;
                let enabled = self.persisted.shields.enabled;
                layer = layer.child(
                    div()
                        .id("shields-pop")
                        .on_click(|_, _, cx| cx.stop_propagation())
                        .absolute()
                        .top(px(6.0))
                        .right(px(90.0))
                        .w(px(310.0))
                        .rounded(px(16.0))
                        .bg(pal.ntp_surface)
                        .border_1()
                        .border_color(pal.border_strong)
                        .p(px(16.0))
                        .flex()
                        .flex_col()
                        .gap(px(12.0))
                        .child(
                            div()
                                .flex()
                                .items_center()
                                .justify_between()
                                .child(
                                    div()
                                        .flex()
                                        .items_center()
                                        .gap(px(6.0))
                                        .child(lucide("icons/shield-check.svg", 16.0, pal.shield_green))
                                        .child(
                                            div()
                                                .text_sm()
                                                .font_weight(FontWeight::BOLD)
                                                .text_color(pal.text_primary)
                                                .child("Rust Shield Core"),
                                        ),
                                )
                                .child(
                                    div()
                                        .id("pop-shield-toggle")
                                        .px(px(10.0))
                                        .py(px(4.0))
                                        .rounded_full()
                                        .bg(if enabled { pal.shield_soft } else { pal.omnibox })
                                        .text_xs()
                                        .font_weight(FontWeight::BOLD)
                                        .text_color(if enabled {
                                            pal.shield_green
                                        } else {
                                            pal.text_muted
                                        })
                                        .cursor_pointer()
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            cx.stop_propagation();
                                            this.persisted.shields.enabled =
                                                !this.persisted.shields.enabled;
                                            this.shield_engine
                                                .update_preferences(&this.persisted.shields);
                                            this.persist();
                                            cx.notify();
                                        }))
                                        .child(if enabled { "ACTIVE" } else { "PAUSED" }),
                                ),
                        )
                        .child(
                            div()
                                .text_xs()
                                .text_color(pal.text_secondary)
                                .child(format!(
                                    "Ads blocked: {} · Trackers stopped: {} · Clean links: {}",
                                    stats.ads_blocked, stats.trackers_blocked, stats.utm_stripped
                                )),
                        )
                        .child(
                            div()
                                .id("pop-shield-all-btn")
                                .py(px(8.0))
                                .rounded(px(9.0))
                                .bg(pal.accent)
                                .hover(|s| s.bg(pal.accent_hover))
                                .flex()
                                .items_center()
                                .justify_center()
                                .text_xs()
                                .font_weight(FontWeight::SEMIBOLD)
                                .text_color(rgb(0xffffff))
                                .cursor_pointer()
                                .on_click(cx.listener(|this, _, window, cx| {
                                    cx.stop_propagation();
                                    this.open_internal_tab(
                                        TabKind::Shields,
                                        "Privacy Protection",
                                        "omara://shields",
                                        window,
                                        cx,
                                    );
                                }))
                                .child("All Privacy Settings"),
                        ),
                );
            }
            Some(ActivePopover::Vpn) => {
                let vpn = self.persisted.vpn.clone();
                let is_tunneled = vpn.enabled;
                let checking = self.vpn_checking;
                let ip_loading = self.live_ip_loading;
                let live_ip = self.live_ip.clone();
                let vpn_err = self.vpn_status_error.clone();
                let is_direct = !is_tunneled;
                let is_warp = is_tunneled
                    && vpn.host == "127.0.0.1"
                    && vpn.port == "40000"
                    && vpn.protocol == ProxyProtocol::Socks5;
                let is_tor = is_tunneled
                    && vpn.host == "127.0.0.1"
                    && vpn.port == "9050"
                    && vpn.protocol == ProxyProtocol::Socks5;

                let (ip_headline, ip_detail, ip_route) = if ip_loading {
                    (
                        "Checking live IP...".to_string(),
                        "Querying current exit node".to_string(),
                        String::new(),
                    )
                } else if let Some(info) = live_ip {
                    let loc = if info.city.is_empty() {
                        info.country.clone()
                    } else {
                        format!("{}, {}", info.city, info.country)
                    };
                    let detail = if info.isp.is_empty() {
                        loc
                    } else {
                        format!("{loc} · {}", info.isp)
                    };
                    let route = if info.via_proxy {
                        format!(
                            "Verified via {} {}:{}",
                            vpn.protocol.label(),
                            vpn.host,
                            vpn.port
                        )
                    } else {
                        "Direct / OS System VPN connection".to_string()
                    };
                    (info.ip, detail, route)
                } else {
                    (
                        "Not checked yet".to_string(),
                        "Click Verify to confirm your live public IP".to_string(),
                        String::new(),
                    )
                };

                layer = layer.child(
                    div()
                        .id("vpn-pop")
                        .on_click(|_, _, cx| cx.stop_propagation())
                        .absolute()
                        .top(px(6.0))
                        .right(px(90.0))
                        .w(px(360.0))
                        .rounded(px(16.0))
                        .bg(pal.ntp_surface)
                        .border_1()
                        .border_color(pal.border_strong)
                        .p(px(16.0))
                        .flex()
                        .flex_col()
                        .gap(px(12.0))
                        // Header
                        .child(
                            div()
                                .flex()
                                .items_center()
                                .justify_between()
                                .child(
                                    div()
                                        .flex()
                                        .items_center()
                                        .gap(px(7.0))
                                        .child(lucide(
                                            "icons/lock.svg",
                                            15.0,
                                            if is_tunneled {
                                                pal.shield_green
                                            } else {
                                                pal.text_secondary
                                            },
                                        ))
                                        .child(
                                            div()
                                                .text_sm()
                                                .font_weight(FontWeight::BOLD)
                                                .text_color(pal.text_primary)
                                                .child("Omara VPN & Proxy"),
                                        ),
                                )
                                .child(
                                    div()
                                        .flex()
                                        .items_center()
                                        .gap(px(6.0))
                                        .child(
                                            div()
                                                .px(px(8.0))
                                                .py(px(3.0))
                                                .rounded_full()
                                                .bg(if is_tunneled {
                                                    pal.shield_soft
                                                } else {
                                                    pal.omnibox
                                                })
                                                .text_xs()
                                                .font_weight(FontWeight::BOLD)
                                                .text_color(if is_tunneled {
                                                    pal.shield_green
                                                } else {
                                                    pal.text_muted
                                                })
                                                .child(if is_tunneled {
                                                    "TUNNELED"
                                                } else {
                                                    "DIRECT"
                                                }),
                                        )
                                        .child(
                                            div()
                                                .id("pop-vpn-close")
                                                .w(px(24.0))
                                                .h(px(24.0))
                                                .rounded(px(6.0))
                                                .hover(|s| s.bg(pal.surface_hover))
                                                .flex()
                                                .items_center()
                                                .justify_center()
                                                .cursor_pointer()
                                                .on_click(cx.listener(|this, _, _, cx| {
                                                    cx.stop_propagation();
                                                    this.active_popover = None;
                                                    this.sync_native_webview_visibility(cx);
                                                    cx.notify();
                                                }))
                                                .child(lucide("icons/x.svg", 13.0, pal.text_muted)),
                                        ),
                                ),
                        )
                        // Live Verified IP Card
                        .child(
                            div()
                                .p(px(11.0))
                                .rounded(px(12.0))
                                .bg(pal.omnibox)
                                .border_1()
                                .border_color(pal.border)
                                .flex()
                                .items_center()
                                .justify_between()
                                .gap(px(10.0))
                                .child(
                                    div()
                                        .flex_1()
                                        .min_w_0()
                                        .flex()
                                        .flex_col()
                                        .gap(px(2.0))
                                        .child(
                                            div()
                                                .text_xs()
                                                .font_weight(FontWeight::BOLD)
                                                .text_color(pal.text_primary)
                                                .child(ip_headline),
                                        )
                                        .child(
                                            div()
                                                .text_xs()
                                                .text_color(pal.text_secondary)
                                                .child(ip_detail),
                                        )
                                        .when(!ip_route.is_empty(), |el| {
                                            el.child(
                                                div()
                                                    .text_xs()
                                                    .text_color(if is_tunneled {
                                                        pal.shield_green
                                                    } else {
                                                        pal.text_muted
                                                    })
                                                    .child(ip_route),
                                            )
                                        }),
                                )
                                .child(
                                    div()
                                        .id("vpn-verify-ip-btn")
                                        .px(px(9.0))
                                        .py(px(6.0))
                                        .rounded(px(8.0))
                                        .bg(pal.ntp_surface)
                                        .border_1()
                                        .border_color(pal.border)
                                        .hover(|s| s.bg(pal.surface_hover))
                                        .flex()
                                        .items_center()
                                        .gap(px(4.0))
                                        .text_xs()
                                        .font_weight(FontWeight::SEMIBOLD)
                                        .text_color(pal.text_primary)
                                        .cursor_pointer()
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            cx.stop_propagation();
                                            this.refresh_live_ip(cx);
                                        }))
                                        .child(lucide("icons/rotate-cw.svg", 12.0, pal.text_secondary))
                                        .child("Verify"),
                                ),
                        )
                        // Quick Presets Row
                        .child(
                            div()
                                .flex()
                                .flex_col()
                                .gap(px(6.0))
                                .child(
                                    div()
                                        .text_xs()
                                        .font_weight(FontWeight::SEMIBOLD)
                                        .text_color(pal.text_muted)
                                        .child("QUICK TUNNEL PRESETS"),
                                )
                                .child(
                                    div()
                                        .flex()
                                        .items_center()
                                        .gap(px(6.0))
                                        .child(
                                            div()
                                                .id("vpn-preset-direct")
                                                .flex_1()
                                                .py(px(6.0))
                                                .px(px(6.0))
                                                .rounded(px(8.0))
                                                .bg(if is_direct {
                                                    pal.accent_soft
                                                } else {
                                                    pal.omnibox
                                                })
                                                .border_1()
                                                .border_color(if is_direct {
                                                    pal.accent
                                                } else {
                                                    pal.border
                                                })
                                                .hover(|s| s.bg(pal.surface_hover))
                                                .flex()
                                                .items_center()
                                                .justify_center()
                                                .text_xs()
                                                .font_weight(FontWeight::SEMIBOLD)
                                                .text_color(if is_direct {
                                                    pal.accent_text
                                                } else {
                                                    pal.text_primary
                                                })
                                                .cursor_pointer()
                                                .on_click(cx.listener(|this, _, _, cx| {
                                                    cx.stop_propagation();
                                                    this.disconnect_vpn(cx);
                                                }))
                                                .child("Direct / OS"),
                                        )
                                        .child(
                                            div()
                                                .id("vpn-preset-warp")
                                                .flex_1()
                                                .py(px(6.0))
                                                .px(px(6.0))
                                                .rounded(px(8.0))
                                                .bg(if is_warp {
                                                    pal.shield_soft
                                                } else {
                                                    pal.omnibox
                                                })
                                                .border_1()
                                                .border_color(if is_warp {
                                                    pal.shield_green
                                                } else {
                                                    pal.border
                                                })
                                                .hover(|s| s.bg(pal.surface_hover))
                                                .flex()
                                                .items_center()
                                                .justify_center()
                                                .text_xs()
                                                .font_weight(FontWeight::SEMIBOLD)
                                                .text_color(if is_warp {
                                                    pal.shield_green
                                                } else {
                                                    pal.text_primary
                                                })
                                                .cursor_pointer()
                                                .on_click(cx.listener(|this, _, window, cx| {
                                                    cx.stop_propagation();
                                                    this.apply_vpn_preset(
                                                        "Cloudflare WARP",
                                                        ProxyProtocol::Socks5,
                                                        "127.0.0.1",
                                                        "40000",
                                                        window,
                                                        cx,
                                                    );
                                                }))
                                                .child("WARP :40000"),
                                        )
                                        .child(
                                            div()
                                                .id("vpn-preset-tor")
                                                .flex_1()
                                                .py(px(6.0))
                                                .px(px(6.0))
                                                .rounded(px(8.0))
                                                .bg(if is_tor {
                                                    pal.shield_soft
                                                } else {
                                                    pal.omnibox
                                                })
                                                .border_1()
                                                .border_color(if is_tor {
                                                    pal.shield_green
                                                } else {
                                                    pal.border
                                                })
                                                .hover(|s| s.bg(pal.surface_hover))
                                                .flex()
                                                .items_center()
                                                .justify_center()
                                                .text_xs()
                                                .font_weight(FontWeight::SEMIBOLD)
                                                .text_color(if is_tor {
                                                    pal.shield_green
                                                } else {
                                                    pal.text_primary
                                                })
                                                .cursor_pointer()
                                                .on_click(cx.listener(|this, _, window, cx| {
                                                    cx.stop_propagation();
                                                    this.apply_vpn_preset(
                                                        "Tor Network",
                                                        ProxyProtocol::Socks5,
                                                        "127.0.0.1",
                                                        "9050",
                                                        window,
                                                        cx,
                                                    );
                                                }))
                                                .child("Tor :9050"),
                                        ),
                                ),
                        )
                        // Custom SOCKS5 / HTTP(S) Proxy Endpoint
                        .child(
                            div()
                                .flex()
                                .flex_col()
                                .gap(px(6.0))
                                .child(
                                    div()
                                        .flex()
                                        .items_center()
                                        .justify_between()
                                        .child(
                                            div()
                                                .text_xs()
                                                .font_weight(FontWeight::SEMIBOLD)
                                                .text_color(pal.text_muted)
                                                .child("CUSTOM SOCKS5 / HTTP TUNNEL"),
                                        )
                                        .child(
                                            div()
                                                .flex()
                                                .items_center()
                                                .gap(px(4.0))
                                                .child(
                                                    div()
                                                        .id("vpn-proto-socks5")
                                                        .px(px(7.0))
                                                        .py(px(2.0))
                                                        .rounded(px(6.0))
                                                        .bg(if vpn.protocol == ProxyProtocol::Socks5 {
                                                            pal.accent_soft
                                                        } else {
                                                            pal.omnibox
                                                        })
                                                        .text_xs()
                                                        .font_weight(FontWeight::SEMIBOLD)
                                                        .text_color(if vpn.protocol == ProxyProtocol::Socks5 {
                                                            pal.accent_text
                                                        } else {
                                                            pal.text_muted
                                                        })
                                                        .cursor_pointer()
                                                        .on_click(cx.listener(|this, _, _, cx| {
                                                            cx.stop_propagation();
                                                            this.persisted.vpn.protocol =
                                                                ProxyProtocol::Socks5;
                                                            this.persist();
                                                            cx.notify();
                                                        }))
                                                        .child("SOCKS5"),
                                                )
                                                .child(
                                                    div()
                                                        .id("vpn-proto-http")
                                                        .px(px(7.0))
                                                        .py(px(2.0))
                                                        .rounded(px(6.0))
                                                        .bg(if vpn.protocol == ProxyProtocol::Http {
                                                            pal.accent_soft
                                                        } else {
                                                            pal.omnibox
                                                        })
                                                        .text_xs()
                                                        .font_weight(FontWeight::SEMIBOLD)
                                                        .text_color(if vpn.protocol == ProxyProtocol::Http {
                                                            pal.accent_text
                                                        } else {
                                                            pal.text_muted
                                                        })
                                                        .cursor_pointer()
                                                        .on_click(cx.listener(|this, _, _, cx| {
                                                            cx.stop_propagation();
                                                            this.persisted.vpn.protocol =
                                                                ProxyProtocol::Http;
                                                            this.persist();
                                                            cx.notify();
                                                        }))
                                                        .child("HTTP(S)"),
                                                ),
                                        ),
                                )
                                .child(
                                    div()
                                        .flex()
                                        .items_center()
                                        .gap(px(6.0))
                                        .child(
                                            div()
                                                .flex_1()
                                                .min_w_0()
                                                .h(px(32.0))
                                                .px(px(9.0))
                                                .rounded(px(8.0))
                                                .bg(pal.omnibox)
                                                .border_1()
                                                .border_color(pal.border)
                                                .flex()
                                                .items_center()
                                                .text_color(pal.text_primary)
                                                .child(
                                                    Input::new(&self.vpn_host_input)
                                                        .appearance(false),
                                                ),
                                        )
                                        .child(
                                            div()
                                                .w(px(78.0))
                                                .h(px(32.0))
                                                .px(px(9.0))
                                                .rounded(px(8.0))
                                                .bg(pal.omnibox)
                                                .border_1()
                                                .border_color(pal.border)
                                                .flex()
                                                .items_center()
                                                .text_color(pal.text_primary)
                                                .child(
                                                    Input::new(&self.vpn_port_input)
                                                        .appearance(false),
                                                ),
                                        ),
                                ),
                        )
                        // Inline connection/reachability error
                        .when_some(vpn_err, |el, err| {
                            el.child(
                                div()
                                    .p(px(9.0))
                                    .rounded(px(9.0))
                                    .bg(pal.burn_soft)
                                    .text_xs()
                                    .text_color(pal.burn_red)
                                    .child(err),
                            )
                        })
                        // Connect / Disconnect CTAs
                        .child(
                            div()
                                .flex()
                                .items_center()
                                .gap(px(8.0))
                                .child(
                                    div()
                                        .id("vpn-connect-btn")
                                        .flex_1()
                                        .py(px(8.0))
                                        .rounded(px(9.0))
                                        .bg(pal.accent)
                                        .hover(|s| s.bg(pal.accent_hover))
                                        .flex()
                                        .items_center()
                                        .justify_center()
                                        .text_xs()
                                        .font_weight(FontWeight::BOLD)
                                        .text_color(rgb(0xffffff))
                                        .cursor_pointer()
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            cx.stop_propagation();
                                            if this.vpn_checking {
                                                return;
                                            }
                                            let host =
                                                this.vpn_host_input.read(cx).value().to_string();
                                            let port =
                                                this.vpn_port_input.read(cx).value().to_string();
                                            let next = VpnConfig {
                                                enabled: true,
                                                protocol: this.persisted.vpn.protocol,
                                                host,
                                                port,
                                                block_webrtc_leaks: this
                                                    .persisted
                                                    .vpn
                                                    .block_webrtc_leaks,
                                                preset_name: "Custom Proxy".into(),
                                            };
                                            this.connect_vpn_with_test(next, cx);
                                        }))
                                        .child(if checking {
                                            "Testing tunnel..."
                                        } else if is_tunneled {
                                            "Reconnect & Test"
                                        } else {
                                            "Connect & Test"
                                        }),
                                )
                                .when(is_tunneled, |el| {
                                    el.child(
                                        div()
                                            .id("vpn-disconnect-btn")
                                            .px(px(12.0))
                                            .py(px(8.0))
                                            .rounded(px(9.0))
                                            .bg(pal.omnibox)
                                            .border_1()
                                            .border_color(pal.border)
                                            .hover(|s| s.bg(pal.surface_hover))
                                            .text_xs()
                                            .font_weight(FontWeight::SEMIBOLD)
                                            .text_color(pal.text_primary)
                                            .cursor_pointer()
                                            .on_click(cx.listener(|this, _, _, cx| {
                                                cx.stop_propagation();
                                                this.disconnect_vpn(cx);
                                            }))
                                            .child("Disconnect"),
                                    )
                                }),
                        )
                        // WebRTC IP Leak Guard Toggle
                        .child(
                            div()
                                .pt(px(8.0))
                                .border_t_1()
                                .border_color(pal.border)
                                .flex()
                                .items_center()
                                .justify_between()
                                .child(
                                    div()
                                        .flex()
                                        .flex_col()
                                        .gap(px(1.0))
                                        .child(
                                            div()
                                                .text_xs()
                                                .font_weight(FontWeight::SEMIBOLD)
                                                .text_color(pal.text_primary)
                                                .child("WebRTC IP Leak Guard"),
                                        )
                                        .child(
                                            div()
                                                .text_xs()
                                                .text_color(pal.text_muted)
                                                .child("Forces relay-only ICE in tunneled tabs"),
                                        ),
                                )
                                .child(
                                    div()
                                        .id("vpn-webrtc-toggle")
                                        .px(px(10.0))
                                        .py(px(4.0))
                                        .rounded_full()
                                        .bg(if vpn.block_webrtc_leaks {
                                            pal.shield_soft
                                        } else {
                                            pal.omnibox
                                        })
                                        .text_xs()
                                        .font_weight(FontWeight::BOLD)
                                        .text_color(if vpn.block_webrtc_leaks {
                                            pal.shield_green
                                        } else {
                                            pal.text_muted
                                        })
                                        .cursor_pointer()
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            cx.stop_propagation();
                                            this.persisted.vpn.block_webrtc_leaks =
                                                !this.persisted.vpn.block_webrtc_leaks;
                                            this.persist();
                                            if this.persisted.vpn.enabled {
                                                this.pending_webview_rebuild = true;
                                            }
                                            cx.notify();
                                        }))
                                        .child(if vpn.block_webrtc_leaks {
                                            "ON"
                                        } else {
                                            "OFF"
                                        }),
                                ),
                        ),
                );
            }
            Some(ActivePopover::Downloads) => {
                layer = layer.child(
                    div()
                        .id("downloads-pop")
                        .on_click(|_, _, cx| cx.stop_propagation())
                        .absolute()
                        .top(px(6.0))
                        .right(px(60.0))
                        .w(px(344.0))
                        .rounded(px(16.0))
                        .bg(pal.ntp_surface)
                        .border_1()
                        .border_color(pal.border_strong)
                        .p(px(14.0))
                        .flex()
                        .flex_col()
                        .gap(px(10.0))
                        .child(
                            div()
                                .flex()
                                .items_center()
                                .justify_between()
                                .pb(px(8.0))
                                .border_b_1()
                                .border_color(pal.border)
                                .child(
                                    div()
                                        .text_sm()
                                        .font_weight(FontWeight::BOLD)
                                        .text_color(pal.text_primary)
                                        .child("Downloads"),
                                )
                                .child(
                                    div()
                                        .flex()
                                        .items_center()
                                        .gap(px(4.0))
                                        .child(
                                            div()
                                                .id("pop-dl-folder")
                                                .w(px(26.0))
                                                .h(px(26.0))
                                                .rounded(px(7.0))
                                                .hover(|s| s.bg(pal.surface_hover))
                                                .flex()
                                                .items_center()
                                                .justify_center()
                                                .cursor_pointer()
                                                .on_click(|_, _, cx| {
                                                    cx.stop_propagation();
                                                    open_downloads_folder_native();
                                                })
                                                .child(lucide(
                                                    "icons/folder.svg",
                                                    14.0,
                                                    pal.text_secondary,
                                                )),
                                        )
                                        .child(
                                            div()
                                                .id("pop-dl-close")
                                                .w(px(26.0))
                                                .h(px(26.0))
                                                .rounded(px(7.0))
                                                .hover(|s| s.bg(pal.surface_hover))
                                                .flex()
                                                .items_center()
                                                .justify_center()
                                                .cursor_pointer()
                                                .on_click(cx.listener(|this, _, _, cx| {
                                                    cx.stop_propagation();
                                                    this.active_popover = None;
                                                    this.sync_native_webview_visibility(cx);
                                                    cx.notify();
                                                }))
                                                .child(lucide("icons/x.svg", 14.0, pal.text_muted)),
                                        ),
                                ),
                        )
                        .when(self.persisted.downloads.is_empty(), |el| {
                            el.child(
                                div()
                                    .py(px(16.0))
                                    .text_xs()
                                    .text_color(pal.text_muted)
                                    .child("No recent downloads."),
                            )
                        })
                        .children(self.persisted.downloads.iter().take(5).map(|dl| {
                            let path = dl.path.clone();
                            let dl_id = dl.id;
                            let is_done = dl.status == DownloadStatus::Completed;
                            let is_removed = dl.status == DownloadStatus::Removed;
                            div()
                                .p(px(8.0))
                                .rounded(px(10.0))
                                .hover(|s| s.bg(pal.surface_hover))
                                .flex()
                                .flex_col()
                                .gap(px(3.0))
                                .child(
                                    div()
                                        .text_xs()
                                        .font_weight(FontWeight::SEMIBOLD)
                                        .text_color(if is_removed {
                                            pal.text_muted
                                        } else {
                                            pal.text_primary
                                        })
                                        .child(dl.filename.clone()),
                                )
                                .child(
                                    div()
                                        .flex()
                                        .items_center()
                                        .justify_between()
                                        .child(
                                            div()
                                                .text_xs()
                                                .text_color(pal.text_muted)
                                                .child(if is_removed {
                                                    "Removed".into()
                                                } else {
                                                    format_bytes(dl.bytes_received)
                                                }),
                                        )
                                        .when(is_done, |el| {
                                            el.child(
                                                div()
                                                    .id(SharedString::from(format!(
                                                        "pop-dl-open-{dl_id}"
                                                    )))
                                                    .text_xs()
                                                    .font_weight(FontWeight::SEMIBOLD)
                                                    .text_color(pal.accent_text)
                                                    .cursor_pointer()
                                                    .on_click(move |_, _, cx| {
                                                        cx.stop_propagation();
                                                        open_file_native(&path);
                                                    })
                                                    .child("Open file"),
                                            )
                                        }),
                                )
                        }))
                        .child(
                            div()
                                .id("pop-dl-see-more")
                                .pt(px(8.0))
                                .border_t_1()
                                .border_color(pal.border)
                                .text_xs()
                                .font_weight(FontWeight::SEMIBOLD)
                                .text_color(pal.accent_text)
                                .cursor_pointer()
                                .on_click(cx.listener(|this, _, window, cx| {
                                    cx.stop_propagation();
                                    this.open_internal_tab(
                                        TabKind::Downloads,
                                        "Downloads",
                                        "omara://downloads",
                                        window,
                                        cx,
                                    );
                                }))
                                .child("See more"),
                        ),
                );
            }
            Some(ActivePopover::BurnConfirm) => {
                let count = self.tabs.len();
                layer = layer.child(
                    div()
                        .id("burn-pop")
                        .on_click(|_, _, cx| cx.stop_propagation())
                        .absolute()
                        .top(px(6.0))
                        .right(px(140.0))
                        .w(px(300.0))
                        .rounded(px(16.0))
                        .bg(pal.ntp_surface)
                        .border_1()
                        .border_color(pal.border_strong)
                        .p(px(16.0))
                        .flex()
                        .flex_col()
                        .gap(px(12.0))
                        .child(
                            div()
                                .flex()
                                .items_center()
                                .gap(px(10.0))
                                .child(
                                    div()
                                        .w(px(32.0))
                                        .h(px(32.0))
                                        .rounded(px(9.0))
                                        .bg(pal.burn_soft)
                                        .flex()
                                        .items_center()
                                        .justify_center()
                                        .child(lucide("icons/flame.svg", 16.0, pal.burn_red)),
                                )
                                .child(
                                    div()
                                        .text_sm()
                                        .font_weight(FontWeight::BOLD)
                                        .text_color(pal.text_primary)
                                        .child("Burn tabs and data?"),
                                ),
                        )
                        .child(
                            div()
                                .text_xs()
                                .text_color(pal.text_secondary)
                                .child(format!(
                                    "Closes all {count} open {} and clears local history, downloads, and temporary caches.",
                                    if count == 1 { "tab" } else { "tabs" }
                                )),
                        )
                        .child(
                            div()
                                .flex()
                                .items_center()
                                .justify_end()
                                .gap(px(8.0))
                                .child(
                                    div()
                                        .id("burn-cancel-btn")
                                        .px(px(12.0))
                                        .py(px(6.0))
                                        .rounded(px(8.0))
                                        .hover(|s| s.bg(pal.surface_hover))
                                        .text_xs()
                                        .font_weight(FontWeight::MEDIUM)
                                        .text_color(pal.text_secondary)
                                        .cursor_pointer()
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            cx.stop_propagation();
                                            this.active_popover = None;
                                            this.sync_native_webview_visibility(cx);
                                            cx.notify();
                                        }))
                                        .child("Cancel"),
                                )
                                .child(
                                    div()
                                        .id("burn-confirm-btn")
                                        .px(px(14.0))
                                        .py(px(6.0))
                                        .rounded(px(8.0))
                                        .bg(pal.burn_red)
                                        .flex()
                                        .items_center()
                                        .gap(px(5.0))
                                        .text_xs()
                                        .font_weight(FontWeight::BOLD)
                                        .text_color(rgb(0xffffff))
                                        .cursor_pointer()
                                        .on_click(cx.listener(|this, _, window, cx| {
                                            cx.stop_propagation();
                                            this.start_burn_session(window, cx);
                                        }))
                                        .child(lucide("icons/flame.svg", 13.0, rgb(0xffffff).into()))
                                        .child("Burn"),
                                ),
                        ),
                );
            }
            None => {}
        }

        layer
    }

    fn menu_row(
        &self,
        id: &'static str,
        icon_path: &'static str,
        label: &'static str,
        pal: OmaraPalette,
        on_click: impl Fn(&gpui_kit::ClickEvent, &mut Window, &mut App) + 'static,
    ) -> impl IntoElement {
        div()
            .id(id)
            .px(px(10.0))
            .py(px(7.0))
            .rounded(px(8.0))
            .hover(|s| s.bg(pal.surface_hover))
            .flex()
            .items_center()
            .gap(px(9.0))
            .text_xs()
            .font_weight(FontWeight::MEDIUM)
            .text_color(pal.text_primary)
            .cursor_pointer()
            .on_click(on_click)
            .child(lucide(icon_path, 14.0, pal.text_secondary))
            .child(label)
    }
}

impl Render for OmaraBrowserView {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.rebuild_open_webviews_if_needed(window, cx);
        let pal = OmaraPalette::resolve(self.persisted.theme, self.persisted.color_theme);
        self.sync_native_webview_visibility(cx);

        let active_tab = self.active_tab().cloned();
        let active_wv = self.webviews.get(&self.active_tab_id).cloned();
        let show_overlay = self.active_popover.is_some()
            || (self.suggestions_open && !self.suggestions.is_empty());

        let burn_progress = self
            .burn_started_at
            .map(|t| (t.elapsed().as_secs_f32() / 1.15).clamp(0.0, 1.0));

        div()
            .track_focus(&self.focus_handle)
            .on_action(cx.listener(|this, _: &NewTab, window, cx| this.open_new_tab(window, cx)))
            .on_action(cx.listener(|this, _: &CloseTab, window, cx| {
                let id = this.active_tab_id;
                this.close_tab(id, window, cx);
            }))
            .on_action(cx.listener(|this, _: &FocusOmnibox, window, cx| {
                this.omnibox_input
                    .update(cx, |inp, cx| inp.focus(window, cx));
            }))
            .on_action(cx.listener(|this, _: &ReloadPage, _, cx| this.reload_active(cx)))
            .on_action(cx.listener(|this, _: &OpenDownloads, window, cx| {
                this.open_internal_tab(
                    TabKind::Downloads,
                    "Downloads",
                    "omara://downloads",
                    window,
                    cx,
                );
            }))
            .on_action(cx.listener(|this, _: &OpenHistory, window, cx| {
                this.open_internal_tab(TabKind::History, "History", "omara://history", window, cx);
            }))
            .on_action(cx.listener(|this, _: &OpenSettings, window, cx| {
                this.open_internal_tab(
                    TabKind::Settings,
                    "Settings",
                    "omara://settings",
                    window,
                    cx,
                );
            }))
            .on_action(cx.listener(|this, _: &ZoomIn, _, cx| this.adjust_zoom(10, false, cx)))
            .on_action(cx.listener(|this, _: &ZoomOut, _, cx| this.adjust_zoom(-10, false, cx)))
            .on_action(cx.listener(|this, _: &ZoomReset, _, cx| this.adjust_zoom(0, true, cx)))
            .on_action(cx.listener(|this, _: &DismissOverlay, _, cx| {
                this.active_popover = None;
                this.dismiss_suggestions();
                this.sync_native_webview_visibility(cx);
                cx.notify();
            }))
            .size_full()
            .bg(pal.toolbar)
            .flex()
            .flex_col()
            // 1. Warm Sand Tab Strip
            .child(self.render_tab_bar(pal, cx))
            // 2. Clean Main Navigation Toolbar
            .child(self.render_toolbar(pal, cx))
            // 3. Favorites / Bookmarks Bar
            .when(self.persisted.show_bookmarks_bar, |el| {
                el.child(self.render_bookmarks_bar(pal, cx))
            })
            // 4. Main Viewport + Optional Docked AI / Customize Side Panel + Overlays
            .child(
                div()
                    .relative()
                    .flex_1()
                    .w_full()
                    .min_h_0()
                    .flex()
                    .child(
                        div()
                            .relative()
                            .flex_1()
                            .h_full()
                            .min_w_0()
                            .children(match active_tab.as_ref().map(|t| t.kind) {
                                Some(TabKind::WebPage) => {
                                    if let Some(wv) = active_wv {
                                        vec![wv.into_any_element()]
                                    } else {
                                        let retry_url = active_tab
                                            .as_ref()
                                            .map(|t| t.url.clone())
                                            .unwrap_or_default();
                                        let fallback_url = retry_url.clone();
                                        let has_err = self.webview_error.is_some();
                                        let err = self.webview_error.clone().unwrap_or_else(|| {
                                            "Initializing native OS WebView...".into()
                                        });
                                        vec![div()
                                            .size_full()
                                            .bg(pal.ntp_bg)
                                            .flex()
                                            .flex_col()
                                            .items_center()
                                            .justify_center()
                                            .gap(px(12.0))
                                            .px(px(28.0))
                                            .child(
                                                div()
                                                    .max_w(px(520.0))
                                                    .p(px(20.0))
                                                    .rounded(px(14.0))
                                                    .bg(pal.ntp_surface)
                                                    .border_1()
                                                    .border_color(pal.border_strong)
                                                    .flex()
                                                    .flex_col()
                                                    .gap(px(10.0))
                                                    .child(
                                                        div()
                                                            .text_sm()
                                                            .font_weight(FontWeight::BOLD)
                                                            .text_color(pal.text_primary)
                                                            .child(if has_err {
                                                                "Could not open page in native WebView"
                                                            } else {
                                                                "Loading page..."
                                                            }),
                                                    )
                                                    .child(
                                                        div()
                                                            .text_xs()
                                                            .text_color(pal.text_secondary)
                                                            .child(err),
                                                    )
                                                    .when(has_err, |el| {
                                                        el.child(
                                                            div()
                                                                .flex()
                                                                .items_center()
                                                                .gap(px(8.0))
                                                                .pt(px(4.0))
                                                                .child(
                                                                    div()
                                                                        .id("webview-retry-btn")
                                                                        .px(px(12.0))
                                                                        .py(px(7.0))
                                                                        .rounded(px(8.0))
                                                                        .bg(pal.accent)
                                                                        .hover(|s| s.bg(pal.accent_hover))
                                                                        .text_xs()
                                                                        .font_weight(FontWeight::SEMIBOLD)
                                                                        .text_color(rgb(0xffffff))
                                                                        .cursor_pointer()
                                                                        .on_click(cx.listener(
                                                                            move |this, _, window, cx| {
                                                                                let tid = this.active_tab_id;
                                                                                this.webviews.remove(&tid);
                                                                                this.ensure_tab_webview(
                                                                                    tid,
                                                                                    &retry_url,
                                                                                    window,
                                                                                    cx,
                                                                                );
                                                                                this.sync_native_webview_visibility(cx);
                                                                                cx.notify();
                                                                            },
                                                                        ))
                                                                        .child("Retry"),
                                                                )
                                                                .child(
                                                                    div()
                                                                        .id("webview-open-external-btn")
                                                                        .px(px(12.0))
                                                                        .py(px(7.0))
                                                                        .rounded(px(8.0))
                                                                        .bg(pal.omnibox)
                                                                        .border_1()
                                                                        .border_color(pal.border)
                                                                        .hover(|s| s.bg(pal.surface_hover))
                                                                        .text_xs()
                                                                        .font_weight(FontWeight::SEMIBOLD)
                                                                        .text_color(pal.text_primary)
                                                                        .cursor_pointer()
                                                                        .on_click(move |_, _, _| {
                                                                            open_file_native(&fallback_url);
                                                                        })
                                                                        .child("Open in System Browser"),
                                                                ),
                                                        )
                                                    }),
                                            )
                                            .into_any_element()]
                                    }
                                }
                                Some(TabKind::SearchResults) => {
                                    vec![self
                                        .render_search_results_page(
                                            active_tab.as_ref().unwrap(),
                                            pal,
                                            cx,
                                        )
                                        .into_any_element()]
                                }
                                Some(TabKind::Shields) => {
                                    vec![self.render_shields_page(pal, cx).into_any_element()]
                                }
                                Some(TabKind::Bookmarks) => {
                                    vec![self.render_bookmarks_page(pal, cx).into_any_element()]
                                }
                                Some(TabKind::History) => {
                                    vec![self.render_history_page(pal, cx).into_any_element()]
                                }
                                Some(TabKind::Downloads) => {
                                    vec![self.render_downloads_page(pal, cx).into_any_element()]
                                }
                                Some(TabKind::Settings) => {
                                    vec![self.render_settings_page(pal, cx).into_any_element()]
                                }
                                _ => {
                                    vec![self.render_new_tab_page(pal, cx).into_any_element()]
                                }
                            })
                            .when(!self.hover_url.is_empty() && !show_overlay, |el| {
                                el.child(
                                    div()
                                        .absolute()
                                        .left(px(8.0))
                                        .bottom(px(8.0))
                                        .max_w(px(460.0))
                                        .px(px(10.0))
                                        .py(px(4.0))
                                        .rounded(px(7.0))
                                        .bg(pal.ntp_surface)
                                        .border_1()
                                        .border_color(pal.border_strong)
                                        .text_xs()
                                        .text_color(pal.text_secondary)
                                        .child(self.hover_url.clone()),
                                )
                            }),
                    )
                    .when(self.ai_panel_open && !self.customize_panel_open, |el| {
                        el.child(self.render_ai_side_panel(pal, cx))
                    })
                    .when(self.customize_panel_open, |el| {
                        el.child(self.render_customize_panel(pal, cx))
                    })
                    .when(show_overlay, |el| el.child(self.render_popovers(pal, cx)))
                    .when_some(burn_progress, |el, prog| {
                        el.child(render_burn_overlay(prog))
                    })
                    .when_some(self.toast_message.as_ref(), |el, (msg, _)| {
                        el.child(
                            div()
                                .absolute()
                                .bottom(px(16.0))
                                .left_0()
                                .right_0()
                                .flex()
                                .justify_center()
                                .child(
                                    div()
                                        .px(px(16.0))
                                        .py(px(8.0))
                                        .rounded_full()
                                        .bg(pal.ntp_surface)
                                        .border_1()
                                        .border_color(pal.border_strong)
                                        .text_xs()
                                        .font_weight(FontWeight::MEDIUM)
                                        .text_color(pal.text_primary)
                                        .child(msg.clone()),
                                ),
                        )
                    }),
            )
    }
}
