export type TabKind =
  | 'newtab'
  | 'web'
  | 'search'
  | 'sheets'
  | 'docs'
  | 'vault'
  | 'pdf'
  | 'shields'
  | 'extensions'
  | 'settings'
  | 'passwords'
  | 'history'
  | 'downloads';

export type TextScale = 'normal' | 'large' | 'xlarge';

export type TabsPosition = 'top' | 'left' | 'right' | 'bottom';
export type ToolbarPosition = 'top' | 'bottom';
export type FavoritesPosition = 'top' | 'sidebar' | 'hidden';
export type SplitDirection = 'horizontal' | 'vertical';
export type SidebarWidth = 'compact' | 'normal' | 'wide';
export type UiDensity = 'compact' | 'comfortable' | 'spacious';
export type AccentColor = 'sky' | 'emerald' | 'amber' | 'rose' | 'slate';
export type BrowserThemeId =
  | 'default'
  | 'neutral'
  | 'ocean'
  | 'sage'
  | 'midnight'
  | 'rose'
  | 'amber'
  | 'violet'
  | 'teal'
  | 'crimson'
  | 'graphite'
  | 'custom';
export type NewTabStyle = 'clean' | 'tinted' | 'gradient';
export type BrowserFocusMode = 'everyday' | 'developer' | 'entertainment' | 'gamer' | 'student';

export interface BrowserLayoutConfig {
  tabsPosition: TabsPosition;
  sidebarWidth: SidebarWidth;
  toolbarPosition: ToolbarPosition;
  favoritesPosition: FavoritesPosition;
  splitDirection: SplitDirection;
  notesSide: 'left' | 'right';
  density: UiDensity;
  accentColor: AccentColor;
  themeId: BrowserThemeId;
  customThemeColor: string;
  newTabStyle: NewTabStyle;
  showExtensionLabels: boolean;
  defaultPageView: 'reader' | 'sandbox';
  homeShowStats: boolean;
  homeShowTools: boolean;
  homeShowDropzone: boolean;
  edgeFrame: boolean;
  customBackgroundImage?: string;
  backgroundDim?: number;
  focusMode?: BrowserFocusMode;
}

export interface BlockedEntry {
  category: 'ad' | 'tracker' | 'social' | 'cookie-nag' | 'script' | 'utm-param' | 'custom';
  target: string;
  reason: string;
}

export interface PageShieldSummary {
  totalBlocked: number;
  ads: number;
  trackers: number;
  social: number;
  cookieNags: number;
  scriptsIsolated: number;
  utmStripped: number;
  custom: number;
}

export interface ReaderBlock {
  type: 'h1' | 'h2' | 'h3' | 'p' | 'ul' | 'ol' | 'blockquote' | 'code' | 'image' | 'table';
  text?: string;
  items?: string[];
  src?: string;
  alt?: string;
  headers?: string[];
  rows?: string[][];
}

export interface ExtractedLink {
  label: string;
  url: string;
}

export interface YouTubeVideoItem {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  thumbnail: string;
  url: string;
}

export interface YouTubePageData {
  mode: 'watch' | 'browse' | 'search';
  videoId?: string;
  query?: string;
  channel?: string;
  videos: YouTubeVideoItem[];
}

export interface WebPageData {
  finalUrl: string;
  host: string;
  title: string;
  description: string;
  siteName: string;
  status: number;
  blocks: ReaderBlock[];
  links: ExtractedLink[];
  sanitizedHtml: string;
  blockedItems: BlockedEntry[];
  summary: PageShieldSummary;
  youtube?: YouTubePageData | null;
  sparseDom?: boolean;
}

export interface SearchResultItem {
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
  source: string;
}

export interface InstantAnswerCard {
  title: string;
  description?: string;
  extract: string;
  url: string;
  thumbnail?: string;
  source: string;
}

export interface SearchPageData {
  query: string;
  results: SearchResultItem[];
  adsRemoved: number;
  instantAnswer?: InstantAnswerCard | null;
}

export type SearchEngineId =
  | 'omara'
  | 'duckduckgo'
  | 'brave'
  | 'startpage'
  | 'google'
  | 'bing'
  | 'qwant'
  | 'ecosia'
  | 'custom';

export interface SearchEngineConfig {
  engineId: SearchEngineId;
  customName: string;
  customUrlTemplate: string;
}

export interface TranslatedWebContent {
  targetLanguage: string;
  detectedLanguage: string;
  title: string;
  description: string;
  blocks: ReaderBlock[];
  links: ExtractedLink[];
}

export interface TranslationConfig {
  targetLanguage: string;
  autoTranslate: boolean;
  quickLanguages: string[];
}

export interface BrowserTab {
  id: string;
  kind: TabKind;
  title: string;
  url: string;
  history: string[];
  historyIndex: number;
  loading: boolean;
  error: string | null;
  viewMode: 'reader' | 'sandbox';
  webData: WebPageData | null;
  searchData: SearchPageData | null;
  activeDocId?: string;
  translatedData?: TranslatedWebContent | null;
  showingTranslation?: boolean;
  translating?: boolean;
  translationError?: string | null;
  nativeCanGoBack?: boolean;
  nativeCanGoForward?: boolean;
  pinned?: boolean;
  isAudible?: boolean;
  isMuted?: boolean;
  lastActiveAt?: number;
  sleeping?: boolean;
  favicon?: string;
  zoomFactor?: number;
}

export interface ShieldConfig {
  enabled: boolean;
  blockAds: boolean;
  blockTrackers: boolean;
  blockSocial: boolean;
  blockCookieNags: boolean;
  stripUtm: boolean;
  httpsOnly: boolean;
  familySafe: boolean;
  blockThirdPartyCookies?: boolean;
  antiFingerprint?: boolean;
  autoBurnOnExit?: boolean;
  customBlockedDomains: string[];
}

export interface SessionShieldStats {
  pagesCleaned: number;
  adsBlocked: number;
  trackersBlocked: number;
  cookieNagsRemoved: number;
  utmParamsStripped: number;
  scriptsIsolated: number;
}

export interface VpnNode {
  id: string;
  city: string;
  country: string;
  code: string;
  protocol: 'WireGuard' | 'OpenVPN';
  virtualIp: string;
  jurisdiction: string;
}

export interface VpnConfig {
  connected: boolean;
  selectedNodeId: string;
  protocol: 'WireGuard' | 'OpenVPN';
  killSwitch: boolean;
  dnsProvider:
    | 'Automatic (Cloudflare + System DNS)'
    | 'System DNS (Fastest)'
    | 'Quad9 (No-Log)'
    | 'Mullvad DNS (Ad-Block)'
    | 'Cloudflare 1.1.1.1';
  webrtcGuard: boolean;
  splitTunnelBypass: string[];
  customProxyUrl?: string;
}

export type ExtensionId =
  | 'shields'
  | 'vpn'
  | 'translate'
  | 'passwords'
  | 'downloads'
  | 'sheets'
  | 'docs'
  | 'vault'
  | 'clipper';

export interface ExtensionMeta {
  id: ExtensionId;
  name: string;
  shortName: string;
  category: 'Privacy' | 'Documents' | 'Productivity';
  description: string;
  enabled: boolean;
  pinned: boolean;
  internalUrl?: string;
}

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
}

export interface SheetData {
  name: string;
  rows: string[][];
}

export interface DocBlock {
  id: string;
  type: 'h1' | 'h2' | 'h3' | 'p' | 'bullet' | 'quote';
  text: string;
}

export interface LocalFileRecord {
  id: string;
  name: string;
  kind: 'spreadsheet' | 'document' | 'pdf';
  extension: 'xlsx' | 'csv' | 'docx' | 'md' | 'txt' | 'pdf';
  updatedAt: number;
  sheets?: SheetData[];
  docBlocks?: DocBlock[];
  pdfDataUrl?: string;
  sizeLabel: string;
}

export interface StickyNoteItem {
  id: string;
  title: string;
  body: string;
  updatedAt: number;
}

export type PasswordCategory = 'Login' | 'Work' | 'Finance' | 'Personal';

export interface PasswordEntry {
  id: string;
  title: string;
  domain: string;
  username: string;
  password: string;
  notes: string;
  category: PasswordCategory;
  updatedAt: number;
}

export interface EncryptedVaultBlob {
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  updatedAt: number;
}

export interface HistoryEntry {
  id: string;
  url: string;
  title: string;
  host: string;
  kind: 'web' | 'search' | 'internal';
  visitedAt: number;
  visitCount: number;
  adsBlocked?: number;
}

export interface ClosedTabRecord {
  id: string;
  url: string;
  title: string;
  closedAt: number;
}

export type DownloadStatus =
  | 'queued'
  | 'downloading'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'canceled';

export type FileRiskLevel = 'safe' | 'caution' | 'high-risk';

export interface FileInspectionReport {
  sha256: string;
  detectedSignature: string;
  detectedCategory: 'document' | 'image' | 'archive' | 'text' | 'executable' | 'binary';
  declaredMime: string;
  extension: string;
  mismatchWarning: string | null;
  riskLevel: FileRiskLevel;
  riskNotes: string[];
  hexPreview: string;
  textPreview: string | null;
  inspectedAt: number;
}

export interface DownloadRecord {
  id: string;
  filename: string;
  url: string;
  host: string;
  mimeType: string;
  status: DownloadStatus;
  receivedBytes: number;
  totalBytes: number | null;
  resumable: boolean;
  speedBps: number;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  error?: string | null;
  savePath?: string;
  removed?: boolean;
  source: 'remote' | 'local-inspect';
  inspection?: FileInspectionReport | null;
}

export interface CustomAiProvider {
  id: string;
  name: string;
  url: string;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  error?: boolean;
}
