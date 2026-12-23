use crate::burn::render_burn_overlay;
use crate::downloads::{
    format_bytes, looks_like_download_url, open_downloads_folder_native, open_file_native,
    refresh_download_existence, spawn_background_download,
};
use crate::search::{fetch_suggestions, resolve_omnibox_input, run_omara_search, OmniboxResolution};
use crate::shield::NativeShieldEngine;
use crate::state::{
    clear_webview_profile_dir, load_state, save_state, AiProvider, Bookmark, BrowserTab,
    DownloadItem, DownloadStatus, HistoryEntry, PersistedState, SearchEngine, SearchResultItem,
    TabKind, ThemeMode,
};
use crate::theme::OmaraPalette;
use crate::webview_host::{create_tab_webview, SwipeDirection, WebViewEvent};
use chrono::Utc;
use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::prelude::FluentBuilder as _;
use gpui_kit::{
    actions, div, px, rgba, App, AppContext as _, Context, Entity, FocusHandle, Focusable,
    FontWeight, InteractiveElement, IntoElement, KeyBinding, ParentElement as _, Render,
    SharedString, StatefulInteractiveElement as _, Styled as _, Subscription, Window,
};
use gpui_webview::WebView;
use std::collections::HashMap;
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ActivePopover {
    Shields,
    Downloads,
    BurnConfirm,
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
}

pub struct OmaraBrowserView {
    focus_handle: FocusHandle,
    persisted: PersistedState,
    shield_engine: NativeShieldEngine,
    tabs: Vec<BrowserTab>,
    active_tab_id: u64,
    next_id: u64,

    // Native OS WebViews keyed by tab_id (only created when a tab visits a live URL;
    // dropped on tab close, Burn, or Smart Tab Sleep to free OS RAM!)
    webviews: HashMap<u64, Entity<WebView>>,
    // Docked AI Side Panel native WebView
    ai_panel_open: bool,
    ai_webview: Option<Entity<WebView>>,

    // Input entities
    omnibox_input: Entity<InputState>,
    newtab_search_input: Entity<InputState>,
    custom_domain_input: Entity<InputState>,
    download_url_input: Entity<InputState>,
    _subscriptions: Vec<Subscription>,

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

        let omnibox_input = cx.new(|cx| {
            InputState::new(window, cx)
                .placeholder("Search privately or enter website address (YouTube, Wikipedia...)")
        });
        let newtab_search_input = cx.new(|cx| {
            InputState::new(window, cx)
                .placeholder("Search the web privately with Omara...")
        });
        let custom_domain_input = cx.new(|cx| {
            InputState::new(window, cx).placeholder("Add domain to block (e.g. ads.example.com)")
        });
        let download_url_input = cx.new(|cx| {
            InputState::new(window, cx).placeholder("Paste direct file URL to download privately...")
        });

        let mut subscriptions = Vec::new();

        // Omnibox events (live suggestions + Enter navigation)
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
                    this.suggestions_open = false;
                    this.active_popover = None;
                    this.navigate_active_tab(&val, window, cx);
                }
                InputEvent::Focus => {
                    let val = input.read(cx).value().to_string();
                    if val.trim().len() >= 2 && !val.starts_with("omara://") {
                        this.suggestions_open = !this.suggestions.is_empty();
                    }
                    cx.notify();
                }
                InputEvent::Blur => {
                    cx.notify();
                }
            },
        ));

        // New Tab search box events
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
                    this.suggestions_open = false;
                    this.navigate_active_tab(&val, window, cx);
                }
                _ => {}
            },
        ));

        // Custom block domain input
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

        // Direct download URL input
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

        // Background tick loop (16ms during Burn animation, 120ms idle) to drain WebView IPC,
        // search results, download progress, and Smart Tab Sleeping cleanly at 120 FPS.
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
            persisted,
            shield_engine,
            tabs: vec![initial_tab],
            active_tab_id: 1,
            next_id: 100,
            webviews: HashMap::new(),
            ai_panel_open: false,
            ai_webview: None,
            omnibox_input,
            newtab_search_input,
            custom_domain_input,
            download_url_input,
            _subscriptions: subscriptions,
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

    fn request_suggestions(&mut self, query: String) {
        let trimmed = query.trim().to_string();
        if trimmed.len() < 2
            || trimmed.starts_with("http://")
            || trimmed.starts_with("https://")
            || trimmed.starts_with("omara://")
        {
            self.suggestions.clear();
            self.suggestions_open = false;
            return;
        }
        self.suggestion_gen += 1;
        let gen = self.suggestion_gen;
        let tx = self.bg_tx.clone();
        std::thread::spawn(move || {
            let items = fetch_suggestions(&trimmed);
            let _ = tx.send(BackgroundMsg::Suggestions {
                generation: gen,
                items,
            });
        });
    }

    fn sync_native_webview_visibility(&self, cx: &App) {
        let overlay_blocking = self.active_popover.is_some()
            || self.suggestions_open
            || self.burn_started_at.is_some();

        let active_is_web = self
            .active_tab()
            .map(|t| t.kind == TabKind::WebPage && !t.sleeping)
            .unwrap_or(false);

        for (tab_id, wv) in &self.webviews {
            let should_show = !overlay_blocking && active_is_web && *tab_id == self.active_tab_id;
            let _ = wv.read(cx).set_visible(should_show);
        }

        if let Some(ai_wv) = &self.ai_webview {
            let show_ai = self.ai_panel_open && !overlay_blocking;
            let _ = ai_wv.read(cx).set_visible(show_ai);
        }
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

        match create_tab_webview(
            tab_id,
            url,
            self.shield_engine.clone(),
            &self.persisted.shields,
            self.wv_tx.clone(),
            window,
            cx,
        ) {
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
        self.suggestions_open = false;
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
        self.suggestions_open = false;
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
        self.suggestions_open = false;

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
        self.suggestions_open = false;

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
                    "omara://shields" => (TabKind::Shields, "Rust Shield Core"),
                    "omara://history" => (TabKind::History, "History"),
                    "omara://bookmarks" => (TabKind::Bookmarks, "Bookmarks"),
                    "omara://downloads" => (TabKind::Downloads, "Downloads"),
                    "omara://settings" => (TabKind::Settings, "Settings"),
                    _ => (TabKind::NewTab, "New Tab"),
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
            OmniboxResolution::WebUrl(url) => {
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
            tab.title = format!("{query} — Omara Search");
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
        std::thread::spawn(move || {
            let result = run_omara_search(&query);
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
        }
    }

    fn toggle_ai_panel(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.ai_panel_open = !self.ai_panel_open;
        self.active_popover = None;
        if self.ai_panel_open && self.ai_webview.is_none() {
            let url = self.persisted.ai_provider.url();
            if let Ok(wv) = create_tab_webview(
                u64::MAX,
                url,
                self.shield_engine.clone(),
                &self.persisted.shields,
                self.wv_tx.clone(),
                window,
                cx,
            ) {
                self.ai_webview = Some(wv);
            }
        }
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
            if let Ok(wv) = create_tab_webview(
                u64::MAX,
                provider.url(),
                self.shield_engine.clone(),
                &self.persisted.shields,
                self.wv_tx.clone(),
                window,
                cx,
            ) {
                self.ai_webview = Some(wv);
            }
        }
        self.sync_native_webview_visibility(cx);
        cx.notify();
    }

    fn start_burn_session(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.active_popover = None;
        self.suggestions_open = false;
        self.burn_started_at = Some(Instant::now());

        // Immediately hide & destroy all live OS WebViews to free RAM instantly
        for (_, wv) in self.webviews.drain() {
            let _ = wv.read(cx).set_visible(false);
        }
        if let Some(ai_wv) = self.ai_webview.take() {
            let _ = ai_wv.read(cx).set_visible(false);
        }
        self.ai_panel_open = false;

        // Wipe local browsing session history & profile caches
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
        let item =
            spawn_background_download(id, trimmed.to_string(), self.shared_downloads.clone());
        self.persisted.downloads.insert(0, item.clone());
        self.persist();
        self.download_url_input
            .update(cx, |inp, cx| inp.set_value("", window, cx));
        self.active_popover = Some(ActivePopover::Downloads);
        self.sync_native_webview_visibility(cx);
        self.show_toast(format!("Downloading {}...", item.filename), cx);
    }

    fn poll_async_events(&mut self, cx: &mut Context<Self>) {
        let mut changed = false;

        // 1. Drain Burn animation clock
        if let Some(started) = self.burn_started_at {
            if started.elapsed().as_secs_f32() >= 1.18 {
                self.burn_started_at = None;
                self.show_toast("Session burned — all tabs & caches cleared", cx);
            }
            changed = true;
        }

        // 2. Expire toast
        if let Some((_, ts)) = &self.toast_message {
            if ts.elapsed() > Duration::from_secs(3) {
                self.toast_message = None;
                changed = true;
            }
        }

        // 3. Drain WebView IPC & navigation events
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
                    // Queue opening on next interaction or load in a fresh tab slot
                    let id = self.alloc_id();
                    let mut tab = BrowserTab::web(id, url);
                    tab.sleeping = true; // wakes immediately when selected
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
                WebViewEvent::ShieldRedirect {
                    tab_id,
                    url,
                    utm_stripped,
                    https_upgraded,
                } => {
                    if utm_stripped {
                        self.persisted.stats.utm_stripped += 1;
                    }
                    if https_upgraded {
                        self.persisted.stats.https_upgrades += 1;
                    }
                    self.persist();
                    if let Some(wv) = self.webviews.get(&tab_id) {
                        let _ = wv.read(cx).raw().load_url(&url);
                    }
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

        // 4. Sync streaming download state
        if let Ok(mut list) = self.shared_downloads.lock() {
            refresh_download_existence(&mut list);
            if list.len() != self.persisted.downloads.len()
                || list.iter().zip(self.persisted.downloads.iter()).any(|(a, b)| {
                    a.bytes_received != b.bytes_received || a.status != b.status
                })
            {
                self.persisted.downloads = list.clone();
                self.persist();
                changed = true;
            }
        }

        // 5. Drain background search & suggestions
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
            }
        }

        // 6. Periodic Smart Tab Sleeping check (every 15 seconds)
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

    fn render_tab_bar(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        let sleeping_count = self.sleeping_tab_count();
        let active_id = self.active_tab_id;
        let theme_label = if self.persisted.theme == ThemeMode::WarmDark {
            "☀ Light"
        } else {
            "☾ Dark"
        };

        div()
            .h(px(40.0))
            .w_full()
            .bg(pal.tabbar_bg)
            .border_b_1()
            .border_color(pal.border)
            .px(px(10.0))
            .flex()
            .items_center()
            .justify_between()
            .gap(px(8.0))
            // Left: Brand monogram + Tabs + New Tab button
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .flex()
                    .items_center()
                    .gap(px(5.0))
                    .overflow_hidden()
                    // Omara Pangolin emblem
                    .child(
                        div()
                            .id("omara-brand-badge")
                            .px(px(9.0))
                            .h(px(26.0))
                            .rounded(px(8.0))
                            .bg(pal.accent_soft)
                            .border_1()
                            .border_color(pal.border)
                            .flex()
                            .items_center()
                            .gap(px(5.0))
                            .cursor_pointer()
                            .on_click(cx.listener(|this, _, window, cx| {
                                this.open_internal_tab(
                                    TabKind::NewTab,
                                    "New Tab",
                                    "omara://newtab",
                                    window,
                                    cx,
                                );
                            }))
                            .child(
                                div()
                                    .w(px(8.0))
                                    .h(px(8.0))
                                    .rounded_full()
                                    .bg(pal.accent),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .font_weight(FontWeight::BOLD)
                                    .text_color(pal.text_primary)
                                    .child("Omara"),
                            ),
                    )
                    // Tab pills
                    .children(self.tabs.iter().map(|tab| {
                        let tab_id = tab.id;
                        let is_active = tab_id == active_id;
                        let mut label = tab.title.clone();
                        if label.chars().count() > 22 {
                            label = format!("{}…", label.chars().take(21).collect::<String>());
                        }
                        if tab.sleeping {
                            label = format!("💤 {label}");
                        }

                        div()
                            .id(SharedString::from(format!("tab-{tab_id}")))
                            .h(px(30.0))
                            .max_w(px(195.0))
                            .px(px(10.0))
                            .rounded(px(9.0))
                            .bg(if is_active {
                                pal.toolbar_bg
                            } else {
                                rgba(0x00000000).into()
                            })
                            .border_1()
                            .border_color(if is_active {
                                pal.border_strong
                            } else {
                                rgba(0x00000000).into()
                            })
                            .hover(|s| s.bg(if is_active { pal.toolbar_bg } else { pal.surface_hover }))
                            .flex()
                            .items_center()
                            .gap(px(6.0))
                            .cursor_pointer()
                            .on_click(cx.listener(move |this, _, window, cx| {
                                this.select_tab(tab_id, window, cx);
                            }))
                            .when(tab.is_loading, |el| {
                                el.child(
                                    div()
                                        .w(px(6.0))
                                        .h(px(6.0))
                                        .rounded_full()
                                        .bg(pal.accent),
                                )
                            })
                            .child(
                                div()
                                    .text_xs()
                                    .font_weight(if is_active {
                                        FontWeight::SEMIBOLD
                                    } else {
                                        FontWeight::NORMAL
                                    })
                                    .text_color(if is_active {
                                        pal.text_primary
                                    } else {
                                        pal.text_secondary
                                    })
                                    .child(label),
                            )
                            .child(
                                div()
                                    .id(SharedString::from(format!("close-tab-{tab_id}")))
                                    .w(px(18.0))
                                    .h(px(18.0))
                                    .rounded(px(5.0))
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .text_xs()
                                    .text_color(pal.text_muted)
                                    .hover(|s| s.bg(pal.surface_active).text_color(pal.text_primary))
                                    .cursor_pointer()
                                    .on_click(cx.listener(move |this, _, window, cx| {
                                        cx.stop_propagation();
                                        this.close_tab(tab_id, window, cx);
                                    }))
                                    .child("×"),
                            )
                    }))
                    // New Tab (+) button
                    .child(
                        div()
                            .id("new-tab-btn")
                            .w(px(28.0))
                            .h(px(28.0))
                            .rounded(px(8.0))
                            .flex()
                            .items_center()
                            .justify_center()
                            .text_sm()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(pal.text_secondary)
                            .hover(|s| s.bg(pal.surface_hover).text_color(pal.text_primary))
                            .cursor_pointer()
                            .on_click(cx.listener(|this, _, window, cx| {
                                this.open_new_tab(window, cx);
                            }))
                            .child("+"),
                    ),
            )
            // Right: Rust GPU Memory Saver pill + Theme toggle
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(6.0))
                    .child(
                        div()
                            .id("memory-saver-pill")
                            .px(px(9.0))
                            .h(px(26.0))
                            .rounded(px(8.0))
                            .bg(pal.shield_soft)
                            .border_1()
                            .border_color(pal.border)
                            .flex()
                            .items_center()
                            .gap(px(5.0))
                            .cursor_pointer()
                            .hover(|s| s.bg(pal.surface_hover))
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.sleep_idle_tabs(true, cx);
                            }))
                            .child(
                                div()
                                    .w(px(6.0))
                                    .h(px(6.0))
                                    .rounded_full()
                                    .bg(pal.shield_green),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .font_weight(FontWeight::MEDIUM)
                                    .text_color(pal.shield_green)
                                    .child(if sleeping_count > 0 {
                                        format!("Rust GPUI · {sleeping_count} asleep")
                                    } else {
                                        "Rust GPUI · Trim RAM".into()
                                    }),
                            ),
                    )
                    .child(
                        div()
                            .id("theme-toggle-btn")
                            .px(px(9.0))
                            .h(px(26.0))
                            .rounded(px(8.0))
                            .bg(pal.surface_bg)
                            .border_1()
                            .border_color(pal.border)
                            .flex()
                            .items_center()
                            .text_xs()
                            .text_color(pal.text_secondary)
                            .hover(|s| s.bg(pal.surface_hover).text_color(pal.text_primary))
                            .cursor_pointer()
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.persisted.theme = match this.persisted.theme {
                                    ThemeMode::WarmDark => ThemeMode::WarmLight,
                                    ThemeMode::WarmLight => ThemeMode::WarmDark,
                                };
                                this.persist();
                                cx.notify();
                            }))
                            .child(theme_label),
                    ),
            )
    }

    fn render_toolbar(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        let active_tab = self.active_tab();
        let active_url = active_tab.map(|t| t.url.clone()).unwrap_or_default();
        let active_zoom = active_tab.map(|t| t.zoom_percent).unwrap_or(100);
        let is_bookmarked = self.persisted.bookmarks.iter().any(|b| b.url == active_url);
        let total_blocked =
            self.persisted.stats.ads_blocked + self.persisted.stats.trackers_blocked;
        let active_dl_count = self
            .persisted
            .downloads
            .iter()
            .filter(|d| d.status == DownloadStatus::InProgress)
            .count();
        let shields_on = self.persisted.shields.enabled;

        div()
            .h(px(48.0))
            .w_full()
            .bg(pal.toolbar_bg)
            .border_b_1()
            .border_color(pal.border)
            .px(px(10.0))
            .flex()
            .items_center()
            .gap(px(6.0))
            // Nav controls: Back / Forward / Reload / Home
            .child(self.toolbar_icon_btn("nav-back", "←", pal, cx.listener(|this, _, _, cx| {
                this.go_back(cx);
            })))
            .child(self.toolbar_icon_btn("nav-fwd", "→", pal, cx.listener(|this, _, _, cx| {
                this.go_forward(cx);
            })))
            .child(self.toolbar_icon_btn("nav-reload", "↻", pal, cx.listener(|this, _, _, cx| {
                this.reload_active(cx);
            })))
            .child(self.toolbar_icon_btn("nav-home", "⌂", pal, cx.listener(|this, _, window, cx| {
                this.navigate_active_tab("omara://newtab", window, cx);
            })))
            // Omnibox capsule
            .child(
                div()
                    .flex_1()
                    .min_w(px(220.0))
                    .h(px(34.0))
                    .px(px(8.0))
                    .rounded(px(11.0))
                    .bg(pal.input_bg)
                    .border_1()
                    .border_color(pal.border_strong)
                    .flex()
                    .items_center()
                    .gap(px(6.0))
                    // Rust Shield pill inside omnibox
                    .child(
                        div()
                            .id("omnibox-shield-btn")
                            .px(px(8.0))
                            .h(px(24.0))
                            .rounded(px(7.0))
                            .bg(if shields_on {
                                pal.shield_soft
                            } else {
                                pal.surface_bg
                            })
                            .flex()
                            .items_center()
                            .gap(px(4.0))
                            .cursor_pointer()
                            .hover(|s| s.bg(pal.surface_hover))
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
                            .child(
                                div()
                                    .text_xs()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(if shields_on {
                                        pal.shield_green
                                    } else {
                                        pal.text_muted
                                    })
                                    .child(if shields_on {
                                        format!("🛡 {total_blocked}")
                                    } else {
                                        "🛡 Off".into()
                                    }),
                            ),
                    )
                    // Actual text input
                    .child(
                        div()
                            .flex_1()
                            .min_w_0()
                            .text_color(pal.text_primary)
                            .child(Input::new(&self.omnibox_input).appearance(false)),
                    )
                    // Zoom badge if zoomed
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
                                .text_color(pal.accent)
                                .flex()
                                .items_center()
                                .cursor_pointer()
                                .on_click(cx.listener(|this, _, _, cx| {
                                    this.adjust_zoom(0, true, cx);
                                }))
                                .child(format!("{active_zoom}%")),
                        )
                    })
                    // Bookmark star
                    .child(
                        div()
                            .id("bookmark-star-btn")
                            .w(px(26.0))
                            .h(px(26.0))
                            .rounded(px(7.0))
                            .flex()
                            .items_center()
                            .justify_center()
                            .text_sm()
                            .text_color(if is_bookmarked {
                                pal.warning_amber
                            } else {
                                pal.text_muted
                            })
                            .hover(|s| s.bg(pal.surface_hover))
                            .cursor_pointer()
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.toggle_bookmark_active(cx);
                            }))
                            .child(if is_bookmarked { "★" } else { "☆" }),
                    ),
            )
            // Right utility buttons: Downloads, Bookmarks, History, AI Side Panel, Settings, Burn
            .child(
                div()
                    .id("toolbar-downloads-btn")
                    .px(px(9.0))
                    .h(px(32.0))
                    .rounded(px(9.0))
                    .bg(if self.active_popover == Some(ActivePopover::Downloads) {
                        pal.surface_active
                    } else {
                        rgba(0x00000000).into()
                    })
                    .hover(|s| s.bg(pal.surface_hover))
                    .flex()
                    .items_center()
                    .gap(px(4.0))
                    .text_xs()
                    .font_weight(FontWeight::MEDIUM)
                    .text_color(pal.text_primary)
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
                    .child(if active_dl_count > 0 {
                        format!("↓ {active_dl_count}")
                    } else {
                        "↓".into()
                    }),
            )
            .child(self.toolbar_icon_btn("toolbar-bookmarks", "★", pal, cx.listener(|this, _, window, cx| {
                this.open_internal_tab(TabKind::Bookmarks, "Bookmarks", "omara://bookmarks", window, cx);
            })))
            .child(self.toolbar_icon_btn("toolbar-history", "⏱", pal, cx.listener(|this, _, window, cx| {
                this.open_internal_tab(TabKind::History, "History", "omara://history", window, cx);
            })))
            // AI Side Panel button
            .child(
                div()
                    .id("toolbar-ai-btn")
                    .px(px(10.0))
                    .h(px(32.0))
                    .rounded(px(9.0))
                    .bg(if self.ai_panel_open {
                        pal.accent_soft
                    } else {
                        pal.surface_bg
                    })
                    .border_1()
                    .border_color(if self.ai_panel_open {
                        pal.accent
                    } else {
                        pal.border
                    })
                    .hover(|s| s.bg(pal.surface_hover))
                    .flex()
                    .items_center()
                    .gap(px(5.0))
                    .text_xs()
                    .font_weight(FontWeight::SEMIBOLD)
                    .text_color(if self.ai_panel_open {
                        pal.accent
                    } else {
                        pal.text_primary
                    })
                    .cursor_pointer()
                    .on_click(cx.listener(|this, _, window, cx| {
                        this.toggle_ai_panel(window, cx);
                    }))
                    .child(format!("✦ {}", self.persisted.ai_provider.name())),
            )
            .child(self.toolbar_icon_btn("toolbar-settings", "⚙", pal, cx.listener(|this, _, window, cx| {
                this.open_internal_tab(TabKind::Settings, "Settings", "omara://settings", window, cx);
            })))
            // Signature Burn Button
            .child(
                div()
                    .id("toolbar-burn-btn")
                    .px(px(11.0))
                    .h(px(32.0))
                    .rounded(px(9.0))
                    .bg(pal.burn_soft)
                    .border_1()
                    .border_color(pal.burn_red)
                    .hover(|s| s.bg(pal.burn_red).text_color(gpui_kit::rgb(0xffffff)))
                    .flex()
                    .items_center()
                    .gap(px(4.0))
                    .text_xs()
                    .font_weight(FontWeight::BOLD)
                    .text_color(pal.burn_red)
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
                    .child("🔥 Burn"),
            )
    }

    fn toolbar_icon_btn(
        &self,
        id: &'static str,
        label: &'static str,
        pal: OmaraPalette,
        on_click: impl Fn(&gpui_kit::ClickEvent, &mut Window, &mut App) + 'static,
    ) -> impl IntoElement {
        div()
            .id(id)
            .w(px(32.0))
            .h(px(32.0))
            .rounded(px(9.0))
            .flex()
            .items_center()
            .justify_center()
            .text_sm()
            .text_color(pal.text_secondary)
            .hover(|s| s.bg(pal.surface_hover).text_color(pal.text_primary))
            .cursor_pointer()
            .on_click(on_click)
            .child(label)
    }

    fn render_new_tab_page(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        let stats = &self.persisted.stats;
        let rule_count = self.shield_engine.rule_count();
        let engine_label = self.persisted.search_engine.label();

        div()
            .size_full()
            .bg(pal.window_bg)
            .flex()
            .flex_col()
            .items_center()
            .justify_center()
            .px(px(28.0))
            .py(px(24.0))
            .gap(px(22.0))
            // Hero heading
            .child(
                div()
                    .flex()
                    .flex_col()
                    .items_center()
                    .gap(px(6.0))
                    .child(
                        div()
                            .px(px(12.0))
                            .py(px(4.0))
                            .rounded_full()
                            .bg(pal.shield_soft)
                            .border_1()
                            .border_color(pal.border)
                            .text_xs()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(pal.shield_green)
                            .child(format!(
                                "Omara 2.0 · 100% Rust + GPUI · {rule_count} Shield Rules Active"
                            )),
                    )
                    .child(
                        div()
                            .text_3xl()
                            .font_weight(FontWeight::BOLD)
                            .text_color(pal.text_primary)
                            .child("Omara Private Browser"),
                    )
                    .child(
                        div()
                            .text_sm()
                            .text_color(pal.text_secondary)
                            .child(format!(
                                "Zero-login, GPU-accelerated browsing · Searching via {engine_label}"
                            )),
                    ),
            )
            // Centered Private Search Bar
            .child(
                div()
                    .w(px(620.0))
                    .max_w_full()
                    .h(px(48.0))
                    .px(px(14.0))
                    .rounded(px(15.0))
                    .bg(pal.surface_bg)
                    .border_1()
                    .border_color(pal.border_strong)
                    .flex()
                    .items_center()
                    .gap(px(10.0))
                    .child(div().text_sm().text_color(pal.accent).child("⌕"))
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
                            .px(px(14.0))
                            .h(px(32.0))
                            .rounded(px(9.0))
                            .bg(pal.accent)
                            .hover(|s| s.bg(pal.accent_hover))
                            .flex()
                            .items_center()
                            .text_xs()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(gpui_kit::rgb(0xffffff))
                            .cursor_pointer()
                            .on_click(cx.listener(|this, _, window, cx| {
                                let q = this.newtab_search_input.read(cx).value().to_string();
                                this.navigate_active_tab(&q, window, cx);
                            }))
                            .child("Search"),
                    ),
            )
            // Quick Shortcuts Grid
            .child(
                div()
                    .w(px(620.0))
                    .max_w_full()
                    .flex()
                    .flex_wrap()
                    .justify_center()
                    .gap(px(10.0))
                    .children(self.persisted.shortcuts.iter().enumerate().map(|(idx, sc)| {
                        let url = sc.url.clone();
                        div()
                            .id(SharedString::from(format!("shortcut-{idx}")))
                            .w(px(92.0))
                            .py(px(12.0))
                            .rounded(px(14.0))
                            .bg(pal.surface_bg)
                            .border_1()
                            .border_color(pal.border)
                            .hover(|s| s.bg(pal.surface_hover).border_color(pal.border_strong))
                            .flex()
                            .flex_col()
                            .items_center()
                            .gap(px(7.0))
                            .cursor_pointer()
                            .on_click(cx.listener(move |this, _, window, cx| {
                                this.navigate_active_tab(&url, window, cx);
                            }))
                            .child(
                                div()
                                    .w(px(36.0))
                                    .h(px(36.0))
                                    .rounded(px(10.0))
                                    .bg(pal.accent_soft)
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .text_xs()
                                    .font_weight(FontWeight::BOLD)
                                    .text_color(pal.accent)
                                    .child(sc.badge.clone()),
                            )
                            .child(
                                div()
                                    .text_xs()
                                    .font_weight(FontWeight::MEDIUM)
                                    .text_color(pal.text_primary)
                                    .child(sc.label.clone()),
                            )
                    })),
            )
            // Live Privacy & Speed Counters
            .child(
                div()
                    .w(px(620.0))
                    .max_w_full()
                    .p(px(14.0))
                    .rounded(px(14.0))
                    .bg(pal.surface_bg)
                    .border_1()
                    .border_color(pal.border)
                    .flex()
                    .items_center()
                    .justify_between()
                    .gap(px(12.0))
                    .child(self.stat_cell("Ads Blocked", stats.ads_blocked.to_string(), pal))
                    .child(self.stat_cell(
                        "Trackers Stopped",
                        stats.trackers_blocked.to_string(),
                        pal,
                    ))
                    .child(self.stat_cell("Clean Links", stats.utm_stripped.to_string(), pal))
                    .child(self.stat_cell("Pages Cleaned", stats.pages_cleaned.to_string(), pal)),
            )
            // Quick Tool Cards
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap(px(8.0))
                    .child(self.pill_nav_btn("ntp-shields", "🛡 Rust Shields", pal, cx.listener(|this, _, window, cx| {
                        this.open_internal_tab(TabKind::Shields, "Rust Shield Core", "omara://shields", window, cx);
                    })))
                    .child(self.pill_nav_btn("ntp-downloads", "↓ Downloads", pal, cx.listener(|this, _, window, cx| {
                        this.open_internal_tab(TabKind::Downloads, "Downloads", "omara://downloads", window, cx);
                    })))
                    .child(self.pill_nav_btn("ntp-bookmarks", "★ Bookmarks", pal, cx.listener(|this, _, window, cx| {
                        this.open_internal_tab(TabKind::Bookmarks, "Bookmarks", "omara://bookmarks", window, cx);
                    })))
                    .child(self.pill_nav_btn("ntp-settings", "⚙ Settings", pal, cx.listener(|this, _, window, cx| {
                        this.open_internal_tab(TabKind::Settings, "Settings", "omara://settings", window, cx);
                    }))),
            )
    }

    fn stat_cell(&self, label: &'static str, value: String, pal: OmaraPalette) -> impl IntoElement {
        div()
            .flex_1()
            .flex()
            .flex_col()
            .items_center()
            .gap(px(2.0))
            .child(
                div()
                    .text_lg()
                    .font_weight(FontWeight::BOLD)
                    .text_color(pal.text_primary)
                    .child(value),
            )
            .child(div().text_xs().text_color(pal.text_muted).child(label))
    }

    fn pill_nav_btn(
        &self,
        id: &'static str,
        label: &'static str,
        pal: OmaraPalette,
        on_click: impl Fn(&gpui_kit::ClickEvent, &mut Window, &mut App) + 'static,
    ) -> impl IntoElement {
        div()
            .id(id)
            .px(px(12.0))
            .py(px(7.0))
            .rounded(px(10.0))
            .bg(pal.surface_bg)
            .border_1()
            .border_color(pal.border)
            .hover(|s| s.bg(pal.surface_hover).border_color(pal.border_strong))
            .text_xs()
            .font_weight(FontWeight::MEDIUM)
            .text_color(pal.text_secondary)
            .cursor_pointer()
            .on_click(on_click)
            .child(label)
    }

    fn render_search_results_page(
        &self,
        tab: &BrowserTab,
        pal: OmaraPalette,
        cx: &mut Context<Self>,
    ) -> impl IntoElement {
        let query = tab.search_query.clone();

        div()
            .size_full()
            .bg(pal.window_bg)
            .px(px(32.0))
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
                            .flex_col()
                            .gap(px(2.0))
                            .child(
                                div()
                                    .text_lg()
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
                    )
                    .child(
                        div()
                            .flex()
                            .items_center()
                            .gap(px(6.0))
                            .children([
                                ("DuckDuckGo", SearchEngine::DuckDuckGo),
                                ("Brave", SearchEngine::Brave),
                                ("Wikipedia", SearchEngine::Wikipedia),
                            ].into_iter().enumerate().map(|(i, (lbl, eng))| {
                                let target = eng.search_url(&query);
                                div()
                                    .id(SharedString::from(format!("alt-eng-{i}")))
                                    .px(px(10.0))
                                    .py(px(5.0))
                                    .rounded(px(8.0))
                                    .bg(pal.surface_bg)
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
                            })),
                    ),
            )
            .when(tab.search_loading, |el| {
                el.child(
                    div()
                        .p(px(16.0))
                        .rounded(px(12.0))
                        .bg(pal.surface_bg)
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
                            .bg(pal.surface_bg)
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
                                            .text_color(pal.accent)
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
            ("enabled", "Master Rust Shield Core (EasyList + Privacy)", s.enabled),
            ("block_ads", "Block Ads, Banners & YouTube Promos", s.block_ads),
            ("block_trackers", "Stop Hidden Trackers & Analytics", s.block_trackers),
            ("block_social", "Block Social Media Tracking Widgets", s.block_social),
            ("block_cookie_nags", "Hide Annoying Cookie Consent Pop-Ups", s.block_cookie_nags),
            ("strip_utm", "Strip UTM / fbclid / gclid Tracking Parameters", s.strip_utm),
            ("https_only", "Upgrade HTTP Connections to HTTPS Automatically", s.https_only),
            ("family_safe", "Family-Safe Filter (Kids & Shared Devices)", s.family_safe),
        ];

        div()
            .size_full()
            .bg(pal.window_bg)
            .px(px(32.0))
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
                            .text_xs()
                            .font_weight(FontWeight::SEMIBOLD)
                            .text_color(pal.shield_green)
                            .child(format!("Native Compiled Rust Engine · {rule_count} Rules Loaded")),
                    )
                    .child(
                        div()
                            .text_2xl()
                            .font_weight(FontWeight::BOLD)
                            .text_color(pal.text_primary)
                            .child("Omara Rust Ad Blocker & Privacy Shield"),
                    ),
            )
            .child(
                div()
                    .rounded(px(14.0))
                    .bg(pal.surface_bg)
                    .border_1()
                    .border_color(pal.border)
                    .p(px(14.0))
                    .flex()
                    .flex_col()
                    .gap(px(8.0))
                    .children(toggles.iter().map(|(key, label, active)| {
                        let key_str = *key;
                        let is_on = *active;
                        div()
                            .id(SharedString::from(format!("shield-toggle-{key_str}")))
                            .px(px(10.0))
                            .py(px(8.0))
                            .rounded(px(9.0))
                            .hover(|s| s.bg(pal.surface_hover))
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
                            .child(
                                div()
                                    .text_sm()
                                    .text_color(pal.text_primary)
                                    .child(*label),
                            )
                            .child(
                                div()
                                    .px(px(10.0))
                                    .py(px(3.0))
                                    .rounded_full()
                                    .bg(if is_on { pal.shield_soft } else { pal.input_bg })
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
            // Custom blocked domains box
            .child(
                div()
                    .rounded(px(14.0))
                    .bg(pal.surface_bg)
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
                            .child("Custom Blocked Domains"),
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
                                    .bg(pal.input_bg)
                                    .border_1()
                                    .border_color(pal.border_strong)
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
                                    .hover(|s| s.bg(pal.accent_hover))
                                    .flex()
                                    .items_center()
                                    .text_xs()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(gpui_kit::rgb(0xffffff))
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
                            .children(self.persisted.shields.custom_blocked_domains.iter().enumerate().map(|(i, dom)| {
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
                            })),
                    ),
            )
    }

    fn render_bookmarks_page(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        div()
            .size_full()
            .bg(pal.window_bg)
            .px(px(32.0))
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
                            .bg(pal.surface_bg)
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
            .bg(pal.window_bg)
            .px(px(32.0))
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
                        .bg(pal.surface_bg)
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
                            .bg(pal.surface_bg)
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
            .bg(pal.window_bg)
            .px(px(32.0))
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
                                    .bg(pal.surface_bg)
                                    .border_1()
                                    .border_color(pal.border)
                                    .hover(|s| s.bg(pal.surface_hover))
                                    .text_xs()
                                    .text_color(pal.text_primary)
                                    .cursor_pointer()
                                    .on_click(|_, _, _| open_downloads_folder_native())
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
            // Direct private file URL downloader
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
                            .bg(pal.surface_bg)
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
                            .text_color(gpui_kit::rgb(0xffffff))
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
                        .bg(pal.surface_bg)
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
                            DownloadStatus::InProgress => format!(
                                "Downloading · {}",
                                format_bytes(dl.bytes_received)
                            ),
                            DownloadStatus::Completed => format!(
                                "Saved · {}",
                                format_bytes(dl.bytes_received)
                            ),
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
                            .bg(pal.surface_bg)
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
                                        .text_color(pal.accent)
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
            .bg(pal.window_bg)
            .px(px(32.0))
            .py(px(24.0))
            .flex()
            .flex_col()
            .gap(px(16.0))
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
                            .child("Omara Private Browser v2.0.0 · 100% Rust + GPUI Native Engine"),
                    ),
            )
            // Search Engine Picker (all 8 engines)
            .child(
                div()
                    .p(px(16.0))
                    .rounded(px(14.0))
                    .bg(pal.surface_bg)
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
                                    .bg(if selected { pal.accent } else { pal.input_bg })
                                    .border_1()
                                    .border_color(if selected { pal.accent } else { pal.border })
                                    .text_xs()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(if selected {
                                        gpui_kit::rgb(0xffffff).into()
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
                    .bg(pal.surface_bg)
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
                            .children([(1u64, "1 min"), (3, "3 min"), (5, "5 min"), (15, "15 min"), (0, "Off")].into_iter().map(|(mins, lbl)| {
                                let selected = mins == current_sleep;
                                div()
                                    .id(SharedString::from(format!("set-sleep-{mins}")))
                                    .px(px(12.0))
                                    .py(px(7.0))
                                    .rounded(px(9.0))
                                    .bg(if selected { pal.shield_soft } else { pal.input_bg })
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
                            })),
                    ),
            )
            // AI Side Panel Default Provider
            .child(
                div()
                    .p(px(16.0))
                    .rounded(px(14.0))
                    .bg(pal.surface_bg)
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
                                    .bg(if selected { pal.accent } else { pal.input_bg })
                                    .border_1()
                                    .border_color(if selected { pal.accent } else { pal.border })
                                    .text_xs()
                                    .font_weight(FontWeight::SEMIBOLD)
                                    .text_color(if selected {
                                        gpui_kit::rgb(0xffffff).into()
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
            .bg(pal.toolbar_bg)
            .border_l_1()
            .border_color(pal.border_strong)
            .flex()
            .flex_col()
            // Provider switcher header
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
                                    .text_xs()
                                    .font_weight(FontWeight::BOLD)
                                    .text_color(pal.text_primary)
                                    .child(format!("✦ {} Side Panel", current.name())),
                            )
                            .child(
                                div()
                                    .id("close-ai-panel-btn")
                                    .px(px(7.0))
                                    .py(px(3.0))
                                    .rounded(px(6.0))
                                    .text_xs()
                                    .text_color(pal.text_muted)
                                    .hover(|s| s.bg(pal.surface_hover).text_color(pal.text_primary))
                                    .cursor_pointer()
                                    .on_click(cx.listener(|this, _, window, cx| {
                                        this.toggle_ai_panel(window, cx);
                                    }))
                                    .child("×"),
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
                                    .bg(if sel { pal.accent } else { pal.surface_bg })
                                    .text_xs()
                                    .font_weight(FontWeight::MEDIUM)
                                    .text_color(if sel {
                                        gpui_kit::rgb(0xffffff).into()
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
            // Native OS WebView for the selected AI provider
            .child(div().flex_1().w_full().min_h_0().children(self.ai_webview.clone()))
    }

    fn render_popovers(&self, pal: OmaraPalette, cx: &mut Context<Self>) -> impl IntoElement {
        let mut layer = div().absolute().inset_0();

        // Live Zero-Cookie Suggestions Dropdown
        if self.suggestions_open && !self.suggestions.is_empty() {
            layer = layer.child(
                div()
                    .absolute()
                    .top(px(6.0))
                    .left(px(160.0))
                    .w(px(480.0))
                    .max_w_full()
                    .rounded(px(14.0))
                    .bg(pal.surface_bg)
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
                                this.suggestions_open = false;
                                this.navigate_active_tab(&s, window, cx);
                            }))
                            .child(div().text_color(pal.accent).child("⌕"))
                            .child(item.clone())
                    })),
            );
        }

        match self.active_popover {
            Some(ActivePopover::Shields) => {
                let stats = &self.persisted.stats;
                let enabled = self.persisted.shields.enabled;
                layer = layer.child(
                    div()
                        .absolute()
                        .top(px(8.0))
                        .left(px(160.0))
                        .w(px(310.0))
                        .rounded(px(16.0))
                        .bg(pal.surface_bg)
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
                                        .text_sm()
                                        .font_weight(FontWeight::BOLD)
                                        .text_color(pal.text_primary)
                                        .child("Rust Shield Core"),
                                )
                                .child(
                                    div()
                                        .id("pop-shield-toggle")
                                        .px(px(10.0))
                                        .py(px(4.0))
                                        .rounded_full()
                                        .bg(if enabled { pal.shield_soft } else { pal.input_bg })
                                        .text_xs()
                                        .font_weight(FontWeight::BOLD)
                                        .text_color(if enabled {
                                            pal.shield_green
                                        } else {
                                            pal.text_muted
                                        })
                                        .cursor_pointer()
                                        .on_click(cx.listener(|this, _, _, cx| {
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
                                .text_color(gpui_kit::rgb(0xffffff))
                                .cursor_pointer()
                                .on_click(cx.listener(|this, _, window, cx| {
                                    this.open_internal_tab(
                                        TabKind::Shields,
                                        "Rust Shield Core",
                                        "omara://shields",
                                        window,
                                        cx,
                                    );
                                }))
                                .child("Open Full Rust Shield Settings"),
                        ),
                );
            }
            Some(ActivePopover::Downloads) => {
                layer = layer.child(
                    div()
                        .absolute()
                        .top(px(8.0))
                        .right(px(16.0))
                        .w(px(340.0))
                        .rounded(px(16.0))
                        .bg(pal.surface_bg)
                        .border_1()
                        .border_color(pal.border_strong)
                        .p(px(14.0))
                        .flex()
                        .flex_col()
                        .gap(px(10.0))
                        // Edge-style header: Downloads + Folder / See all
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
                                        .gap(px(6.0))
                                        .child(
                                            div()
                                                .id("pop-dl-folder")
                                                .px(px(8.0))
                                                .py(px(4.0))
                                                .rounded(px(7.0))
                                                .hover(|s| s.bg(pal.surface_hover))
                                                .text_xs()
                                                .text_color(pal.text_secondary)
                                                .cursor_pointer()
                                                .on_click(|_, _, _| open_downloads_folder_native())
                                                .child("📁 Folder"),
                                        )
                                        .child(
                                            div()
                                                .id("pop-dl-close")
                                                .px(px(7.0))
                                                .py(px(4.0))
                                                .rounded(px(7.0))
                                                .hover(|s| s.bg(pal.surface_hover))
                                                .text_xs()
                                                .text_color(pal.text_muted)
                                                .cursor_pointer()
                                                .on_click(cx.listener(|this, _, _, cx| {
                                                    this.active_popover = None;
                                                    this.sync_native_webview_visibility(cx);
                                                    cx.notify();
                                                }))
                                                .child("×"),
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
                                                    .text_color(pal.accent)
                                                    .cursor_pointer()
                                                    .on_click(move |_, _, _| open_file_native(&path))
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
                                .text_color(pal.accent)
                                .cursor_pointer()
                                .on_click(cx.listener(|this, _, window, cx| {
                                    this.open_internal_tab(
                                        TabKind::Downloads,
                                        "Downloads",
                                        "omara://downloads",
                                        window,
                                        cx,
                                    );
                                }))
                                .child("See more downloads →"),
                        ),
                );
            }
            Some(ActivePopover::BurnConfirm) => {
                let count = self.tabs.len();
                layer = layer.child(
                    div()
                        .absolute()
                        .top(px(8.0))
                        .right(px(12.0))
                        .w(px(300.0))
                        .rounded(px(16.0))
                        .bg(pal.surface_bg)
                        .border_1()
                        .border_color(pal.burn_red)
                        .p(px(16.0))
                        .flex()
                        .flex_col()
                        .gap(px(10.0))
                        .child(
                            div()
                                .text_sm()
                                .font_weight(FontWeight::BOLD)
                                .text_color(pal.text_primary)
                                .child("🔥 Burn tabs and data?"),
                        )
                        .child(
                            div()
                                .text_xs()
                                .text_color(pal.text_secondary)
                                .child(format!(
                                    "Closes all {count} open {} and instantly wipes local WebView caches, cookies, and history.",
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
                                        .bg(pal.input_bg)
                                        .text_xs()
                                        .text_color(pal.text_secondary)
                                        .cursor_pointer()
                                        .on_click(cx.listener(|this, _, _, cx| {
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
                                        .text_xs()
                                        .font_weight(FontWeight::BOLD)
                                        .text_color(gpui_kit::rgb(0xffffff))
                                        .cursor_pointer()
                                        .on_click(cx.listener(|this, _, window, cx| {
                                            this.start_burn_session(window, cx);
                                        }))
                                        .child("🔥 Burn Now"),
                                ),
                        ),
                );
            }
            None => {}
        }

        layer
    }
}

impl Render for OmaraBrowserView {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let pal = OmaraPalette::for_mode(self.persisted.theme);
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
                this.open_internal_tab(TabKind::Downloads, "Downloads", "omara://downloads", window, cx);
            }))
            .on_action(cx.listener(|this, _: &OpenHistory, window, cx| {
                this.open_internal_tab(TabKind::History, "History", "omara://history", window, cx);
            }))
            .on_action(cx.listener(|this, _: &OpenSettings, window, cx| {
                this.open_internal_tab(TabKind::Settings, "Settings", "omara://settings", window, cx);
            }))
            .on_action(cx.listener(|this, _: &ZoomIn, _, cx| this.adjust_zoom(10, false, cx)))
            .on_action(cx.listener(|this, _: &ZoomOut, _, cx| this.adjust_zoom(-10, false, cx)))
            .on_action(cx.listener(|this, _: &ZoomReset, _, cx| this.adjust_zoom(0, true, cx)))
            .on_action(cx.listener(|this, _: &DismissOverlay, _, cx| {
                this.active_popover = None;
                this.suggestions_open = false;
                this.sync_native_webview_visibility(cx);
                cx.notify();
            }))
            .size_full()
            .bg(pal.window_bg)
            .flex()
            .flex_col()
            // Top Tab Strip
            .child(self.render_tab_bar(pal, cx))
            // Main Navigation Toolbar
            .child(self.render_toolbar(pal, cx))
            // Main Content + Optional Docked AI Side Panel + Floating Overlays
            .child(
                div()
                    .relative()
                    .flex_1()
                    .w_full()
                    .min_h_0()
                    .flex()
                    // Primary Viewport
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
                                        let err = self.webview_error.clone().unwrap_or_else(|| {
                                            "Initializing native OS WebView...".into()
                                        });
                                        vec![div()
                                            .size_full()
                                            .flex()
                                            .items_center()
                                            .justify_center()
                                            .text_sm()
                                            .text_color(pal.text_secondary)
                                            .child(err)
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
                            // Bottom-left hover link preview pill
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
                                        .bg(pal.surface_bg)
                                        .border_1()
                                        .border_color(pal.border_strong)
                                        .text_xs()
                                        .text_color(pal.text_secondary)
                                        .child(self.hover_url.clone()),
                                )
                            }),
                    )
                    // Docked AI Side Panel
                    .when(self.ai_panel_open, |el| {
                        el.child(self.render_ai_side_panel(pal, cx))
                    })
                    // Popovers & Live Suggestions
                    .when(show_overlay, |el| el.child(self.render_popovers(pal, cx)))
                    // Signature 120 FPS GPU Burn Flame Overlay
                    .when_some(burn_progress, |el, prog| {
                        el.child(render_burn_overlay(prog))
                    })
                    // Bottom-center Toast Banner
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
                                        .bg(pal.surface_bg)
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
