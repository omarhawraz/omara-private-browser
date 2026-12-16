import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopBlockedEvent, DesktopShieldConfig } from './adblock';

export interface DesktopVpnUpdate {
  connected: boolean;
  proxyUrl?: string;
  webrtcGuard?: boolean;
  dnsProvider?: string;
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

const omaraDesktopApi = {
  isDesktop: true,
  platform: process.platform,
  arch: process.arch,
  versions: {
    chrome: process.versions.chrome,
    electron: process.versions.electron,
    node: process.versions.node,
  },
  getWebviewPreloadPath: (): Promise<string> => ipcRenderer.invoke('omara:get-webview-preload-path'),
  getPrivacyStatus: (): Promise<DesktopPrivacyStatus> =>
    ipcRenderer.invoke('omara:get-privacy-status'),
  setTitleBarTheme: (opts: { color: string; symbolColor: string }): Promise<void> =>
    ipcRenderer.invoke('omara:set-titlebar-theme', opts),
  updateShieldConfig: (config: DesktopShieldConfig): Promise<void> =>
    ipcRenderer.invoke('omara:update-shield-config', config),
  updateVpnConfig: (config: DesktopVpnUpdate): Promise<{ ok: boolean; mode: string }> =>
    ipcRenderer.invoke('omara:update-vpn-config', config),
  burnSession: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('omara:burn-session'),
  runPrivateSearch: (
    query: string,
    familySafe?: boolean
  ): Promise<{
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
  }> => ipcRenderer.invoke('omara:private-search', query, Boolean(familySafe)),
  getSearchSuggestions: (query: string): Promise<string[]> =>
    ipcRenderer.invoke('omara:search-suggestions', query),
  translateTexts: (
    texts: string[],
    targetCode: string
  ): Promise<{ translations: string[]; detectedLang: string }> =>
    ipcRenderer.invoke('omara:translate-texts', texts, targetCode),
  getMemoryStats: (): Promise<{ totalMb: number; processCount: number; rendererCount: number }> =>
    ipcRenderer.invoke('omara:get-memory-stats'),
  trimMemory: (): Promise<{ beforeMb: number; afterMb: number }> =>
    ipcRenderer.invoke('omara:trim-memory'),
  checkForUpdates: (): Promise<DesktopUpdateCheckResult> =>
    ipcRenderer.invoke('omara:check-for-updates'),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('omara:open-external', url),
  showItemInFolder: (filePath: string): Promise<void> =>
    ipcRenderer.invoke('omara:show-item-in-folder', filePath),
  openFilePath: (filePath: string): Promise<string> =>
    ipcRenderer.invoke('omara:open-file-path', filePath),
  openDownloadsFolder: (): Promise<string> =>
    ipcRenderer.invoke('omara:open-downloads-folder'),
  checkFilesExist: (paths: string[]): Promise<Record<string, boolean>> =>
    ipcRenderer.invoke('omara:check-files-exist', paths),
  controlDownload: (
    id: string,
    action: 'pause' | 'resume' | 'cancel'
  ): Promise<{ ok: boolean }> => ipcRenderer.invoke('omara:control-download', id, action),
  onBlockedEvent: (callback: (event: DesktopBlockedEvent) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: DesktopBlockedEvent) =>
      callback(payload);
    ipcRenderer.on('omara:blocked-event', listener);
    return () => ipcRenderer.removeListener('omara:blocked-event', listener);
  },
  onOpenUrlInNewTab: (callback: (url: string) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, url: string) => callback(url);
    ipcRenderer.on('omara:open-url-in-new-tab', listener);
    return () => ipcRenderer.removeListener('omara:open-url-in-new-tab', listener);
  },
  onDownloadEvent: (callback: (event: DesktopDownloadEvent) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: DesktopDownloadEvent) =>
      callback(payload);
    ipcRenderer.on('omara:download-event', listener);
    return () => ipcRenderer.removeListener('omara:download-event', listener);
  },
  onNavigateGesture: (callback: (direction: 'back' | 'forward') => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, direction: 'back' | 'forward') =>
      callback(direction);
    ipcRenderer.on('omara:navigate-gesture', listener);
    return () => ipcRenderer.removeListener('omara:navigate-gesture', listener);
  },
  onShortcut: (callback: (shortcut: string) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, shortcut: string) => callback(shortcut);
    ipcRenderer.on('omara:shortcut', listener);
    return () => ipcRenderer.removeListener('omara:shortcut', listener);
  },
};

contextBridge.exposeInMainWorld('omaraDesktop', omaraDesktopApi);
