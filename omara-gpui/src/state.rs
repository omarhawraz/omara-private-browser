use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ThemeMode {
    WarmLight,
    WarmDark,
}

impl Default for ThemeMode {
    fn default() -> Self {
        Self::WarmLight
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ColorThemeId {
    WarmSand,
    NeutralClassic,
    WarmCoral,
    PrivacyBlue,
    ForestGreen,
    PureCharcoal,
}

impl Default for ColorThemeId {
    fn default() -> Self {
        Self::WarmSand
    }
}

impl ColorThemeId {
    pub const ALL: [ColorThemeId; 6] = [
        ColorThemeId::WarmSand,
        ColorThemeId::NeutralClassic,
        ColorThemeId::WarmCoral,
        ColorThemeId::PrivacyBlue,
        ColorThemeId::ForestGreen,
        ColorThemeId::PureCharcoal,
    ];

    pub fn name(self) -> &'static str {
        match self {
            ColorThemeId::WarmSand => "Warm Sand",
            ColorThemeId::NeutralClassic => "Neutral Classic",
            ColorThemeId::WarmCoral => "Warm Coral",
            ColorThemeId::PrivacyBlue => "Privacy Blue",
            ColorThemeId::ForestGreen => "Forest Green",
            ColorThemeId::PureCharcoal => "Pure Charcoal",
        }
    }

    pub fn swatch_frame_hex(self) -> u32 {
        match self {
            ColorThemeId::WarmSand => 0xf2e5d3,
            ColorThemeId::NeutralClassic => 0xe9e9e9,
            ColorThemeId::WarmCoral => 0xf5dfd8,
            ColorThemeId::PrivacyBlue => 0xdce5fc,
            ColorThemeId::ForestGreen => 0xd8ece4,
            ColorThemeId::PureCharcoal => 0xdedede,
        }
    }

    pub fn swatch_accent_hex(self) -> u32 {
        match self {
            ColorThemeId::WarmSand => 0xb87424,
            ColorThemeId::NeutralClassic => 0xb87424,
            ColorThemeId::WarmCoral => 0xde5833,
            ColorThemeId::PrivacyBlue => 0x3969ef,
            ColorThemeId::ForestGreen => 0x1f7a5a,
            ColorThemeId::PureCharcoal => 0x3a3a3a,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SearchEngine {
    Omara,
    DuckDuckGo,
    Brave,
    Startpage,
    Wikipedia,
    Google,
    Bing,
    Ecosia,
}

impl Default for SearchEngine {
    fn default() -> Self {
        Self::Omara
    }
}

impl SearchEngine {
    pub const ALL: [SearchEngine; 8] = [
        SearchEngine::Omara,
        SearchEngine::DuckDuckGo,
        SearchEngine::Brave,
        SearchEngine::Startpage,
        SearchEngine::Wikipedia,
        SearchEngine::Google,
        SearchEngine::Bing,
        SearchEngine::Ecosia,
    ];

    pub fn label(self) -> &'static str {
        match self {
            SearchEngine::Omara => "Omara Private Search",
            SearchEngine::DuckDuckGo => "DuckDuckGo",
            SearchEngine::Brave => "Brave Search",
            SearchEngine::Startpage => "Startpage",
            SearchEngine::Wikipedia => "Wikipedia",
            SearchEngine::Google => "Google",
            SearchEngine::Bing => "Bing",
            SearchEngine::Ecosia => "Ecosia",
        }
    }

    pub fn short_label(self) -> &'static str {
        match self {
            SearchEngine::Omara => "Omara",
            SearchEngine::DuckDuckGo => "DuckDuckGo",
            SearchEngine::Brave => "Brave",
            SearchEngine::Startpage => "Startpage",
            SearchEngine::Wikipedia => "Wikipedia",
            SearchEngine::Google => "Google",
            SearchEngine::Bing => "Bing",
            SearchEngine::Ecosia => "Ecosia",
        }
    }

    pub fn search_url(self, query: &str) -> String {
        let encoded = url::form_urlencoded::byte_serialize(query.as_bytes()).collect::<String>();
        match self {
            SearchEngine::Omara => format!("omara://search?q={encoded}"),
            SearchEngine::DuckDuckGo => format!("https://duckduckgo.com/?q={encoded}"),
            SearchEngine::Brave => format!("https://search.brave.com/search?q={encoded}"),
            SearchEngine::Startpage => format!("https://www.startpage.com/sp/search?query={encoded}"),
            SearchEngine::Wikipedia => {
                format!("https://en.wikipedia.org/wiki/Special:Search?search={encoded}")
            }
            SearchEngine::Google => format!("https://www.google.com/search?q={encoded}"),
            SearchEngine::Bing => format!("https://www.bing.com/search?q={encoded}"),
            SearchEngine::Ecosia => format!("https://www.ecosia.org/search?q={encoded}"),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum AiProvider {
    DuckAi,
    Gemini,
    ChatGpt,
    Claude,
    Perplexity,
    DeepSeek,
}

impl Default for AiProvider {
    fn default() -> Self {
        Self::DuckAi
    }
}

impl AiProvider {
    pub const ALL: [AiProvider; 6] = [
        AiProvider::DuckAi,
        AiProvider::Gemini,
        AiProvider::ChatGpt,
        AiProvider::Claude,
        AiProvider::Perplexity,
        AiProvider::DeepSeek,
    ];

    pub fn name(self) -> &'static str {
        match self {
            AiProvider::DuckAi => "Duck.ai",
            AiProvider::Gemini => "Gemini",
            AiProvider::ChatGpt => "ChatGPT",
            AiProvider::Claude => "Claude",
            AiProvider::Perplexity => "Perplexity",
            AiProvider::DeepSeek => "DeepSeek",
        }
    }

    pub fn url(self) -> &'static str {
        match self {
            AiProvider::DuckAi => "https://duck.ai",
            AiProvider::Gemini => "https://gemini.google.com",
            AiProvider::ChatGpt => "https://chatgpt.com",
            AiProvider::Claude => "https://claude.ai",
            AiProvider::Perplexity => "https://www.perplexity.ai",
            AiProvider::DeepSeek => "https://chat.deepseek.com",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TabKind {
    NewTab,
    WebPage,
    SearchResults,
    Shields,
    History,
    Bookmarks,
    Downloads,
    Settings,
}

#[derive(Debug, Clone)]
pub struct SearchResultItem {
    pub title: String,
    pub url: String,
    pub snippet: String,
    pub source: String,
}

#[derive(Debug, Clone)]
pub struct BrowserTab {
    pub id: u64,
    pub title: String,
    pub url: String,
    pub kind: TabKind,
    pub is_loading: bool,
    pub sleeping: bool,
    pub last_active_ts: i64,
    pub zoom_percent: u32,
    pub search_query: String,
    pub search_results: Vec<SearchResultItem>,
    pub search_loading: bool,
    pub search_error: Option<String>,
}

impl BrowserTab {
    pub fn new_tab(id: u64) -> Self {
        Self {
            id,
            title: "Home".into(),
            url: "omara://newtab".into(),
            kind: TabKind::NewTab,
            is_loading: false,
            sleeping: false,
            last_active_ts: Utc::now().timestamp(),
            zoom_percent: 100,
            search_query: String::new(),
            search_results: Vec::new(),
            search_loading: false,
            search_error: None,
        }
    }

    pub fn internal(id: u64, kind: TabKind, title: &str, url: &str) -> Self {
        Self {
            id,
            title: title.into(),
            url: url.into(),
            kind,
            is_loading: false,
            sleeping: false,
            last_active_ts: Utc::now().timestamp(),
            zoom_percent: 100,
            search_query: String::new(),
            search_results: Vec::new(),
            search_loading: false,
            search_error: None,
        }
    }

    pub fn web(id: u64, url: String) -> Self {
        let host = url::Url::parse(&url)
            .ok()
            .and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string()))
            .unwrap_or_else(|| "Loading...".into());
        Self {
            id,
            title: host,
            url,
            kind: TabKind::WebPage,
            is_loading: true,
            sleeping: false,
            last_active_ts: Utc::now().timestamp(),
            zoom_percent: 100,
            search_query: String::new(),
            search_results: Vec::new(),
            search_loading: false,
            search_error: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Bookmark {
    pub id: u64,
    pub title: String,
    pub url: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryEntry {
    pub id: u64,
    pub title: String,
    pub url: String,
    pub visited_at: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum DownloadStatus {
    InProgress,
    Completed,
    Failed,
    Removed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadItem {
    pub id: u64,
    pub filename: String,
    pub url: String,
    pub path: String,
    pub bytes_received: u64,
    pub total_bytes: Option<u64>,
    pub status: DownloadStatus,
    pub started_at: i64,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ShieldStats {
    pub ads_blocked: u64,
    pub trackers_blocked: u64,
    pub utm_stripped: u64,
    pub https_upgrades: u64,
    pub pages_cleaned: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShieldPreferences {
    pub enabled: bool,
    pub block_ads: bool,
    pub block_trackers: bool,
    pub block_social: bool,
    pub block_cookie_nags: bool,
    pub strip_utm: bool,
    pub https_only: bool,
    pub family_safe: bool,
    pub auto_burn_on_exit: bool,
    pub custom_blocked_domains: Vec<String>,
    pub paused_hosts: Vec<String>,
}

impl Default for ShieldPreferences {
    fn default() -> Self {
        Self {
            enabled: true,
            block_ads: true,
            block_trackers: true,
            block_social: true,
            block_cookie_nags: true,
            strip_utm: true,
            https_only: true,
            family_safe: false,
            auto_burn_on_exit: false,
            custom_blocked_domains: Vec::new(),
            paused_hosts: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuickShortcut {
    pub label: String,
    pub url: String,
    pub badge: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersistedState {
    pub theme: ThemeMode,
    #[serde(default)]
    pub color_theme: ColorThemeId,
    #[serde(default = "default_true")]
    pub show_bookmarks_bar: bool,
    #[serde(default)]
    pub vpn: crate::vpn::VpnConfig,
    pub search_engine: SearchEngine,
    pub ai_provider: AiProvider,
    pub sleep_minutes: u64,
    pub shields: ShieldPreferences,
    pub stats: ShieldStats,
    pub bookmarks: Vec<Bookmark>,
    pub history: Vec<HistoryEntry>,
    pub downloads: Vec<DownloadItem>,
    pub shortcuts: Vec<QuickShortcut>,
}

fn default_true() -> bool {
    true
}

impl Default for PersistedState {
    fn default() -> Self {
        Self {
            theme: ThemeMode::WarmLight,
            color_theme: ColorThemeId::WarmSand,
            show_bookmarks_bar: true,
            vpn: crate::vpn::VpnConfig::default(),
            search_engine: SearchEngine::Omara,
            ai_provider: AiProvider::DuckAi,
            sleep_minutes: 5,
            shields: ShieldPreferences::default(),
            stats: ShieldStats::default(),
            bookmarks: vec![
                Bookmark {
                    id: 1,
                    title: "YouTube".into(),
                    url: "https://www.youtube.com".into(),
                    created_at: Utc::now().timestamp(),
                },
                Bookmark {
                    id: 2,
                    title: "Wikipedia".into(),
                    url: "https://en.wikipedia.org".into(),
                    created_at: Utc::now().timestamp(),
                },
                Bookmark {
                    id: 3,
                    title: "Gmail".into(),
                    url: "https://mail.google.com".into(),
                    created_at: Utc::now().timestamp(),
                },
                Bookmark {
                    id: 4,
                    title: "GitHub".into(),
                    url: "https://github.com".into(),
                    created_at: Utc::now().timestamp(),
                },
            ],
            history: Vec::new(),
            downloads: Vec::new(),
            shortcuts: default_shortcuts(),
        }
    }
}

pub fn default_shortcuts() -> Vec<QuickShortcut> {
    vec![
        QuickShortcut {
            label: "YouTube".into(),
            url: "https://www.youtube.com".into(),
            badge: "YT".into(),
        },
        QuickShortcut {
            label: "Wikipedia".into(),
            url: "https://en.wikipedia.org".into(),
            badge: "W".into(),
        },
        QuickShortcut {
            label: "Gmail".into(),
            url: "https://mail.google.com".into(),
            badge: "M".into(),
        },
        QuickShortcut {
            label: "GitHub".into(),
            url: "https://github.com".into(),
            badge: "GH".into(),
        },
        QuickShortcut {
            label: "Reddit".into(),
            url: "https://www.reddit.com".into(),
            badge: "R".into(),
        },
        QuickShortcut {
            label: "WhatsApp".into(),
            url: "https://web.whatsapp.com".into(),
            badge: "WA".into(),
        },
    ]
}

pub fn data_dir() -> PathBuf {
    let base = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("omara-private-browser")
}

pub fn state_file_path() -> PathBuf {
    data_dir().join("state.json")
}

pub fn webview_data_dir() -> PathBuf {
    data_dir().join("webview-profile")
}

pub fn load_state() -> PersistedState {
    let path = state_file_path();
    let Ok(raw) = fs::read_to_string(&path) else {
        return PersistedState::default();
    };
    serde_json::from_str::<PersistedState>(&raw).unwrap_or_default()
}

pub fn save_state(state: &PersistedState) {
    let dir = data_dir();
    let _ = fs::create_dir_all(&dir);
    let path = state_file_path();
    if let Ok(json) = serde_json::to_string_pretty(state) {
        let tmp = dir.join("state.json.tmp");
        if fs::write(&tmp, json).is_ok() {
            let _ = fs::rename(&tmp, &path);
        }
    }
}

pub fn clear_webview_profile_dir() {
    let dir = webview_data_dir();
    let _ = fs::remove_dir_all(&dir);
    let _ = fs::create_dir_all(&dir);
}
