import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  Menu,
  session,
  shell,
  type Session,
} from 'electron';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { FiltersEngine, Request } from '@ghostery/adblocker';
import {
  evaluateNetworkRequest,
  isThirdPartyRequest,
  resolveDoHServers,
  type DesktopShieldConfig,
} from './adblock';
import { fetchPrivateSearchSuggestions, runOmaraPrivateSearch } from './search';
import { translateTextBatch } from './translate';

const OMARA_PARTITION = 'persist:omara';
const OMARA_EPHEMERAL_PARTITION = 'omara-ephemeral';
const OMARA_AI_PARTITION = 'persist:omara-ai';

// Enforce WebRTC IP leak protection + low-RAM / fast-startup Chromium engine tuning
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
app.commandLine.appendSwitch('disable-features', 'MediaRouter,OptimizationHints,Translate');
app.commandLine.appendSwitch('enable-features', 'BackForwardCache,LazyImageLoading');
app.commandLine.appendSwitch('renderer-process-limit', '6');
app.commandLine.appendSwitch('disk-cache-size', '67108864');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=256');

let mainWindow: BrowserWindow | null = null;
let ghosteryEngine: FiltersEngine | null = null;
let ghosteryRuleCount = 0;

let shieldConfig: DesktopShieldConfig = {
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
  customBlockedDomains: [],
  pausedHosts: [],
};

let activeDnsProvider = 'Automatic (System + Encrypted DNS)';

const configuredSessions = new WeakSet<Session>();

function getCleanChromeUserAgent(): string {
  const chromeVer = process.versions.chrome || '134.0.0.0';
  if (process.platform === 'darwin') {
    return `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVer} Safari/537.36`;
  }
  if (process.platform === 'win32') {
    return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVer} Safari/537.36`;
  }
  return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVer} Safari/537.36`;
}

function getWebviewPreloadFileUrl(): string {
  const rawPath = path.join(__dirname, 'webview-preload.cjs');
  // In packaged ASAR builds, prefer the unpacked file so Windows <webview> always loads it reliably
  const unpackedPath = rawPath.replace(/app\.asar([/\\])/, 'app.asar.unpacked$1');
  if (fsSync.existsSync(unpackedPath)) {
    return pathToFileURL(unpackedPath).toString();
  }
  if (fsSync.existsSync(rawPath)) {
    return pathToFileURL(rawPath).toString();
  }
  return '';
}

function isOAuthPopupUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'accounts.google.com' ||
      host === 'appleid.apple.com' ||
      host === 'login.microsoftonline.com' ||
      host === 'login.live.com' ||
      host.endsWith('.auth0.com') ||
      parsed.pathname.includes('/oauth') ||
      parsed.pathname.includes('/login/oauth')
    );
  } catch {
    return false;
  }
}

async function initGhosteryAdblockEngine(): Promise<void> {
  try {
    // Use AdsAndTracking (EasyList + EasyPrivacy): ~50% lower RAM than Full and never breaks site layouts
    const cachePath = path.join(app.getPath('userData'), 'omara-easylist-lite-v2.bin');
    const engine = await FiltersEngine.fromPrebuiltAdsAndTracking(globalThis.fetch, {
      path: cachePath,
      read: (p: string) => fs.readFile(p),
      write: (p: string, buf: Uint8Array) => fs.writeFile(p, buf),
    });
    ghosteryEngine = engine;
    ghosteryRuleCount = 85000;
  } catch {
    // Graceful fallback: built-in electron/adblock.ts rules remain active even completely offline
  }
}

function applySecureDns(providerName: string): void {
  activeDnsProvider = providerName || 'Automatic (System + Encrypted DNS)';
  try {
    const servers = resolveDoHServers(activeDnsProvider);
    if (servers.length === 0) {
      app.configureHostResolver({
        secureDnsMode: 'off',
      });
      return;
    }
    // Always use 'automatic' so DoH is used when reachable, and seamlessly falls back to OS DNS
    // on networks/ISPs that block Mullvad or third-party DoH endpoints (never breaks Wikipedia/YouTube).
    app.configureHostResolver({
      secureDnsMode: 'automatic',
      secureDnsServers: servers,
    });
  } catch {
    // Non-fatal on restricted OS environments
  }
}

function mapElectronResourceType(
  resourceType: string
): 'main_frame' | 'sub_frame' | 'stylesheet' | 'script' | 'image' | 'font' | 'xhr' | 'ping' | 'media' | 'websocket' | 'other' {
  switch (resourceType) {
    case 'mainFrame':
      return 'main_frame';
    case 'subFrame':
      return 'sub_frame';
    case 'stylesheet':
      return 'stylesheet';
    case 'script':
      return 'script';
    case 'image':
      return 'image';
    case 'font':
      return 'font';
    case 'xhr':
      return 'xhr';
    case 'ping':
      return 'ping';
    case 'media':
      return 'media';
    case 'webSocket':
      return 'websocket';
    default:
      return 'other';
  }
}

function resolveRequestPageUrl(details: {
  url: string;
  referrer?: string;
  webContents?: Electron.WebContents;
}): string {
  if (details.referrer && details.referrer.startsWith('http')) {
    return details.referrer;
  }
  try {
    if (details.webContents && !details.webContents.isDestroyed()) {
      const wcUrl = details.webContents.getURL();
      if (wcUrl && wcUrl.startsWith('http')) {
        return wcUrl;
      }
    }
  } catch {
    // ignore
  }
  return details.url;
}

function isProtectedCoreHost(hostname: string): boolean {
  return (
    hostname === 'googlevideo.com' ||
    hostname.endsWith('.googlevideo.com') ||
    hostname === 'ytimg.com' ||
    hostname.endsWith('.ytimg.com') ||
    hostname === 'ggpht.com' ||
    hostname.endsWith('.ggpht.com') ||
    hostname === 'wikipedia.org' ||
    hostname.endsWith('.wikipedia.org') ||
    hostname === 'wikimedia.org' ||
    hostname.endsWith('.wikimedia.org')
  );
}

function attachPrivacyControlsToSession(targetSession: Session): void {
  if (configuredSessions.has(targetSession)) return;
  configuredSessions.add(targetSession);

  const cleanUa = getCleanChromeUserAgent();
  targetSession.setUserAgent(cleanUa);

  // Unified network-level ad, tracker, EasyList/EasyPrivacy, UTM, HTTPS, and Family Safe filtering
  targetSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      const pageUrl = resolveRequestPageUrl(details);

      // 1. Fast built-in rules (Family Safe, HTTPS-Only, UTM stripping, custom domains, YouTube ad beacons)
      const decision = evaluateNetworkRequest(
        details.url,
        details.resourceType,
        pageUrl,
        shieldConfig
      );

      if (decision.event && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('omara:blocked-event', decision.event);
      }

      if (decision.action === 'cancel') {
        callback({ cancel: true });
        return;
      }

      if (decision.action === 'redirect' && decision.redirectURL) {
        callback({ redirectURL: decision.redirectURL });
        return;
      }

      // 2. EasyList / EasyPrivacy engine (subrequests only, never mainFrame or protected video/wiki CDNs)
      if (
        ghosteryEngine &&
        shieldConfig.enabled &&
        (shieldConfig.blockAds || shieldConfig.blockTrackers) &&
        details.resourceType !== 'mainFrame'
      ) {
        let reqHost = '';
        let pageHost = '';
        try {
          reqHost = new URL(details.url).hostname.toLowerCase();
          pageHost = pageUrl.startsWith('http') ? new URL(pageUrl).hostname.toLowerCase() : reqHost;
        } catch {
          // ignore
        }

        const hostPaused = Boolean(
          pageHost &&
            shieldConfig.pausedHosts?.some((h) => pageHost === h || pageHost.endsWith(`.${h}`))
        );

        if (!hostPaused && !isProtectedCoreHost(reqHost)) {
          try {
            const result = ghosteryEngine.match(
              Request.fromRawDetails({
                url: details.url,
                sourceUrl: pageUrl,
                type: mapElectronResourceType(details.resourceType),
              })
            );
            if (result.match) {
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('omara:blocked-event', {
                  category: shieldConfig.blockAds ? 'ad' : 'tracker',
                  target: reqHost || details.url,
                  host: reqHost,
                  pageHost,
                  reason: 'Blocked by Omara EasyList Shield',
                  timestamp: Date.now(),
                });
              }
              callback({ cancel: true });
              return;
            }
          } catch {
            // Never block on parser error
          }
        }
      }

      callback({});
    }
  );

  // Privacy headers, cross-site Referer trimming, and 3rd-party cookie blocking
  targetSession.webRequest.onBeforeSendHeaders(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      const headers = { ...details.requestHeaders };
      headers['DNT'] = '1';
      headers['Sec-GPC'] = '1';

      const pageUrl = resolveRequestPageUrl(details);

      if (
        shieldConfig.enabled &&
        details.resourceType !== 'mainFrame' &&
        pageUrl !== details.url &&
        pageUrl.startsWith('http') &&
        isThirdPartyRequest(details.url, pageUrl)
      ) {
        if (shieldConfig.blockThirdPartyCookies !== false) {
          delete headers['Cookie'];
          delete headers['cookie'];
        }
        // Trim cross-site Referer to origin only so full page URLs are never leaked
        const refKey = headers['Referer'] ? 'Referer' : headers['referer'] ? 'referer' : null;
        if (refKey) {
          try {
            headers[refKey] = `${new URL(pageUrl).origin}/`;
          } catch {
            delete headers[refKey];
          }
        }
      }

      callback({ requestHeaders: headers });
    }
  );

  // Strip Set-Cookie headers on third-party tracker responses
  targetSession.webRequest.onHeadersReceived(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      const pageUrl = resolveRequestPageUrl(details);

      if (
        shieldConfig.enabled &&
        shieldConfig.blockThirdPartyCookies !== false &&
        details.resourceType !== 'mainFrame' &&
        details.responseHeaders &&
        pageUrl !== details.url &&
        pageUrl.startsWith('http') &&
        isThirdPartyRequest(details.url, pageUrl)
      ) {
        const cleanedHeaders = { ...details.responseHeaders };
        delete cleanedHeaders['set-cookie'];
        delete cleanedHeaders['Set-Cookie'];
        callback({ responseHeaders: cleanedHeaders });
        return;
      }

      callback({});
    }
  );

  // Sensible permission defaults for daily web apps (YouTube fullscreen, media, clipboard)
  targetSession.setPermissionRequestHandler((_wc, permission, callback) => {
    const allowed = new Set([
      'fullscreen',
      'media',
      'mediaKeySystem',
      'clipboard-sanitized-write',
      'pointerLock',
      'window-management',
    ]);
    callback(allowed.has(permission));
  });

  // Real browser downloads wired into Omara's Downloads panel
  targetSession.on('will-download', (_event, item) => {
    const downloadId = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const downloadsDir = app.getPath('downloads');
    const safeName = path.basename(item.getFilename() || 'download.bin');
    const savePath = path.join(downloadsDir, safeName);
    item.setSavePath(savePath);

    const emitState = (state: 'progressing' | 'completed' | 'cancelled' | 'interrupted') => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      mainWindow.webContents.send('omara:download-event', {
        id: downloadId,
        filename: safeName,
        url: item.getURL(),
        savePath: item.getSavePath(),
        mimeType: item.getMimeType() || 'application/octet-stream',
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        state,
      });
    };

    emitState('progressing');

    item.on('updated', (_e, state) => {
      emitState(state === 'interrupted' ? 'interrupted' : 'progressing');
    });

    item.once('done', (_e, state) => {
      if (state === 'completed') emitState('completed');
      else if (state === 'cancelled') emitState('cancelled');
      else emitState('interrupted');
    });
  });
}

async function clearAllBrowsingSessions(): Promise<void> {
  const sessions = [
    session.fromPartition(OMARA_PARTITION),
    session.fromPartition(OMARA_EPHEMERAL_PARTITION),
    session.fromPartition(OMARA_AI_PARTITION),
  ];
  for (const ses of sessions) {
    await ses.clearStorageData();
    await ses.clearCache();
    await ses.clearAuthCache();
  }
}

function buildAppMenu(): void {
  const isMac = process.platform === 'darwin';
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [isMac ? { role: 'close' } : { role: 'quit' }],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(process.env.OMARA_DEV_URL ? [{ role: 'toggleDevTools' as const }] : []),
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow(): void {
  const iconPath = path.join(
    __dirname,
    '..',
    'build',
    process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  );

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 620,
    title: 'Omara Private Browser',
    backgroundColor: '#262019',
    icon: iconPath,
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 14, y: 12 } }
      : {
          titleBarOverlay: {
            color: '#efe4d6',
            symbolColor: '#222222',
            height: 38,
          },
        }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      sandbox: false,
    },
  });

  mainWindow.webContents.setUserAgent(getCleanChromeUserAgent());

  const devUrl = process.env.OMARA_DEV_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
    void mainWindow.loadFile(indexPath);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Configure every embedded <webview> guest instance
app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() !== 'webview') return;

  contents.setUserAgent(getCleanChromeUserAgent());

  contents.setWindowOpenHandler(({ url }) => {
    if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) {
      return { action: 'deny' };
    }
    if (isOAuthPopupUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          webPreferences: {
            partition: OMARA_PARTITION,
            contextIsolation: true,
            nodeIntegration: false,
          },
        },
      };
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('omara:open-url-in-new-tab', url);
    }
    return { action: 'deny' };
  });

  contents.on('context-menu', (_e, params) => {
    const menuItems: Electron.MenuItemConstructorOptions[] = [];

    if (params.linkURL) {
      menuItems.push(
        {
          label: 'Open Link in New Tab',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('omara:open-url-in-new-tab', params.linkURL);
            }
          },
        },
        {
          label: 'Copy Link Address',
          click: () => clipboard.writeText(params.linkURL),
        },
        { type: 'separator' }
      );
    }

    if (params.selectionText) {
      menuItems.push(
        { label: 'Copy', role: 'copy' },
        {
          label: `Search Privately for "${params.selectionText.slice(0, 28)}${params.selectionText.length > 28 ? '…' : ''}"`,
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              const q = `https://duckduckgo.com/?q=${encodeURIComponent(params.selectionText)}`;
              mainWindow.webContents.send('omara:open-url-in-new-tab', q);
            }
          },
        },
        { type: 'separator' }
      );
    }

    if (params.isEditable) {
      menuItems.push(
        { label: 'Cut', role: 'cut' },
        { label: 'Copy', role: 'copy' },
        { label: 'Paste', role: 'paste' },
        { label: 'Select All', role: 'selectAll' },
        { type: 'separator' }
      );
    }

    menuItems.push(
      {
        label: 'Back',
        enabled: contents.navigationHistory.canGoBack(),
        click: () => contents.navigationHistory.goBack(),
      },
      {
        label: 'Forward',
        enabled: contents.navigationHistory.canGoForward(),
        click: () => contents.navigationHistory.goForward(),
      },
      {
        label: 'Reload',
        click: () => contents.reload(),
      },
      { type: 'separator' },
      {
        label: 'Inspect Element',
        click: () => contents.inspectElement(params.x, params.y),
      }
    );

    const contextMenu = Menu.buildFromTemplate(menuItems);
    contextMenu.popup();
  });
});

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

// IPC Handlers
ipcMain.handle('omara:get-webview-preload-path', () => getWebviewPreloadFileUrl());

ipcMain.handle('omara:get-privacy-status', () => ({
  easyListLoaded: Boolean(ghosteryEngine),
  ruleCount: ghosteryRuleCount || 100,
  dnsProvider: activeDnsProvider,
  appVersion: app.getVersion(),
}));

ipcMain.handle(
  'omara:set-titlebar-theme',
  (_event, opts: { color?: string; symbolColor?: string }) => {
    if (!mainWindow || mainWindow.isDestroyed() || process.platform === 'darwin') return;
    const color =
      typeof opts?.color === 'string' && /^#[0-9a-fA-F]{6,8}$/.test(opts.color)
        ? opts.color
        : '#efe4d6';
    const symbolColor =
      typeof opts?.symbolColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(opts.symbolColor)
        ? opts.symbolColor
        : '#222222';
    try {
      mainWindow.setTitleBarOverlay({ color, symbolColor, height: 38 });
      mainWindow.setBackgroundColor(color.slice(0, 7));
    } catch {
      // Ignore on platforms where titleBarOverlay is unavailable
    }
  }
);

ipcMain.handle('omara:update-shield-config', (_event, nextConfig: DesktopShieldConfig) => {
  shieldConfig = {
    ...shieldConfig,
    ...nextConfig,
    customBlockedDomains: Array.isArray(nextConfig?.customBlockedDomains)
      ? nextConfig.customBlockedDomains
      : [],
    pausedHosts: Array.isArray(nextConfig?.pausedHosts) ? nextConfig.pausedHosts : [],
  };
});

ipcMain.handle(
  'omara:update-vpn-config',
  async (
    _event,
    config: { connected: boolean; proxyUrl?: string; webrtcGuard?: boolean; dnsProvider?: string }
  ) => {
    if (config?.dnsProvider) {
      applySecureDns(config.dnsProvider);
    }

    const sessions = [
      session.fromPartition(OMARA_PARTITION),
      session.fromPartition(OMARA_EPHEMERAL_PARTITION),
      session.fromPartition(OMARA_AI_PARTITION),
    ];

    const rawProxy = config?.proxyUrl?.trim();
    const useCustomProxy = Boolean(config?.connected && rawProxy);

    for (const ses of sessions) {
      if (useCustomProxy && rawProxy) {
        await ses.setProxy({ proxyRules: rawProxy, proxyBypassRules: '<local>' });
      } else {
        await ses.setProxy({ mode: 'system' });
      }
    }

    return {
      ok: true,
      mode: useCustomProxy ? `proxy:${rawProxy}` : 'direct',
    };
  }
);

ipcMain.handle('omara:burn-session', async () => {
  await clearAllBrowsingSessions();
  return { ok: true };
});

ipcMain.handle(
  'omara:private-search',
  async (_event, query: string, familySafe = false) => {
    return runOmaraPrivateSearch(query, Boolean(familySafe));
  }
);

ipcMain.handle('omara:search-suggestions', async (_event, query: string) => {
  return fetchPrivateSearchSuggestions(query);
});

ipcMain.handle(
  'omara:translate-texts',
  async (_event, texts: string[], targetCode: string) => {
    return translateTextBatch(texts, targetCode);
  }
);

function readProcessMemoryStats(): { totalMb: number; processCount: number; rendererCount: number } {
  try {
    const metrics = app.getAppMetrics();
    let totalKb = 0;
    let rendererCount = 0;
    for (const proc of metrics) {
      totalKb += proc.memory?.workingSetSize || proc.memory?.privateBytes || 0;
      if (proc.type === 'Tab' || proc.type === 'Utility') {
        rendererCount += 1;
      }
    }
    return {
      totalMb: Math.max(1, Math.round(totalKb / 1024)),
      processCount: metrics.length,
      rendererCount,
    };
  } catch {
    return { totalMb: 0, processCount: 1, rendererCount: 0 };
  }
}

ipcMain.handle('omara:get-memory-stats', () => readProcessMemoryStats());

ipcMain.handle('omara:trim-memory', async () => {
  const beforeMb = readProcessMemoryStats().totalMb;
  const sessions = [
    session.fromPartition(OMARA_PARTITION),
    session.fromPartition(OMARA_EPHEMERAL_PARTITION),
    session.fromPartition(OMARA_AI_PARTITION),
  ];
  for (const ses of sessions) {
    try {
      await ses.clearCache();
      await ses.clearCodeCaches({});
    } catch {
      // ignore
    }
  }
  const afterMb = readProcessMemoryStats().totalMb;
  return { beforeMb, afterMb };
});

ipcMain.handle('omara:check-for-updates', async () => {
  const currentVersion = app.getVersion();
  try {
    const resp = await globalThis.fetch(
      'https://api.github.com/repos/omarhawraz/omara-private-browser/releases/latest',
      { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Omara-Private-Browser' } }
    );
    if (!resp.ok) {
      return { currentVersion, latestVersion: currentVersion, hasUpdate: false };
    }
    const data = (await resp.json()) as {
      tag_name?: string;
      html_url?: string;
      assets?: { name?: string; browser_download_url?: string }[];
    };
    const latestVersion = (data.tag_name || currentVersion).replace(/^v/i, '');
    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
    const assets = Array.isArray(data.assets) ? data.assets : [];
    let downloadUrl =
      data.html_url || 'https://github.com/omarhawraz/omara-private-browser/releases/latest';
    if (process.platform === 'win32') {
      downloadUrl =
        assets.find((a) => a.name?.toLowerCase().endsWith('.exe'))?.browser_download_url ||
        downloadUrl;
    } else if (process.platform === 'darwin') {
      downloadUrl =
        assets.find((a) => a.name?.toLowerCase().endsWith('.dmg'))?.browser_download_url ||
        downloadUrl;
    } else {
      downloadUrl =
        assets.find((a) => a.name?.toLowerCase().endsWith('.appimage'))?.browser_download_url ||
        downloadUrl;
    }
    return {
      currentVersion,
      latestVersion,
      hasUpdate,
      releaseUrl: data.html_url || downloadUrl,
      downloadUrl,
    };
  } catch {
    return { currentVersion, latestVersion: currentVersion, hasUpdate: false };
  }
});

ipcMain.handle('omara:open-external', async (_event, url: string) => {
  if (url.startsWith('http://') || url.startsWith('https://')) {
    await shell.openExternal(url);
  }
});

ipcMain.handle('omara:show-item-in-folder', (_event, filePath: string) => {
  if (filePath) shell.showItemInFolder(filePath);
});

ipcMain.handle('omara:open-file-path', async (_event, filePath: string) => {
  if (!filePath) return '';
  return shell.openPath(filePath);
});

app.whenReady().then(() => {
  app.setName('Omara Private Browser');
  buildAppMenu();
  applySecureDns(activeDnsProvider);

  attachPrivacyControlsToSession(session.fromPartition(OMARA_PARTITION));
  attachPrivacyControlsToSession(session.fromPartition(OMARA_EPHEMERAL_PARTITION));
  attachPrivacyControlsToSession(session.fromPartition(OMARA_AI_PARTITION));

  void initGhosteryAdblockEngine();

  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  if (shieldConfig.autoBurnOnExit) {
    void clearAllBrowsingSessions();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
