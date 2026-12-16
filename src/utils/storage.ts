import {
  AccentColor,
  BookmarkItem,
  BrowserFocusMode,
  BrowserLayoutConfig,
  ExtensionMeta,
  LocalFileRecord,
  SearchEngineConfig,
  SearchEngineId,
  ShieldConfig,
  StickyNoteItem,
  TranslationConfig,
  VpnConfig,
  VpnNode,
} from '../types/browser';

export const STORAGE_KEYS = {
  shields: 'omara_shields_v1',
  vpn: 'omara_vpn_v1',
  translation: 'omara_translation_v1',
  extensions: 'omara_extensions_v2',
  pausedExtensionHosts: 'omara_ext_paused_hosts_v1',
  bookmarks: 'omara_bookmarks_v1',
  files: 'omara_files_v1',
  notes: 'omara_sticky_notes_v1',
  theme: 'omara_theme_v1',
  ephemeral: 'omara_private_mode_v1',
  textScale: 'omara_text_scale_v1',
  layout: 'omara_layout_v1',
  passwordVault: 'omara_encrypted_vault_v1',
  history: 'omara_history_v1',
  historyPaused: 'omara_history_paused_v1',
  downloads: 'omara_downloads_v1',
  aiProvider: 'omara_ai_provider_v1',
  customAiProviders: 'omara_custom_ai_providers_v1',
  searchEngine: 'omara_search_engine_v1',
};

export const DEFAULT_LAYOUT_CONFIG: BrowserLayoutConfig = {
  tabsPosition: 'top',
  sidebarWidth: 'normal',
  toolbarPosition: 'top',
  favoritesPosition: 'top',
  splitDirection: 'horizontal',
  notesSide: 'right',
  density: 'comfortable',
  accentColor: 'amber',
  themeId: 'default',
  customThemeColor: '#b87424',
  newTabStyle: 'clean',
  showExtensionLabels: false,
  defaultPageView: 'sandbox',
  homeShowStats: true,
  homeShowTools: true,
  homeShowDropzone: true,
  edgeFrame: true,
  customBackgroundImage: '',
  backgroundDim: 28,
  focusMode: 'everyday',
};

export interface BrowserFocusProfile {
  id: BrowserFocusMode;
  name: string;
  tagline: string;
  bookmarks: BookmarkItem[];
  quickLinks: { label: string; url: string }[];
}

export const BROWSER_FOCUS_PROFILES: BrowserFocusProfile[] = [
  {
    id: 'everyday',
    name: 'Everyday',
    tagline: 'Calm private browsing with news, reference, and offline docs',
    bookmarks: [
      { id: 'bm-yt', title: 'YouTube', url: 'https://www.youtube.com' },
      { id: 'bm-1', title: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Internet_privacy' },
      { id: 'bm-2', title: 'Daily News', url: 'https://text.npr.org' },
      { id: 'bm-4', title: 'Excel Studio', url: 'omara://sheets' },
      { id: 'bm-5', title: 'Word Studio', url: 'omara://docs' },
      { id: 'bm-6', title: 'My Files', url: 'omara://vault' },
    ],
    quickLinks: [],
  },
  {
    id: 'developer',
    name: 'Developer',
    tagline: 'GitHub, docs, engineering news, and reference tools',
    bookmarks: [
      { id: 'dev-1', title: 'GitHub', url: 'https://github.com/trending' },
      { id: 'dev-2', title: 'MDN Docs', url: 'https://developer.mozilla.org' },
      { id: 'dev-3', title: 'Stack Overflow', url: 'https://stackoverflow.com' },
      { id: 'dev-4', title: 'Hacker News', url: 'https://news.ycombinator.com' },
      { id: 'dev-5', title: 'Dev.to', url: 'https://dev.to' },
      { id: 'dev-6', title: 'npm', url: 'https://www.npmjs.com' },
    ],
    quickLinks: [
      { label: 'GitHub Trending', url: 'https://github.com/trending' },
      { label: 'MDN Web Docs', url: 'https://developer.mozilla.org' },
      { label: 'Hacker News', url: 'https://news.ycombinator.com' },
      { label: 'DevDocs', url: 'https://devdocs.io' },
      { label: 'Can I Use', url: 'https://caniuse.com' },
    ],
  },
  {
    id: 'entertainment',
    name: 'Entertainment',
    tagline: 'YouTube videos, music, social feeds, movies, and streams',
    bookmarks: [
      { id: 'ent-1', title: 'YouTube', url: 'https://www.youtube.com' },
      { id: 'ent-2', title: 'Instagram', url: 'https://www.instagram.com' },
      { id: 'ent-3', title: 'Reddit', url: 'https://old.reddit.com' },
      { id: 'ent-4', title: 'Twitch', url: 'https://www.twitch.tv' },
      { id: 'ent-5', title: 'IMDb', url: 'https://www.imdb.com' },
      { id: 'ent-6', title: 'Music', url: 'https://www.youtube.com/results?search_query=top+music+videos' },
    ],
    quickLinks: [
      { label: 'YouTube Popular', url: 'https://www.youtube.com' },
      { label: 'YouTube Music', url: 'https://www.youtube.com/results?search_query=music+mix' },
      { label: 'Movie Trailers', url: 'https://www.youtube.com/results?search_query=official+movie+trailers+2026' },
      { label: 'IMDb Top Movies', url: 'https://www.imdb.com/chart/moviemeter/' },
      { label: 'Reddit Popular', url: 'https://old.reddit.com/r/popular' },
    ],
  },
  {
    id: 'gamer',
    name: 'Gamer',
    tagline: 'Free games tracker, gaming news, deals, and streams',
    bookmarks: [
      { id: 'gam-1', title: 'Free Games', url: 'https://store.epicgames.com/en-US/free-games' },
      { id: 'gam-2', title: 'Steam', url: 'https://store.steampowered.com' },
      { id: 'gam-3', title: 'IGN News', url: 'https://www.ign.com' },
      { id: 'gam-4', title: 'PC Gamer', url: 'https://www.pcgamer.com' },
      { id: 'gam-5', title: 'Game Deals', url: 'https://isthereanydeal.com' },
      { id: 'gam-6', title: 'YouTube Gaming', url: 'https://www.youtube.com/results?search_query=gaming+news+free+games' },
    ],
    quickLinks: [
      { label: 'Free Games This Week', url: 'omara://search?q=free%20pc%20games%20this%20week%20epic%20steam' },
      { label: 'Epic Free Games', url: 'https://store.epicgames.com/en-US/free-games' },
      { label: 'IGN Gaming News', url: 'https://www.ign.com' },
      { label: 'PC Gamer', url: 'https://www.pcgamer.com' },
      { label: 'Game Deals', url: 'https://isthereanydeal.com' },
      { label: 'Gaming Videos', url: 'https://www.youtube.com/results?search_query=new+game+trailers' },
    ],
  },
  {
    id: 'student',
    name: 'Student',
    tagline: 'Research papers, encyclopedia, courses, and Word/Excel notes',
    bookmarks: [
      { id: 'stu-1', title: 'Wikipedia', url: 'https://en.wikipedia.org' },
      { id: 'stu-2', title: 'Google Scholar', url: 'https://scholar.google.com' },
      { id: 'stu-3', title: 'Khan Academy', url: 'https://www.khanacademy.org' },
      { id: 'stu-4', title: 'arXiv Papers', url: 'https://arxiv.org' },
      { id: 'stu-5', title: 'Word Studio', url: 'omara://docs' },
      { id: 'stu-6', title: 'Excel Studio', url: 'omara://sheets' },
    ],
    quickLinks: [
      { label: 'Wikipedia', url: 'https://en.wikipedia.org' },
      { label: 'Google Scholar', url: 'https://scholar.google.com' },
      { label: 'arXiv Preprints', url: 'https://arxiv.org' },
      { label: 'Lectures on YouTube', url: 'https://www.youtube.com/results?search_query=university+lecture+science' },
      { label: 'Word Studio', url: 'omara://docs' },
    ],
  },
];

export interface LayoutPreset {
  id: string;
  name: string;
  description: string;
  config: Partial<BrowserLayoutConfig>;
}

export const LAYOUT_PRESETS: LayoutPreset[] = [
  {
    id: 'classic-top',
    name: 'Classic Horizontal',
    description: 'Top tab strip, top address bar, favorites bar, and side-by-side split screen.',
    config: {
      tabsPosition: 'top',
      toolbarPosition: 'top',
      favoritesPosition: 'top',
      splitDirection: 'horizontal',
      notesSide: 'right',
      density: 'comfortable',
      showExtensionLabels: false,
    },
  },
  {
    id: 'vertical-left',
    name: 'Vertical Left Sidebar',
    description: 'Vertical tabs and favorites neatly stacked on the left for more reading height.',
    config: {
      tabsPosition: 'left',
      sidebarWidth: 'normal',
      toolbarPosition: 'top',
      favoritesPosition: 'sidebar',
      splitDirection: 'horizontal',
      notesSide: 'right',
      density: 'comfortable',
    },
  },
  {
    id: 'vertical-right',
    name: 'Vertical Right Studio',
    description: 'Vertical tab sidebar on the right edge, sticky notes on the left, clean top bar.',
    config: {
      tabsPosition: 'right',
      sidebarWidth: 'normal',
      toolbarPosition: 'top',
      favoritesPosition: 'sidebar',
      splitDirection: 'horizontal',
      notesSide: 'left',
      density: 'comfortable',
    },
  },
  {
    id: 'bottom-ergonomic',
    name: 'Bottom Dock',
    description: 'Address bar and tabs anchored at the bottom so pages start right at the top edge.',
    config: {
      tabsPosition: 'bottom',
      toolbarPosition: 'bottom',
      favoritesPosition: 'hidden',
      splitDirection: 'vertical',
      notesSide: 'right',
      density: 'comfortable',
    },
  },
  {
    id: 'calm-minimal',
    name: 'Minimal Focus',
    description: 'Compact top bar, icon-only tools, hidden favorites bar, and calm home screen.',
    config: {
      tabsPosition: 'top',
      toolbarPosition: 'top',
      favoritesPosition: 'hidden',
      splitDirection: 'horizontal',
      notesSide: 'right',
      density: 'compact',
      showExtensionLabels: false,
      homeShowStats: false,
      homeShowDropzone: false,
    },
  },
];

export const ACCENT_THEMES: Record<
  AccentColor,
  {
    label: string;
    swatch: string;
    activeBtn: string;
    activeBorder: string;
    switchBg: string;
    focusBorder: string;
    linkText: string;
  }
> = {
  sky: {
    label: 'Ocean Sky',
    swatch: 'bg-sky-600',
    activeBtn: 'bg-sky-600 text-white hover:bg-sky-500',
    activeBorder: 'border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300',
    switchBg: 'bg-sky-600',
    focusBorder: 'focus-within:border-sky-600 dark:focus-within:border-sky-400',
    linkText: 'text-sky-700 dark:text-sky-400',
  },
  emerald: {
    label: 'Forest Green',
    swatch: 'bg-emerald-600',
    activeBtn: 'bg-emerald-600 text-white hover:bg-emerald-500',
    activeBorder: 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300',
    switchBg: 'bg-emerald-600',
    focusBorder: 'focus-within:border-emerald-600 dark:focus-within:border-emerald-400',
    linkText: 'text-emerald-700 dark:text-emerald-400',
  },
  amber: {
    label: 'Warm Amber',
    swatch: 'bg-amber-600',
    activeBtn: 'bg-amber-600 text-white hover:bg-amber-500',
    activeBorder: 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
    switchBg: 'bg-amber-600',
    focusBorder: 'focus-within:border-amber-600 dark:focus-within:border-amber-400',
    linkText: 'text-amber-700 dark:text-amber-400',
  },
  rose: {
    label: 'Soft Rose',
    swatch: 'bg-rose-600',
    activeBtn: 'bg-rose-600 text-white hover:bg-rose-500',
    activeBorder: 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300',
    switchBg: 'bg-rose-600',
    focusBorder: 'focus-within:border-rose-600 dark:focus-within:border-rose-400',
    linkText: 'text-rose-700 dark:text-rose-400',
  },
  slate: {
    label: 'Classic Graphite',
    swatch: 'bg-neutral-800 dark:bg-neutral-300',
    activeBtn: 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 hover:bg-neutral-800 dark:hover:bg-neutral-200',
    activeBorder: 'border-neutral-400 dark:border-neutral-600 bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100',
    switchBg: 'bg-neutral-900 dark:bg-neutral-200',
    focusBorder: 'focus-within:border-neutral-700 dark:focus-within:border-neutral-300',
    linkText: 'text-neutral-900 dark:text-neutral-200',
  },
};

export interface LanguageOption {
  name: string;
  nativeLabel: string;
  speechCode: string;
  translateCode: string;
  rtl?: boolean;
}

export const TRANSLATION_LANGUAGES: LanguageOption[] = [
  // Featured & Middle East / Regional
  { name: 'English', nativeLabel: 'English', speechCode: 'en-US', translateCode: 'en' },
  { name: 'Turkish', nativeLabel: 'Türkçe', speechCode: 'tr-TR', translateCode: 'tr' },
  { name: 'Kurdish (Sorani)', nativeLabel: 'کوردی (سۆرانی)', speechCode: 'ckb', translateCode: 'ckb', rtl: true },
  { name: 'Kurdish (Kurmanji)', nativeLabel: 'Kurdî (Kurmancî)', speechCode: 'ku', translateCode: 'ku' },
  { name: 'Arabic', nativeLabel: 'العربية', speechCode: 'ar-SA', translateCode: 'ar', rtl: true },
  { name: 'Persian (Farsi)', nativeLabel: 'فارسی', speechCode: 'fa-IR', translateCode: 'fa', rtl: true },
  { name: 'Azerbaijani', nativeLabel: 'Azərbaycan dili', speechCode: 'az-AZ', translateCode: 'az' },
  { name: 'Hebrew', nativeLabel: 'עברית', speechCode: 'he-IL', translateCode: 'iw', rtl: true },
  { name: 'Urdu', nativeLabel: 'اردو', speechCode: 'ur-PK', translateCode: 'ur', rtl: true },
  { name: 'Pashto', nativeLabel: 'پښتو', speechCode: 'ps-AF', translateCode: 'ps', rtl: true },
  { name: 'Sindhi', nativeLabel: 'سنڌي', speechCode: 'sd-PK', translateCode: 'sd', rtl: true },
  { name: 'Armenian', nativeLabel: 'Հայերեն', speechCode: 'hy-AM', translateCode: 'hy' },
  { name: 'Georgian', nativeLabel: 'ქართული', speechCode: 'ka-GE', translateCode: 'ka' },
  { name: 'Uzbek', nativeLabel: 'Oʻzbekcha', speechCode: 'uz-UZ', translateCode: 'uz' },
  { name: 'Kazakh', nativeLabel: 'Қазақша', speechCode: 'kk-KZ', translateCode: 'kk' },
  { name: 'Turkmen', nativeLabel: 'Türkmençe', speechCode: 'tk-TM', translateCode: 'tk' },
  { name: 'Kyrgyz', nativeLabel: 'Кыргызча', speechCode: 'ky-KG', translateCode: 'ky' },
  { name: 'Tajik', nativeLabel: 'Тоҷикӣ', speechCode: 'tg-TJ', translateCode: 'tg' },

  // Europe
  { name: 'Spanish', nativeLabel: 'Español', speechCode: 'es-ES', translateCode: 'es' },
  { name: 'French', nativeLabel: 'Français', speechCode: 'fr-FR', translateCode: 'fr' },
  { name: 'German', nativeLabel: 'Deutsch', speechCode: 'de-DE', translateCode: 'de' },
  { name: 'Italian', nativeLabel: 'Italiano', speechCode: 'it-IT', translateCode: 'it' },
  { name: 'Portuguese (Brazil)', nativeLabel: 'Português (Brasil)', speechCode: 'pt-BR', translateCode: 'pt' },
  { name: 'Portuguese (Portugal)', nativeLabel: 'Português (Portugal)', speechCode: 'pt-PT', translateCode: 'pt' },
  { name: 'Dutch', nativeLabel: 'Nederlands', speechCode: 'nl-NL', translateCode: 'nl' },
  { name: 'Russian', nativeLabel: 'Русский', speechCode: 'ru-RU', translateCode: 'ru' },
  { name: 'Ukrainian', nativeLabel: 'Українська', speechCode: 'uk-UA', translateCode: 'uk' },
  { name: 'Polish', nativeLabel: 'Polski', speechCode: 'pl-PL', translateCode: 'pl' },
  { name: 'Greek', nativeLabel: 'Ελληνικά', speechCode: 'el-GR', translateCode: 'el' },
  { name: 'Swedish', nativeLabel: 'Svenska', speechCode: 'sv-SE', translateCode: 'sv' },
  { name: 'Norwegian', nativeLabel: 'Norsk', speechCode: 'nb-NO', translateCode: 'no' },
  { name: 'Danish', nativeLabel: 'Dansk', speechCode: 'da-DK', translateCode: 'da' },
  { name: 'Finnish', nativeLabel: 'Suomi', speechCode: 'fi-FI', translateCode: 'fi' },
  { name: 'Icelandic', nativeLabel: 'Íslenska', speechCode: 'is-IS', translateCode: 'is' },
  { name: 'Czech', nativeLabel: 'Čeština', speechCode: 'cs-CZ', translateCode: 'cs' },
  { name: 'Slovak', nativeLabel: 'Slovenčina', speechCode: 'sk-SK', translateCode: 'sk' },
  { name: 'Hungarian', nativeLabel: 'Magyar', speechCode: 'hu-HU', translateCode: 'hu' },
  { name: 'Romanian', nativeLabel: 'Română', speechCode: 'ro-RO', translateCode: 'ro' },
  { name: 'Bulgarian', nativeLabel: 'Български', speechCode: 'bg-BG', translateCode: 'bg' },
  { name: 'Croatian', nativeLabel: 'Hrvatski', speechCode: 'hr-HR', translateCode: 'hr' },
  { name: 'Serbian', nativeLabel: 'Српски', speechCode: 'sr-RS', translateCode: 'sr' },
  { name: 'Bosnian', nativeLabel: 'Bosanski', speechCode: 'bs-BA', translateCode: 'bs' },
  { name: 'Slovenian', nativeLabel: 'Slovenščina', speechCode: 'sl-SI', translateCode: 'sl' },
  { name: 'Albanian', nativeLabel: 'Shqip', speechCode: 'sq-AL', translateCode: 'sq' },
  { name: 'Belarusian', nativeLabel: 'Беларуская', speechCode: 'be-BY', translateCode: 'be' },
  { name: 'Lithuanian', nativeLabel: 'Lietuvių', speechCode: 'lt-LT', translateCode: 'lt' },
  { name: 'Latvian', nativeLabel: 'Latviešu', speechCode: 'lv-LV', translateCode: 'lv' },
  { name: 'Estonian', nativeLabel: 'Eesti', speechCode: 'et-EE', translateCode: 'et' },
  { name: 'Catalan', nativeLabel: 'Català', speechCode: 'ca-ES', translateCode: 'ca' },
  { name: 'Basque', nativeLabel: 'Euskara', speechCode: 'eu-ES', translateCode: 'eu' },
  { name: 'Irish', nativeLabel: 'Gaeilge', speechCode: 'ga-IE', translateCode: 'ga' },
  { name: 'Welsh', nativeLabel: 'Cymraeg', speechCode: 'cy-GB', translateCode: 'cy' },

  // Asia & Pacific
  { name: 'Chinese (Simplified)', nativeLabel: '简体中文', speechCode: 'zh-CN', translateCode: 'zh-CN' },
  { name: 'Chinese (Traditional)', nativeLabel: '繁體中文', speechCode: 'zh-TW', translateCode: 'zh-TW' },
  { name: 'Japanese', nativeLabel: '日本語', speechCode: 'ja-JP', translateCode: 'ja' },
  { name: 'Korean', nativeLabel: '한국어', speechCode: 'ko-KR', translateCode: 'ko' },
  { name: 'Hindi', nativeLabel: 'हिन्दी', speechCode: 'hi-IN', translateCode: 'hi' },
  { name: 'Bengali', nativeLabel: 'বাংলা', speechCode: 'bn-BD', translateCode: 'bn' },
  { name: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ', speechCode: 'pa-IN', translateCode: 'pa' },
  { name: 'Tamil', nativeLabel: 'தமிழ்', speechCode: 'ta-IN', translateCode: 'ta' },
  { name: 'Telugu', nativeLabel: 'తెలుగు', speechCode: 'te-IN', translateCode: 'te' },
  { name: 'Marathi', nativeLabel: 'मराठी', speechCode: 'mr-IN', translateCode: 'mr' },
  { name: 'Gujarati', nativeLabel: 'ગુજરાતી', speechCode: 'gu-IN', translateCode: 'gu' },
  { name: 'Malayalam', nativeLabel: 'മലയാളം', speechCode: 'ml-IN', translateCode: 'ml' },
  { name: 'Thai', nativeLabel: 'ไทย', speechCode: 'th-TH', translateCode: 'th' },
  { name: 'Vietnamese', nativeLabel: 'Tiếng Việt', speechCode: 'vi-VN', translateCode: 'vi' },
  { name: 'Indonesian', nativeLabel: 'Bahasa Indonesia', speechCode: 'id-ID', translateCode: 'id' },
  { name: 'Malay', nativeLabel: 'Bahasa Melayu', speechCode: 'ms-MY', translateCode: 'ms' },
  { name: 'Filipino (Tagalog)', nativeLabel: 'Tagalog', speechCode: 'fil-PH', translateCode: 'tl' },
  { name: 'Burmese', nativeLabel: 'မြန်မာဘာသာ', speechCode: 'my-MM', translateCode: 'my' },
  { name: 'Khmer', nativeLabel: 'ភាសាខ្មែរ', speechCode: 'km-KH', translateCode: 'km' },
  { name: 'Nepali', nativeLabel: 'नेपाली', speechCode: 'ne-NP', translateCode: 'ne' },
  { name: 'Sinhala', nativeLabel: 'සිංහල', speechCode: 'si-LK', translateCode: 'si' },
  { name: 'Mongolian', nativeLabel: 'Монгол', speechCode: 'mn-MN', translateCode: 'mn' },

  // Africa & International
  { name: 'Swahili', nativeLabel: 'Kiswahili', speechCode: 'sw-KE', translateCode: 'sw' },
  { name: 'Amharic', nativeLabel: 'አማርኛ', speechCode: 'am-ET', translateCode: 'am' },
  { name: 'Somali', nativeLabel: 'Soomaali', speechCode: 'so-SO', translateCode: 'so' },
  { name: 'Hausa', nativeLabel: 'Hausa', speechCode: 'ha-NG', translateCode: 'ha' },
  { name: 'Yoruba', nativeLabel: 'Yorùbá', speechCode: 'yo-NG', translateCode: 'yo' },
  { name: 'Zulu', nativeLabel: 'isiZulu', speechCode: 'zu-ZA', translateCode: 'zu' },
  { name: 'Afrikaans', nativeLabel: 'Afrikaans', speechCode: 'af-ZA', translateCode: 'af' },
  { name: 'Esperanto', nativeLabel: 'Esperanto', speechCode: 'eo', translateCode: 'eo' },
];

export function resolveTranslationLanguage(input: string): LanguageOption {
  const q = input.trim().toLowerCase();
  const exact = TRANSLATION_LANGUAGES.find(
    (l) =>
      l.name.toLowerCase() === q ||
      l.nativeLabel.toLowerCase() === q ||
      l.translateCode.toLowerCase() === q
  );
  if (exact) return exact;
  const partial = TRANSLATION_LANGUAGES.find(
    (l) => l.name.toLowerCase().includes(q) || l.nativeLabel.toLowerCase().includes(q)
  );
  if (partial) return partial;
  return {
    name: input.trim() || 'English',
    nativeLabel: input.trim() || 'English',
    speechCode: q.slice(0, 2) || 'en',
    translateCode: q.slice(0, 2) || 'en',
  };
}

export const DEFAULT_TRANSLATION_CONFIG: TranslationConfig = {
  targetLanguage: 'English',
  autoTranslate: false,
  quickLanguages: ['English', 'Turkish', 'Kurdish (Sorani)', 'Arabic'],
};

export const VPN_NODES: VpnNode[] = [
  {
    id: 'ch-zrh',
    city: 'Zurich',
    country: 'Switzerland',
    code: 'CH',
    protocol: 'WireGuard',
    virtualIp: '185.199.108.42',
    jurisdiction: 'Strong privacy protections',
  },
  {
    id: 'is-rek',
    city: 'Reykjavik',
    country: 'Iceland',
    code: 'IS',
    protocol: 'WireGuard',
    virtualIp: '193.218.118.19',
    jurisdiction: 'No mandatory data retention',
  },
  {
    id: 'se-sto',
    city: 'Stockholm',
    country: 'Sweden',
    code: 'SE',
    protocol: 'WireGuard',
    virtualIp: '194.132.208.77',
    jurisdiction: 'Fast Nordic privacy route',
  },
  {
    id: 'nl-ams',
    city: 'Amsterdam',
    country: 'Netherlands',
    code: 'NL',
    protocol: 'OpenVPN',
    virtualIp: '185.220.101.64',
    jurisdiction: 'Central European route',
  },
  {
    id: 'jp-tyo',
    city: 'Tokyo',
    country: 'Japan',
    code: 'JP',
    protocol: 'WireGuard',
    virtualIp: '103.152.220.31',
    jurisdiction: 'Asia-Pacific route',
  },
  {
    id: 'ca-tor',
    city: 'Toronto',
    country: 'Canada',
    code: 'CA',
    protocol: 'OpenVPN',
    virtualIp: '198.54.132.14',
    jurisdiction: 'North America route',
  },
];

export const DEFAULT_SHIELD_CONFIG: ShieldConfig = {
  enabled: true,
  blockAds: true,
  blockTrackers: true,
  blockSocial: true,
  blockCookieNags: true,
  stripUtm: true,
  httpsOnly: true,
  familySafe: false,
  blockThirdPartyCookies: true,
  antiFingerprint: true,
  autoBurnOnExit: false,
  customBlockedDomains: ['doubleclick.net', 'taboola.com', 'outbrain.com'],
};

export const DEFAULT_VPN_CONFIG: VpnConfig = {
  connected: true,
  selectedNodeId: 'ch-zrh',
  protocol: 'WireGuard',
  killSwitch: true,
  dnsProvider: 'Automatic (Cloudflare + System DNS)',
  webrtcGuard: true,
  splitTunnelBypass: [],
  customProxyUrl: '',
};

export interface SearchEnginePreset {
  id: Exclude<SearchEngineId, 'custom'>;
  name: string;
  tagline: string;
  badge: string;
  urlTemplate: string;
  safeSearchParam?: string;
}

export const SEARCH_ENGINE_PRESETS: SearchEnginePreset[] = [
  {
    id: 'omara',
    name: 'Omara Search',
    tagline: 'Built-in ad-free private meta-search with instant Wikipedia knowledge cards',
    badge: 'Built-in · Zero Ads',
    urlTemplate: 'omara://search?q=%s',
  },
  {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    tagline: 'Private search that never tracks your history or profiles you',
    badge: 'Private',
    urlTemplate: 'https://duckduckgo.com/?q=%s',
    safeSearchParam: '&kp=1',
  },
  {
    id: 'brave',
    name: 'Brave Search',
    tagline: 'Independent privacy-first search index with zero tracking',
    badge: 'Independent',
    urlTemplate: 'https://search.brave.com/search?q=%s',
    safeSearchParam: '&safesearch=strict',
  },
  {
    id: 'startpage',
    name: 'Startpage',
    tagline: 'Google search results delivered privately without Google tracking',
    badge: 'Private Google',
    urlTemplate: 'https://www.startpage.com/sp/search?query=%s',
  },
  {
    id: 'google',
    name: 'Google',
    tagline: 'Classic Google Search (ads still blocked by Omara Shield)',
    badge: 'Popular',
    urlTemplate: 'https://www.google.com/search?q=%s',
    safeSearchParam: '&safe=active',
  },
  {
    id: 'bing',
    name: 'Bing',
    tagline: 'Microsoft Bing web search',
    badge: 'Web',
    urlTemplate: 'https://www.bing.com/search?q=%s',
    safeSearchParam: '&adlt=strict',
  },
  {
    id: 'qwant',
    name: 'Qwant',
    tagline: 'European privacy-respecting search engine',
    badge: 'EU Privacy',
    urlTemplate: 'https://www.qwant.com/?q=%s',
  },
  {
    id: 'ecosia',
    name: 'Ecosia',
    tagline: 'Search engine that plants trees around the world',
    badge: 'Eco-Friendly',
    urlTemplate: 'https://www.ecosia.org/search?q=%s',
  },
];

export const DEFAULT_SEARCH_ENGINE_CONFIG: SearchEngineConfig = {
  engineId: 'omara',
  customName: 'Custom Search',
  customUrlTemplate: 'https://kagi.com/search?q=%s',
};

export function buildSearchEngineUrl(
  query: string,
  config: SearchEngineConfig,
  familySafe = false
): string {
  const encoded = encodeURIComponent(query.trim());
  if (config.engineId === 'omara') {
    return `omara://search?q=${encoded}`;
  }
  if (config.engineId === 'custom') {
    const raw = (config.customUrlTemplate || '').trim();
    if (raw) {
      const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      return normalized.includes('%s')
        ? normalized.replace(/%s/g, encoded)
        : `${normalized}${normalized.includes('?') ? '&' : '?'}q=${encoded}`;
    }
  }
  const preset =
    SEARCH_ENGINE_PRESETS.find((p) => p.id === config.engineId) || SEARCH_ENGINE_PRESETS[1];
  let url = preset.urlTemplate.replace(/%s/g, encoded);
  if (familySafe && preset.safeSearchParam) {
    url += preset.safeSearchParam;
  }
  return url;
}

export const DEFAULT_EXTENSIONS: ExtensionMeta[] = [
  {
    id: 'shields',
    name: 'Omara Ad Blocker',
    shortName: 'Ad Block',
    category: 'Privacy',
    description:
      'Blocks ads, pop-up cookie banners, hidden trackers, and link tracking codes automatically so every page feels calm and clean.',
    enabled: true,
    pinned: false,
    internalUrl: 'omara://shields',
  },
  {
    id: 'vpn',
    name: 'Omara VPN',
    shortName: 'VPN',
    category: 'Privacy',
    description:
      'Pick a safe privacy location, enable ad-blocking DNS, and keep your browsing private with a single switch.',
    enabled: true,
    pinned: false,
  },
  {
    id: 'translate',
    name: 'Omara Page Translator',
    shortName: 'Translate',
    category: 'Productivity',
    description:
      'Translate any opened website into Turkish, English, Kurdish, Arabic, Spanish, or any language on click.',
    enabled: true,
    pinned: false,
  },
  {
    id: 'passwords',
    name: 'Omara Password Vault',
    shortName: 'Passwords',
    category: 'Privacy',
    description:
      'Store encrypted logins offline using AES-256-GCM on your device, generate strong passwords, and autofill sites cleanly.',
    enabled: true,
    pinned: false,
    internalUrl: 'omara://passwords',
  },
  {
    id: 'downloads',
    name: 'Omara Download Manager',
    shortName: 'Downloads',
    category: 'Privacy',
    description:
      'Track, pause, resume, and inspect downloaded files offline with SHA-256 checksum verification and magic-byte safety checks.',
    enabled: true,
    pinned: false,
    internalUrl: 'omara://downloads',
  },
  {
    id: 'sheets',
    name: 'Excel & CSV Editor',
    shortName: 'Excel',
    category: 'Documents',
    description:
      'Open, edit, calculate totals with formulas, and save real .xlsx and .csv spreadsheets right inside your browser—no account needed.',
    enabled: true,
    pinned: false,
    internalUrl: 'omara://sheets',
  },
  {
    id: 'docs',
    name: 'Word & Notes Editor',
    shortName: 'Word',
    category: 'Documents',
    description:
      'Write letters, notes, and reports or open existing .docx Word files and save them back to your computer anytime.',
    enabled: true,
    pinned: false,
    internalUrl: 'omara://docs',
  },
  {
    id: 'vault',
    name: 'My Files Hub',
    shortName: 'Files',
    category: 'Documents',
    description:
      'Keep your spreadsheets, Word documents, and PDFs neatly organized on your own device without uploading them to the cloud.',
    enabled: true,
    pinned: false,
    internalUrl: 'omara://vault',
  },
  {
    id: 'clipper',
    name: 'Save Article to Word',
    shortName: 'Save Page',
    category: 'Productivity',
    description:
      'Turn any clean, ad-free web article into an editable Word (.docx) document with one click.',
    enabled: true,
    pinned: false,
  },
];

export const DEFAULT_BOOKMARKS: BookmarkItem[] = [
  { id: 'bm-yt', title: 'YouTube', url: 'https://www.youtube.com' },
  { id: 'bm-1', title: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Internet_privacy' },
  { id: 'bm-2', title: 'Daily News (Text)', url: 'https://text.npr.org' },
  { id: 'bm-4', title: 'Excel Studio', url: 'omara://sheets' },
  { id: 'bm-5', title: 'Word Studio', url: 'omara://docs' },
  { id: 'bm-6', title: 'My Files', url: 'omara://vault' },
];

export const STARTER_FILES: LocalFileRecord[] = [
  {
    id: 'file-budget-xlsx',
    name: 'Monthly_Budget_Planner.xlsx',
    kind: 'spreadsheet',
    extension: 'xlsx',
    updatedAt: Date.now() - 1000 * 60 * 35,
    sizeLabel: '14 KB',
    sheets: [
      {
        name: 'Monthly Budget',
        rows: [
          ['Category', 'Notes', 'Planned ($)', 'Spent ($)', 'Remaining ($)'],
          ['Housing & Utilities', 'Rent, electricity, internet', '1850', '1810', '=C2-D2'],
          ['Groceries & Dining', 'Weekly market trips', '620', '545', '=C3-D3'],
          ['Transportation', 'Transit & fuel', '240', '210', '=C4-D4'],
          ['Health & Wellness', 'Gym & pharmacy', '160', '145', '=C5-D5'],
          ['Savings & Goals', 'Emergency fund', '500', '500', '=C6-D6'],
          ['Total', '', '=SUM(C2:C6)', '=SUM(D2:D6)', '=SUM(E2:E6)'],
          ['Average Category', '', '=AVERAGE(C2:C6)', '=AVERAGE(D2:D6)', '=AVERAGE(E2:E6)'],
        ],
      },
      {
        name: 'Checklist',
        rows: [
          ['Task', 'Category', 'Estimated Cost ($)', 'Status'],
          ['Renew home internet plan', 'Utilities', '65', 'Done'],
          ['Annual dental checkup', 'Health', '120', 'Planned'],
          ['Family weekend trip', 'Leisure', '350', 'Planned'],
          ['Total Planned', '', '=SUM(C2:C4)', ''],
        ],
      },
    ],
  },
  {
    id: 'file-brief-docx',
    name: 'Welcome_to_Omara.docx',
    kind: 'document',
    extension: 'docx',
    updatedAt: Date.now() - 1000 * 60 * 12,
    sizeLabel: '9 KB',
    docBlocks: [
      { id: 'b-1', type: 'h1', text: 'Welcome to Omara Browser' },
      {
        id: 'b-2',
        type: 'p',
        text: 'Omara is built to keep browsing calm, simple, and private for everyone. There are no accounts to sign into, no ads cluttering your screen, and all of your documents stay right on your device.',
      },
      { id: 'b-3', type: 'h2', text: 'What You Can Do Here' },
      {
        id: 'b-4',
        type: 'bullet',
        text: 'Search the web and read articles without ads, trackers, or annoying cookie pop-ups.',
      },
      {
        id: 'b-5',
        type: 'bullet',
        text: 'Open and edit Microsoft Excel (.xlsx), CSV, Word (.docx), and PDF files directly in a browser tab.',
      },
      {
        id: 'b-6',
        type: 'bullet',
        text: 'Increase text size anytime with the A- / A+ comfort controls in the top bar, or click Clear All to wipe your session in one step.',
      },
      { id: 'b-7', type: 'h2', text: 'Try Exporting This Document' },
      {
        id: 'b-8',
        type: 'quote',
        text: 'Click "Export .docx" in the top right to save this note as a real Microsoft Word file on your computer.',
      },
    ],
  },
];

export const STARTER_NOTES: StickyNoteItem[] = [
  {
    id: 'note-welcome',
    title: 'Quick Scratchpad',
    body: 'Jot down links, reminders, phone numbers, or shopping items while you browse.\n\nEverything stays privately on your device.',
    updatedAt: Date.now(),
  },
];

export function loadLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveLocalJson<T>(key: string, value: T, ephemeral: boolean): void {
  if (ephemeral) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearAllBrowserStorage(): void {
  try {
    Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}
