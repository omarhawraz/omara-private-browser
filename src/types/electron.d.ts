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
  customBlockedDomains: string[];
  pausedHosts?: string[];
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
  setTitleBarTheme: (opts: { color: string; symbolColor: string }) => Promise<void>;
  updateShieldConfig: (config: DesktopShieldSyncConfig) => Promise<void>;
  updateVpnConfig: (config: {
    connected: boolean;
    proxyUrl?: string;
    webrtcGuard?: boolean;
  }) => Promise<{ ok: boolean; mode: string }>;
  burnSession: () => Promise<{ ok: boolean }>;
  openExternal: (url: string) => Promise<void>;
  showItemInFolder: (filePath: string) => Promise<void>;
  openFilePath: (filePath: string) => Promise<string>;
  onBlockedEvent: (callback: (event: DesktopBlockedEvent) => void) => () => void;
  onOpenUrlInNewTab: (callback: (url: string) => void) => () => void;
  onDownloadEvent: (callback: (event: DesktopDownloadEvent) => void) => () => void;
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
  executeJavaScript: <T = unknown>(code: string, userGesture?: boolean) => Promise<T>;
}

declare global {
  interface Window {
    omaraDesktop?: OmaraDesktopBridge;
  }
}

export {};
