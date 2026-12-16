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
import path from 'path';
import { pathToFileURL } from 'url';
import {
  evaluateNetworkRequest,
  type DesktopShieldConfig,
} from './adblock';

const OMARA_PARTITION = 'persist:omara';
const OMARA_EPHEMERAL_PARTITION = 'omara-ephemeral';

let mainWindow: BrowserWindow | null = null;

let shieldConfig: DesktopShieldConfig = {
  enabled: true,
  blockAds: true,
  blockTrackers: true,
  blockSocial: true,
  blockCookieNags: true,
  stripUtm: true,
  httpsOnly: true,
  familySafe: false,
  customBlockedDomains: [],
  pausedHosts: [],
};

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
  const preloadPath = path.join(__dirname, 'webview-preload.cjs');
  return pathToFileURL(preloadPath).toString();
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

function attachPrivacyControlsToSession(targetSession: Session): void {
  if (configuredSessions.has(targetSession)) return;
  configuredSessions.add(targetSession);

  const cleanUa = getCleanChromeUserAgent();
  targetSession.setUserAgent(cleanUa);

  // Real network-level ad, tracker, social, UTM, HTTPS, and Family Safe filtering
  targetSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      const pageUrl =
        details.webContents && !details.webContents.isDestroyed()
          ? details.webContents.getURL()
          : details.referrer || details.url;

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

      callback({});
    }
  );

  // Send standard privacy headers without breaking site compatibility
  targetSession.webRequest.onBeforeSendHeaders(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      const headers = { ...details.requestHeaders };
      headers['DNT'] = '1';
      headers['Sec-GPC'] = '1';
      callback({ requestHeaders: headers });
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

  // Open normal new-window links as new Omara tabs; allow OAuth login popups natively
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

  // Native right-click context menu on web pages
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

// IPC Handlers
ipcMain.handle('omara:get-webview-preload-path', () => getWebviewPreloadFileUrl());

ipcMain.handle(
  'omara:set-titlebar-theme',
  (_event, opts: { color?: string; symbolColor?: string }) => {
    if (!mainWindow || mainWindow.isDestroyed() || process.platform === 'darwin') return;
    const color = typeof opts?.color === 'string' && /^#[0-9a-fA-F]{6,8}$/.test(opts.color)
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
    config: { connected: boolean; proxyUrl?: string; webrtcGuard?: boolean }
  ) => {
    const sessions = [
      session.fromPartition(OMARA_PARTITION),
      session.fromPartition(OMARA_EPHEMERAL_PARTITION),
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
  const sessions = [
    session.fromPartition(OMARA_PARTITION),
    session.fromPartition(OMARA_EPHEMERAL_PARTITION),
  ];
  for (const ses of sessions) {
    await ses.clearStorageData();
    await ses.clearCache();
    await ses.clearAuthCache();
  }
  return { ok: true };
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

  attachPrivacyControlsToSession(session.fromPartition(OMARA_PARTITION));
  attachPrivacyControlsToSession(session.fromPartition(OMARA_EPHEMERAL_PARTITION));

  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
