export interface DesktopBlockedEvent {
  category: 'ad' | 'tracker' | 'social' | 'utm-param' | 'custom';
  target: string;
  host: string;
  pageHost: string;
  reason: string;
  timestamp: number;
}

export interface DesktopDownloadEvent {
  id: string;
  filename: string;
  url: string;
  savePath: string;
  mimeType: string;
  receivedBytes: number;
  totalBytes: number;
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted';
}

export interface DesktopShieldSyncConfig {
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
  pausedHosts?: string[];
}

export interface DesktopUpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl?: string;
  downloadUrl?: string;
}

export interface DesktopPrivacyStatus {
  easyListLoaded: boolean;
  ruleCount: number;
  dnsProvider: string;
  appVersion: string;
  engine?: 'rust' | 'js';
}

export interface OmaraDesktopBridge {
  isDesktop: boolean;
  platform: string;
  arch: string;
  versions: {
    chrome?: string;
    electron?: string;
    node?: string;
  };
  getWebviewPreloadPath: () => Promise<string>;
  getPrivacyStatus: () => Promise<DesktopPrivacyStatus>;
  setTitleBarTheme: (opts: { color: string; symbolColor: string }) => Promise<void>;
  updateShieldConfig: (config: DesktopShieldSyncConfig) => Promise<void>;
  updateVpnConfig: (config: {
    connected: boolean;
    proxyUrl?: string;
    webrtcGuard?: boolean;
    dnsProvider?: string;
  }) => Promise<{ ok: boolean; mode: string }>;
  burnSession: () => Promise<{ ok: boolean }>;
  runPrivateSearch: (
    query: string,
    familySafe?: boolean
  ) => Promise<{
    query: string;
    results: { title: string; url: string; displayUrl: string; snippet: string; source: string }[];
    adsRemoved: number;
    instantAnswer?: {
      title: string;
      description?: string;
      extract: string;
      url: string;
      thumbnail?: string;
      source: string;
    } | null;
  }>;
  getSearchSuggestions: (query: string) => Promise<string[]>;
  translateTexts: (
    texts: string[],
    targetCode: string
  ) => Promise<{ translations: string[]; detectedLang: string }>;
  getMemoryStats: () => Promise<{ totalMb: number; processCount: number; rendererCount: number }>;
  trimMemory: () => Promise<{ beforeMb: number; afterMb: number }>;
  checkForUpdates: () => Promise<DesktopUpdateCheckResult>;
  openExternal: (url: string) => Promise<void>;
  showItemInFolder: (filePath: string) => Promise<void>;
  openFilePath: (filePath: string) => Promise<string>;
  openDownloadsFolder: () => Promise<string>;
  checkFilesExist: (paths: string[]) => Promise<Record<string, boolean>>;
  controlDownload: (
    id: string,
    action: 'pause' | 'resume' | 'cancel'
  ) => Promise<{ ok: boolean }>;
  onBlockedEvent: (callback: (event: DesktopBlockedEvent) => void) => () => void;
  onOpenUrlInNewTab: (callback: (url: string) => void) => () => void;
  onDownloadEvent: (callback: (event: DesktopDownloadEvent) => void) => () => void;
  onNavigateGesture: (callback: (direction: 'back' | 'forward') => void) => () => void;
  onShortcut: (callback: (shortcut: string) => void) => () => void;
}

export interface ElectronWebViewElement extends HTMLElement {
  src: string;
  partition: string;
  preload?: string;
  allowpopups?: boolean;
  loadURL: (url: string) => Promise<void>;
  getURL: () => string;
  getTitle: () => string;
  isLoading: () => boolean;
  stop: () => void;
  reload: () => void;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  goBack: () => void;
  goForward: () => void;
  setZoomFactor: (factor: number) => void;
  setAudioMuted: (muted: boolean) => void;
  isAudioMuted: () => boolean;
  findInPage: (
    text: string,
    options?: { forward?: boolean; findNext?: boolean; matchCase?: boolean }
  ) => number;
  stopFindInPage: (action: 'clearSelection' | 'keepSelection' | 'activateSelection') => void;
  executeJavaScript: <T = unknown>(code: string, userGesture?: boolean) => Promise<T>;
}

declare global {
  interface Window {
    omaraDesktop?: OmaraDesktopBridge;
  }
}

export {};
