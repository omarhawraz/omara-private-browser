import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ChevronDown,
  Columns2,
  Download,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Flame,
  FolderOpen,
  Globe,
  History,
  Home,
  KeyRound,
  Languages,
  Lock,
  Moon,
  MoreVertical,
  Palette,
  Pin,
  Plus,
  Puzzle,
  RotateCw,
  Rows2,
  Scissors,
  Settings,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Star,
  StickyNote,
  Sun,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  BookmarkItem,
  BrowserFocusMode,
  BrowserLayoutConfig,
  BrowserTab,
  ClosedTabRecord,
  CustomAiProvider,
  DocBlock,
  DownloadRecord,
  EncryptedVaultBlob,
  ExtensionId,
  ExtensionMeta,
  HistoryEntry,
  LocalFileRecord,
  PasswordEntry,
  ReaderBlock,
  SearchEngineConfig,
  SearchPageData,
  SessionShieldStats,
  ShieldConfig,
  StickyNoteItem,
  TextScale,
  TranslatedWebContent,
  TranslationConfig,
  VpnConfig,
  WebPageData,
} from './types/browser';
import {
  ACCENT_THEMES,
  BROWSER_FOCUS_PROFILES,
  buildSearchEngineUrl,
  clearAllBrowserStorage,
  DEFAULT_BOOKMARKS,
  DEFAULT_EXTENSIONS,
  DEFAULT_LAYOUT_CONFIG,
  DEFAULT_SEARCH_ENGINE_CONFIG,
  DEFAULT_SHIELD_CONFIG,
  DEFAULT_TRANSLATION_CONFIG,
  DEFAULT_VPN_CONFIG,
  loadLocalJson,
  resolveTranslationLanguage,
  saveLocalJson,
  STARTER_FILES,
  STARTER_NOTES,
  STORAGE_KEYS,
  VPN_NODES,
} from './utils/storage';
import {
  decryptVaultEntries,
  deriveVaultKey,
  encryptVaultEntries,
  findMatchingCredentials,
  generateSaltBase64,
} from './utils/passwordCrypto';
import {
  clearAllDownloadBytes,
  concatUint8Arrays,
  deleteDownloadBytes,
  inspectDownloadedFile,
  loadDownloadBytes,
  sanitizeDownloadFilename,
  saveDownloadBytes,
} from './utils/downloadEngine';
import { parseCsvText, parseXlsxFile } from './utils/spreadsheetEngine';
import { parseDocxFile, parseMarkdownOrText } from './utils/documentEngine';
import NewTabView from './components/NewTabView';
import WebPageView from './components/WebPageView';
import NativeWebView, { type NativeWebViewController } from './components/NativeWebView';
import SearchResultsView from './components/SearchResultsView';
const SheetCraftView = lazy(() => import('./components/SheetCraftView'));
const DocStudioView = lazy(() => import('./components/DocStudioView'));
const VaultDeskView = lazy(() => import('./components/VaultDeskView'));
import StickyNotesDrawer from './components/StickyNotesDrawer';
const SettingsView = lazy(() => import('./components/SettingsView'));
const PasswordVaultView = lazy(() => import('./components/PasswordVaultView'));
import PasswordPopover from './components/PasswordPopover';
import HistoryView, { HistoryPopover } from './components/HistoryView';
import DownloadsView, { DownloadPopover } from './components/DownloadsView';
import {
  ExtensionsPageView,
  ShieldsPageView,
} from './components/ShieldsAndExtensionsView';
import ExtensionsPopover from './components/ExtensionsPopover';
import { ShieldPopover, TranslatePopover, VpnPopover } from './components/ToolbarPopovers';
import CustomizeChromePanel from './components/CustomizeChromePanel';
import BrowserMenuPopover from './components/BrowserMenuPopover';
import OmaraLogo from './components/OmaraLogo';
import TabSearchPopover from './components/TabSearchPopover';
import AiSidePanel, { BUILT_IN_AI_PROVIDERS } from './components/AiSidePanel';
import CommandPalette from './components/CommandPalette';
import SearchSuggestionsDropdown, {
  type SuggestionRow,
  useSearchSuggestions,
} from './components/SearchSuggestionsDropdown';
import BurnOverlay from './components/BurnOverlay';
import SwipeGestureOverlay, { type SwipeGestureState } from './components/SwipeGestureOverlay';
import FindInPageBar from './components/FindInPageBar';
import TabContextMenu from './components/TabContextMenu';
import { buildThemeCssVars, resolveBrowserTheme } from './utils/browserTheme';
import { parseBookmarksHtml } from './utils/bookmarkImport';
import type { DesktopUpdateCheckResult } from './types/electron';

function resolveInternalKind(url: string): BrowserTab['kind'] {
  if (url === 'omara://newtab') return 'newtab';
  if (url.startsWith('omara://sheets')) return 'sheets';
  if (url.startsWith('omara://docs')) return 'docs';
  if (url.startsWith('omara://vault')) return 'vault';
  if (url.startsWith('omara://pdf')) return 'pdf';
  if (url.startsWith('omara://shields')) return 'shields';
  if (url.startsWith('omara://extensions')) return 'extensions';
  if (url.startsWith('omara://settings')) return 'settings';
  if (url.startsWith('omara://passwords')) return 'passwords';
  if (url.startsWith('omara://history')) return 'history';
  if (url.startsWith('omara://downloads')) return 'downloads';
  if (url.startsWith('omara://search')) return 'search';
  return 'web';
}

function createTab(
  url = 'omara://newtab',
  title = 'Home'
): BrowserTab {
  return {
    id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: resolveInternalKind(url),
    title,
    url,
    history: [url],
    historyIndex: 0,
    loading: false,
    error: null,
    viewMode: 'sandbox',
    webData: null,
    searchData: null,
  };
}

function looksLikeUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  if (/^omara:\/\//i.test(trimmed)) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/\s/.test(trimmed)) return false;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed);
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    loadLocalJson<boolean>(STORAGE_KEYS.theme, false)
  );
  const [ephemeral, setEphemeral] = useState<boolean>(() =>
    loadLocalJson<boolean>(STORAGE_KEYS.ephemeral, false)
  );
  const [textScale, setTextScale] = useState<TextScale>(() =>
    loadLocalJson<TextScale>(STORAGE_KEYS.textScale, 'normal')
  );
  const [shields, setShields] = useState<ShieldConfig>(() => ({
    ...DEFAULT_SHIELD_CONFIG,
    ...loadLocalJson<Partial<ShieldConfig>>(STORAGE_KEYS.shields, DEFAULT_SHIELD_CONFIG),
  }));
  const [vpn, setVpn] = useState<VpnConfig>(() =>
    loadLocalJson<VpnConfig>(STORAGE_KEYS.vpn, DEFAULT_VPN_CONFIG)
  );
  const [translationConfig, setTranslationConfig] = useState<TranslationConfig>(() => ({
    ...DEFAULT_TRANSLATION_CONFIG,
    ...loadLocalJson<Partial<TranslationConfig>>(
      STORAGE_KEYS.translation,
      DEFAULT_TRANSLATION_CONFIG
    ),
  }));
  const [searchEngineConfig, setSearchEngineConfig] = useState<SearchEngineConfig>(() => ({
    ...DEFAULT_SEARCH_ENGINE_CONFIG,
    ...loadLocalJson<Partial<SearchEngineConfig>>(
      STORAGE_KEYS.searchEngine,
      DEFAULT_SEARCH_ENGINE_CONFIG
    ),
  }));
  const [extensions, setExtensions] = useState<ExtensionMeta[]>(() => {
    const saved = loadLocalJson<ExtensionMeta[]>(STORAGE_KEYS.extensions, DEFAULT_EXTENSIONS);
    const missing = DEFAULT_EXTENSIONS.filter((d) => !saved.some((s) => s.id === d.id));
    return missing.length ? [...saved, ...missing] : saved;
  });
  const [pausedExtensionHosts, setPausedExtensionHosts] = useState<string[]>(() =>
    loadLocalJson<string[]>(STORAGE_KEYS.pausedExtensionHosts, [])
  );
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() =>
    loadLocalJson<BookmarkItem[]>(STORAGE_KEYS.bookmarks, DEFAULT_BOOKMARKS)
  );
  const [files, setFiles] = useState<LocalFileRecord[]>(() =>
    loadLocalJson<LocalFileRecord[]>(STORAGE_KEYS.files, STARTER_FILES)
  );
  const [layout, setLayout] = useState<BrowserLayoutConfig>(() => ({
    ...DEFAULT_LAYOUT_CONFIG,
    ...loadLocalJson<Partial<BrowserLayoutConfig>>(STORAGE_KEYS.layout, DEFAULT_LAYOUT_CONFIG),
  }));
  const [stickyNotes, setStickyNotes] = useState<StickyNoteItem[]>(() =>
    loadLocalJson<StickyNoteItem[]>(STORAGE_KEYS.notes, STARTER_NOTES)
  );
  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>(() =>
    loadLocalJson<HistoryEntry[]>(STORAGE_KEYS.history, [])
  );
  const [historyPaused, setHistoryPaused] = useState<boolean>(() =>
    loadLocalJson<boolean>(STORAGE_KEYS.historyPaused, false)
  );
  const [closedTabs, setClosedTabs] = useState<ClosedTabRecord[]>([]);
  const [downloads, setDownloads] = useState<DownloadRecord[]>(() => {
    const saved = loadLocalJson<DownloadRecord[]>(STORAGE_KEYS.downloads, []);
    return saved.map((d) =>
      d.status === 'downloading' || d.status === 'queued'
        ? { ...d, status: 'paused', speedBps: 0 }
        : d
    );
  });
  const downloadControllersRef = useRef<
    Map<string, { controller: AbortController; action: 'pause' | 'cancel' | null }>
  >(new Map());
  const translationAbortRef = useRef<Map<string, AbortController>>(new Map());
  const translationCacheRef = useRef<Map<string, TranslatedWebContent>>(new Map());

  const [tabs, setTabs] = useState<BrowserTab[]>(() => [
    createTab('omara://newtab', 'Home'),
  ]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);
  const [tabTransition, setTabTransition] = useState<'idle' | 'forward' | 'backward' | 'new'>('idle');
  const [addressDraft, setAddressDraft] = useState<string>('');
  const [omniboxFocused, setOmniboxFocused] = useState<boolean>(false);
  const [omniboxSelectedIdx, setOmniboxSelectedIdx] = useState<number>(-1);
  const [openPopover, setOpenPopover] = useState<
    | 'shields'
    | 'vpn'
    | 'translate'
    | 'passwords'
    | 'history'
    | 'downloads'
    | 'extensions'
    | 'fire'
    | 'tabsearch'
    | 'menu'
    | null
  >(null);
  const [showCustomizePanel, setShowCustomizePanel] = useState<boolean>(false);
  const [showAiPanel, setShowAiPanel] = useState<boolean>(false);
  const [pendingAiPrompt, setPendingAiPrompt] = useState<{ text: string; nonce: number } | null>(
    null
  );
  const [selectedAiProvider, setSelectedAiProvider] = useState<string>(() => {
    const saved = loadLocalJson<string>(STORAGE_KEYS.aiProvider, 'duckai');
    return !saved || saved === 'assistant' ? 'duckai' : saved;
  });
  const [customAiProviders, setCustomAiProviders] = useState<CustomAiProvider[]>(() =>
    loadLocalJson<CustomAiProvider[]>(STORAGE_KEYS.customAiProviders, [])
  );
  const omniboxSuggestions = useSearchSuggestions(
    addressDraft,
    omniboxFocused,
    bookmarks,
    historyEntries
  );
  const handleAskAiFromSearch = useCallback((prompt: string) => {
    const clean = prompt.trim();
    if (!clean) return;
    setSelectedAiProvider('duckai');
    setPendingAiPrompt({ text: clean, nonce: Date.now() });
    setShowAiPanel(true);
  }, []);
  const [showCommandPalette, setShowCommandPalette] = useState<boolean>(false);
  const [updateInfo, setUpdateInfo] = useState<DesktopUpdateCheckResult | null>(null);
  const bookmarkImportInputRef = useRef<HTMLInputElement>(null);
  const [showNotesDrawer, setShowNotesDrawer] = useState<boolean>(false);
  const [showMobileTabs, setShowMobileTabs] = useState<boolean>(false);
  const [mobileTabQuery, setMobileTabQuery] = useState<string>('');
  const [splitPane, setSplitPane] = useState<null | 'docs' | 'sheets' | 'vault'>(null);
  const [splitFileId, setSplitFileId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Offline AES-256-GCM Encrypted Password Vault state (master key & decrypted entries live only in memory)
  const [encryptedVaultBlob, setEncryptedVaultBlob] = useState<EncryptedVaultBlob | null>(() =>
    loadLocalJson<EncryptedVaultBlob | null>(STORAGE_KEYS.passwordVault, null)
  );
  const [vaultUnlocked, setVaultUnlocked] = useState<boolean>(false);
  const [vaultEntries, setVaultEntries] = useState<PasswordEntry[]>([]);
  const [autoLockMinutes, setAutoLockMinutes] = useState<number>(15);
  const [autofilledByTab, setAutofilledByTab] = useState<Record<string, PasswordEntry | null>>({});
  const vaultKeyRef = useRef<CryptoKey | null>(null);
  const vaultSaltRef = useRef<string | null>(null);

  const [stats, setStats] = useState<SessionShieldStats>({
    pagesCleaned: 0,
    adsBlocked: 0,
    trackersBlocked: 0,
    cookieNagsRemoved: 0,
    utmParamsStripped: 0,
    scriptsIsolated: 0,
  });

  const omniboxRef = useRef<HTMLInputElement>(null);
  const isDesktopApp = Boolean(typeof window !== 'undefined' && window.omaraDesktop?.isDesktop);
  const [webviewPreloadUrl, setWebviewPreloadUrl] = useState<string>('');
  const nativeControllersRef = useRef<Map<string, NativeWebViewController>>(new Map());
  const registerNativeController = useCallback(
    (tabId: string, controller: NativeWebViewController | null) => {
      if (controller) {
        nativeControllersRef.current.set(tabId, controller);
      } else {
        nativeControllersRef.current.delete(tabId);
      }
    },
    []
  );

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );

  const activeNode = useMemo(
    () => VPN_NODES.find((n) => n.id === vpn.selectedNodeId) || VPN_NODES[0],
    [vpn.selectedNodeId]
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 2600);
  }, []);

  const themePalette = useMemo(
    () =>
      resolveBrowserTheme(
        layout.themeId,
        layout.customThemeColor,
        darkMode,
        layout.newTabStyle,
        ephemeral
      ),
    [layout.themeId, layout.customThemeColor, darkMode, layout.newTabStyle, ephemeral]
  );

  // Sync light/dark class & live custom color theme CSS variables on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode || ephemeral);
    saveLocalJson(STORAGE_KEYS.theme, darkMode, ephemeral);
  }, [darkMode, ephemeral]);

  const isMacDesktop = Boolean(isDesktopApp && window.omaraDesktop?.platform === 'darwin');

  useEffect(() => {
    const vars = buildThemeCssVars(themePalette);
    const root = document.documentElement;
    Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
    if (isDesktopApp && window.omaraDesktop?.setTitleBarTheme) {
      const topUsesFrame = layout.tabsPosition === 'top';
      void window.omaraDesktop.setTitleBarTheme({
        color: topUsesFrame ? themePalette.frame : themePalette.toolbar,
        symbolColor: topUsesFrame ? themePalette.frameText : themePalette.toolbarText,
      });
    }
  }, [themePalette, isDesktopApp, layout.tabsPosition]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.textScale, textScale, ephemeral);
  }, [textScale, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.ephemeral, ephemeral, false);
  }, [ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.shields, shields, ephemeral);
  }, [shields, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.vpn, vpn, ephemeral);
  }, [vpn, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.translation, translationConfig, ephemeral);
  }, [translationConfig, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.extensions, extensions, ephemeral);
  }, [extensions, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.pausedExtensionHosts, pausedExtensionHosts, ephemeral);
  }, [pausedExtensionHosts, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.bookmarks, bookmarks, ephemeral);
  }, [bookmarks, ephemeral]);

  useEffect(() => {
    const compact = files.filter((f) => f.kind !== 'pdf');
    saveLocalJson(STORAGE_KEYS.files, compact, ephemeral);
  }, [files, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.notes, stickyNotes, ephemeral);
  }, [stickyNotes, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.layout, layout, ephemeral);
  }, [layout, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.history, historyEntries.slice(0, 500), ephemeral);
  }, [historyEntries, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.historyPaused, historyPaused, ephemeral);
  }, [historyPaused, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.downloads, downloads.slice(0, 80), ephemeral);
  }, [downloads, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.aiProvider, selectedAiProvider, ephemeral);
  }, [selectedAiProvider, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.customAiProviders, customAiProviders, ephemeral);
  }, [customAiProviders, ephemeral]);

  useEffect(() => {
    saveLocalJson(STORAGE_KEYS.searchEngine, searchEngineConfig, ephemeral);
  }, [searchEngineConfig, ephemeral]);

  const runDownloadLoop = useCallback(
    async (id: string, targetUrl: string, startFresh: boolean) => {
      const ctrl = new AbortController();
      downloadControllersRef.current.set(id, { controller: ctrl, action: null });

      let buffer: Uint8Array = startFresh
        ? new Uint8Array(0)
        : (await loadDownloadBytes(id)) || new Uint8Array(0);
      let currentUrl = targetUrl;
      let latestFilename = '';
      let latestMime = 'application/octet-stream';

      setDownloads((prev) =>
        prev.map((d) =>
          d.id === id
            ? {
                ...d,
                status: 'downloading',
                error: null,
                receivedBytes: buffer.byteLength,
                updatedAt: Date.now(),
              }
            : d
        )
      );

      try {
        while (true) {
          const entryCtrl = downloadControllersRef.current.get(id);
          if (!entryCtrl || entryCtrl.action) break;

          const chunkStartedAt = performance.now();
          const resp = await fetch('/api/download/chunk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
              url: currentUrl,
              startByte: buffer.byteLength,
              chunkSize: 131_072, // 128 KB chunks for responsive pause/resume & progress
              familySafe: shields.familySafe,
              customBlockedDomains: shields.customBlockedDomains,
            }),
          });

          if (resp.status === 204) {
            break;
          }

          if (!resp.ok) {
            let errMsg = `Download failed (HTTP ${resp.status}).`;
            try {
              const payload = (await resp.json()) as { error?: string };
              if (payload?.error) errMsg = payload.error;
            } catch {
              // keep generic status error
            }
            throw new Error(errMsg);
          }

          const finalUrlHeader = resp.headers.get('x-omara-final-url');
          if (finalUrlHeader) {
            try {
              currentUrl = decodeURIComponent(finalUrlHeader);
            } catch {
              // ignore decode issue
            }
          }

          const filenameHeader = resp.headers.get('x-omara-filename');
          if (filenameHeader) {
            try {
              latestFilename = sanitizeDownloadFilename(decodeURIComponent(filenameHeader));
            } catch {
              // fallback
            }
          }

          const mimeHeader = resp.headers.get('x-omara-content-type');
          if (mimeHeader) latestMime = mimeHeader;

          const totalHeader = Number(resp.headers.get('x-omara-total-bytes') || '-1');
          const totalBytes = Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : null;
          const resumable = resp.headers.get('x-omara-resumable') === '1';
          const isComplete = resp.headers.get('x-omara-is-complete') === '1';
          const rangeStart = Number(resp.headers.get('x-omara-range-start') || '0');

          const chunkBuf = new Uint8Array(await resp.arrayBuffer());
          const elapsedSec = Math.max(0.05, (performance.now() - chunkStartedAt) / 1000);
          const speedBps = Math.round(chunkBuf.byteLength / elapsedSec);

          if (rangeStart === 0 && !resumable) {
            buffer = chunkBuf;
          } else {
            buffer = concatUint8Arrays(buffer, chunkBuf);
          }

          if (!ephemeral) {
            await saveDownloadBytes(id, buffer);
          }

          let hostLabel = 'web';
          try {
            hostLabel = new URL(currentUrl).hostname;
          } catch {
            // keep default
          }

          setDownloads((prev) =>
            prev.map((d) =>
              d.id === id
                ? {
                    ...d,
                    url: currentUrl,
                    host: hostLabel,
                    filename: latestFilename || d.filename,
                    mimeType: latestMime || d.mimeType,
                    receivedBytes: buffer.byteLength,
                    totalBytes: totalBytes ?? (isComplete ? buffer.byteLength : d.totalBytes),
                    resumable,
                    speedBps,
                    updatedAt: Date.now(),
                  }
                : d
            )
          );

          if (isComplete || chunkBuf.byteLength === 0) {
            break;
          }
        }

        const finalCtrlState = downloadControllersRef.current.get(id);
        if (finalCtrlState?.action === 'pause') {
          if (!ephemeral) await saveDownloadBytes(id, buffer);
          setDownloads((prev) =>
            prev.map((d) =>
              d.id === id
                ? { ...d, status: 'paused', speedBps: 0, updatedAt: Date.now() }
                : d
            )
          );
          return;
        }
        if (finalCtrlState?.action === 'cancel') {
          await deleteDownloadBytes(id);
          setDownloads((prev) =>
            prev.map((d) =>
              d.id === id
                ? { ...d, status: 'canceled', receivedBytes: 0, speedBps: 0, updatedAt: Date.now() }
                : d
            )
          );
          return;
        }

        await saveDownloadBytes(id, buffer);
        const finalName =
          latestFilename ||
          sanitizeDownloadFilename(currentUrl.split('/').pop() || 'downloaded_file');
        const report = await inspectDownloadedFile(buffer, finalName, latestMime);

        setDownloads((prev) =>
          prev.map((d) =>
            d.id === id
              ? {
                  ...d,
                  filename: finalName,
                  mimeType: latestMime,
                  status: 'completed',
                  receivedBytes: buffer.byteLength,
                  totalBytes: buffer.byteLength,
                  speedBps: 0,
                  completedAt: Date.now(),
                  updatedAt: Date.now(),
                  inspection: report,
                }
              : d
          )
        );
        showToast(
          report.riskLevel === 'high-risk'
            ? `Downloaded ${finalName} — flagged high risk, inspect before opening.`
            : `Downloaded & verified ${finalName}`
        );
      } catch (err) {
        const stateAfter = downloadControllersRef.current.get(id);
        if (stateAfter?.action === 'pause') {
          if (!ephemeral) await saveDownloadBytes(id, buffer);
          setDownloads((prev) =>
            prev.map((d) =>
              d.id === id
                ? { ...d, status: 'paused', speedBps: 0, updatedAt: Date.now() }
                : d
            )
          );
          return;
        }
        if (stateAfter?.action === 'cancel') {
          await deleteDownloadBytes(id);
          setDownloads((prev) =>
            prev.map((d) =>
              d.id === id
                ? { ...d, status: 'canceled', receivedBytes: 0, speedBps: 0, updatedAt: Date.now() }
                : d
            )
          );
          return;
        }
        const message = err instanceof Error ? err.message : 'Download interrupted.';
        setDownloads((prev) =>
          prev.map((d) =>
            d.id === id
              ? { ...d, status: 'failed', speedBps: 0, error: message, updatedAt: Date.now() }
              : d
          )
        );
        showToast(message);
      } finally {
        downloadControllersRef.current.delete(id);
      }
    },
    [ephemeral, shields.customBlockedDomains, shields.familySafe, showToast]
  );

  const handleStartDownload = useCallback(
    (rawUrl: string) => {
      const trimmed = rawUrl.trim();
      if (!trimmed) return;
      const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      let parsed: URL;
      try {
        parsed = new URL(normalized);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new Error('Only HTTP and HTTPS downloads are supported.');
        }
      } catch {
        showToast('Please enter a valid http:// or https:// file URL.');
        return;
      }

      const id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const guessName = sanitizeDownloadFilename(
        decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() || `${parsed.hostname}.file`)
      );
      const record: DownloadRecord = {
        id,
        filename: guessName,
        url: parsed.toString(),
        host: parsed.hostname,
        mimeType: 'application/octet-stream',
        status: 'queued',
        receivedBytes: 0,
        totalBytes: null,
        resumable: true,
        speedBps: 0,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        source: 'remote',
        inspection: null,
      };
      setDownloads((prev) => [record, ...prev]);
      showToast(`Starting download: ${guessName}`);
      void runDownloadLoop(id, parsed.toString(), true);
    },
    [runDownloadLoop, showToast]
  );

  const handlePauseDownload = useCallback((id: string) => {
    void window.omaraDesktop?.controlDownload?.(id, 'pause');
    const active = downloadControllersRef.current.get(id);
    if (active) {
      active.action = 'pause';
      active.controller.abort();
    } else {
      setDownloads((prev) =>
        prev.map((d) => (d.id === id ? { ...d, status: 'paused', speedBps: 0 } : d))
      );
    }
  }, []);

  const handleResumeDownload = useCallback(
    (id: string) => {
      const target = downloads.find((d) => d.id === id);
      if (!target || target.source !== 'remote') return;
      if (target.savePath && window.omaraDesktop?.controlDownload) {
        void window.omaraDesktop.controlDownload(id, 'resume');
        setDownloads((prev) =>
          prev.map((d) => (d.id === id ? { ...d, status: 'downloading' } : d))
        );
        return;
      }
      void runDownloadLoop(id, target.url, !target.resumable);
    },
    [downloads, runDownloadLoop]
  );

  const handleCancelDownload = useCallback((id: string) => {
    void window.omaraDesktop?.controlDownload?.(id, 'cancel');
    const active = downloadControllersRef.current.get(id);
    if (active) {
      active.action = 'cancel';
      active.controller.abort();
    } else {
      void deleteDownloadBytes(id);
      setDownloads((prev) =>
        prev.map((d) =>
          d.id === id ? { ...d, status: 'canceled', receivedBytes: 0, speedBps: 0 } : d
        )
      );
    }
  }, []);

  const handleRetryDownload = useCallback(
    (id: string) => {
      const target = downloads.find((d) => d.id === id);
      if (!target || target.source !== 'remote') return;
      if (isDesktopApp && target.url.startsWith('http')) {
        const ctrl = nativeControllersRef.current.get(activeTabId);
        if (ctrl) {
          ctrl.navigate(target.url);
          return;
        }
      }
      void runDownloadLoop(id, target.url, true);
    },
    [activeTabId, downloads, isDesktopApp, runDownloadLoop]
  );

  const handleDeleteDownload = useCallback((id: string) => {
    const active = downloadControllersRef.current.get(id);
    if (active) {
      active.action = 'cancel';
      active.controller.abort();
    }
    void deleteDownloadBytes(id);
    setDownloads((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const handleClearFinishedDownloads = useCallback(() => {
    setDownloads((prev) => {
      prev
        .filter((d) => d.status === 'completed' || d.status === 'canceled' || d.status === 'failed')
        .forEach((d) => void deleteDownloadBytes(d.id));
      return prev.filter((d) => d.status === 'downloading' || d.status === 'paused' || d.status === 'queued');
    });
    showToast('Cleared finished downloads from local storage.');
  }, [showToast]);

  const handleInspectLocalFiles = useCallback(
    async (fileList: FileList) => {
      const added: DownloadRecord[] = [];
      for (const file of Array.from(fileList)) {
        try {
          if (file.size > 20 * 1024 * 1024) {
            showToast(`${file.name} exceeds the 20 MB offline inspector limit.`);
            continue;
          }
          const bytes = new Uint8Array(await file.arrayBuffer());
          const id = `dl-local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const safeName = sanitizeDownloadFilename(file.name);
          const mime = file.type || 'application/octet-stream';
          await saveDownloadBytes(id, bytes);
          const report = await inspectDownloadedFile(bytes, safeName, mime);
          added.push({
            id,
            filename: safeName,
            url: `local://${safeName}`,
            host: 'Local Device',
            mimeType: mime,
            status: 'completed',
            receivedBytes: bytes.byteLength,
            totalBytes: bytes.byteLength,
            resumable: false,
            speedBps: 0,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            completedAt: Date.now(),
            source: 'local-inspect',
            inspection: report,
          });
        } catch {
          showToast(`Could not inspect ${file.name}`);
        }
      }
      if (added.length > 0) {
        setDownloads((prev) => [...added, ...prev]);
        showToast(`Inspected ${added[0].filename} offline (SHA-256 & magic bytes).`);
      }
    },
    [showToast]
  );

  const recordHistoryVisit = useCallback(
    (entry: {
      url: string;
      title: string;
      host: string;
      kind: 'web' | 'search' | 'internal';
      adsBlocked?: number;
    }) => {
      if (ephemeral || historyPaused) return;
      if (entry.url === 'omara://newtab' || entry.url.startsWith('omara://history')) return;
      const now = Date.now();
      setHistoryEntries((prev) => {
        const latest = prev[0];
        if (latest && latest.url === entry.url && now - latest.visitedAt < 60_000) {
          const updated: HistoryEntry = {
            ...latest,
            title: entry.title || latest.title,
            host: entry.host || latest.host,
            visitedAt: now,
            visitCount: latest.visitCount + 1,
            adsBlocked:
              typeof entry.adsBlocked === 'number' ? entry.adsBlocked : latest.adsBlocked,
          };
          return [updated, ...prev.slice(1)];
        }
        const created: HistoryEntry = {
          id: `hist-${now}-${Math.random().toString(36).slice(2, 7)}`,
          url: entry.url,
          title: entry.title || entry.host || entry.url,
          host: entry.host,
          kind: entry.kind,
          visitedAt: now,
          visitCount: 1,
          adsBlocked: entry.adsBlocked,
        };
        return [created, ...prev].slice(0, 500);
      });
    },
    [ephemeral, historyPaused]
  );

  // Auto-lock decrypted Password Vault after configured inactivity window
  useEffect(() => {
    if (!vaultUnlocked || autoLockMinutes <= 0) return;
    const timer = window.setTimeout(() => {
      vaultKeyRef.current = null;
      vaultSaltRef.current = null;
      setVaultUnlocked(false);
      setVaultEntries([]);
      setAutofilledByTab({});
      showToast('Password Vault auto-locked for your safety.');
    }, autoLockMinutes * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [vaultUnlocked, autoLockMinutes, vaultEntries, activeTabId, showToast]);

  const handleLockVault = useCallback(() => {
    vaultKeyRef.current = null;
    vaultSaltRef.current = null;
    setVaultUnlocked(false);
    setVaultEntries([]);
    setAutofilledByTab({});
    showToast('Password Vault locked.');
  }, [showToast]);

  const handleCreateVault = useCallback(
    async (masterPassword: string) => {
      const salt = generateSaltBase64();
      const key = await deriveVaultKey(masterPassword, salt);
      const blob = await encryptVaultEntries([], key, salt);
      vaultKeyRef.current = key;
      vaultSaltRef.current = salt;
      setEncryptedVaultBlob(blob);
      saveLocalJson(STORAGE_KEYS.passwordVault, blob, ephemeral);
      setVaultEntries([]);
      setVaultUnlocked(true);
      showToast('Offline AES-256-GCM Password Vault created.');
    },
    [ephemeral, showToast]
  );

  const handleUnlockVault = useCallback(
    async (masterPassword: string) => {
      if (!encryptedVaultBlob) {
        throw new Error('No vault exists yet.');
      }
      const { entries, key } = await decryptVaultEntries(encryptedVaultBlob, masterPassword);
      vaultKeyRef.current = key;
      vaultSaltRef.current = encryptedVaultBlob.salt;
      setVaultEntries(entries);
      setVaultUnlocked(true);
      showToast('Password Vault unlocked locally.');
    },
    [encryptedVaultBlob, showToast]
  );

  const handleChangeMasterPassphrase = useCallback(
    async (newMasterPassword: string) => {
      const freshSalt = generateSaltBase64();
      const freshKey = await deriveVaultKey(newMasterPassword, freshSalt);
      const blob = await encryptVaultEntries(vaultEntries, freshKey, freshSalt);
      vaultKeyRef.current = freshKey;
      vaultSaltRef.current = freshSalt;
      setEncryptedVaultBlob(blob);
      saveLocalJson(STORAGE_KEYS.passwordVault, blob, ephemeral);
      showToast('Vault re-encrypted with your new master passphrase.');
    },
    [vaultEntries, ephemeral, showToast]
  );

  const persistEncryptedEntries = useCallback(
    async (nextEntries: PasswordEntry[]) => {
      if (!vaultKeyRef.current || !vaultSaltRef.current) {
        throw new Error('Vault is locked.');
      }
      const blob = await encryptVaultEntries(nextEntries, vaultKeyRef.current, vaultSaltRef.current);
      setVaultEntries(nextEntries);
      setEncryptedVaultBlob(blob);
      saveLocalJson(STORAGE_KEYS.passwordVault, blob, ephemeral);
    },
    [ephemeral]
  );

  const handleSavePasswordEntry = useCallback(
    async (entry: PasswordEntry) => {
      const exists = vaultEntries.some((e) => e.id === entry.id);
      const next = exists
        ? vaultEntries.map((e) => (e.id === entry.id ? entry : e))
        : [entry, ...vaultEntries];
      await persistEncryptedEntries(next);
      showToast(`Encrypted & saved login for ${entry.title}`);
    },
    [vaultEntries, persistEncryptedEntries, showToast]
  );

  const handleDeletePasswordEntry = useCallback(
    async (id: string) => {
      const next = vaultEntries.filter((e) => e.id !== id);
      await persistEncryptedEntries(next);
      showToast('Removed saved login from vault.');
    },
    [vaultEntries, persistEncryptedEntries, showToast]
  );

  const handleResetVault = useCallback(() => {
    vaultKeyRef.current = null;
    vaultSaltRef.current = null;
    setVaultUnlocked(false);
    setVaultEntries([]);
    setEncryptedVaultBlob(null);
    setAutofilledByTab({});
    try {
      localStorage.removeItem(STORAGE_KEYS.passwordVault);
    } catch {
      // Ignore storage error
    }
    showToast('Encrypted Password Vault erased from this device.');
  }, [showToast]);

  const handleImportEncryptedVault = useCallback(
    (blob: EncryptedVaultBlob) => {
      vaultKeyRef.current = null;
      vaultSaltRef.current = null;
      setVaultUnlocked(false);
      setVaultEntries([]);
      setEncryptedVaultBlob(blob);
      saveLocalJson(STORAGE_KEYS.passwordVault, blob, ephemeral);
    },
    [ephemeral]
  );

  useEffect(() => {
    if (!activeTab) return;
    setAddressDraft(activeTab.url === 'omara://newtab' ? '' : activeTab.url);
  }, [activeTab?.id, activeTab?.url]);

  const updateTab = useCallback((tabId: string, updater: (t: BrowserTab) => BrowserTab) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? updater(t) : t)));
  }, []);

  const cancelTabTranslation = useCallback((tabId: string) => {
    const existing = translationAbortRef.current.get(tabId);
    if (existing) {
      existing.abort();
      translationAbortRef.current.delete(tabId);
    }
  }, []);

  const translateTabPage = useCallback(
    async (tabId: string, pageData: WebPageData, targetLanguage: string) => {
      const lang = targetLanguage.trim();
      if (!lang) return;

      cancelTabTranslation(tabId);

      setTranslationConfig((prev) =>
        prev.targetLanguage === lang ? prev : { ...prev, targetLanguage: lang }
      );

      // Instant 0ms switch when this page + language is already cached locally
      const cacheKey = `${pageData.finalUrl}::${lang.toLowerCase()}`;
      const cached = translationCacheRef.current.get(cacheKey);
      if (cached) {
        updateTab(tabId, (tab) => ({
          ...tab,
          translating: false,
          translationError: null,
          translatedData: cached,
          showingTranslation: true,
        }));
        return;
      }

      const controller = new AbortController();
      translationAbortRef.current.set(tabId, controller);

      // Collect translatable text slots in exact order
      const texts: string[] = [];
      const blockMap: { blockIdx: number; field: 'text' | 'item'; itemIdx?: number }[] = [];

      pageData.blocks.forEach((blk, blockIdx) => {
        if (blk.type === 'code' || blk.type === 'image' || blk.type === 'table') return;
        if (blk.text && texts.length < 70) {
          blockMap.push({ blockIdx, field: 'text' });
          texts.push(blk.text);
        } else if (blk.items) {
          blk.items.forEach((item, itemIdx) => {
            if (texts.length < 70) {
              blockMap.push({ blockIdx, field: 'item', itemIdx });
              texts.push(item);
            }
          });
        }
      });

      const linkStartIdx = texts.length;
      const linkSlice = pageData.links.slice(0, Math.max(0, 88 - texts.length));
      linkSlice.forEach((lnk) => texts.push(lnk.label));

      // Initialize live working copy immediately so the page switches into live translated view without waiting
      const liveBlocks: ReaderBlock[] = pageData.blocks.map((b) =>
        b.items ? { ...b, items: [...b.items] } : { ...b }
      );
      const liveLinks = pageData.links.map((l) => ({ ...l }));
      let liveTitle = pageData.title;
      let liveDescription = pageData.description;
      let liveDetected = 'Detecting...';
      let streamError: string | null = null;
      let flushTimer: number | null = null;

      const buildSnapshot = (): TranslatedWebContent => ({
        targetLanguage: lang,
        detectedLanguage: liveDetected,
        title: liveTitle,
        description: liveDescription,
        blocks: liveBlocks.map((b) => (b.items ? { ...b, items: [...b.items] } : { ...b })),
        links: liveLinks.map((l) => ({ ...l })),
      });

      const flushLiveUpdate = (done = false) => {
        if (controller.signal.aborted) return;
        if (flushTimer !== null) {
          window.clearTimeout(flushTimer);
          flushTimer = null;
        }
        const snapshot = buildSnapshot();
        if (done && !streamError) {
          translationCacheRef.current.set(cacheKey, snapshot);
        }
        updateTab(tabId, (tab) => ({
          ...tab,
          translating: !done,
          translationError: streamError,
          translatedData: snapshot,
          showingTranslation: true,
        }));
      };

      const scheduleFlush = () => {
        if (flushTimer !== null) return;
        flushTimer = window.setTimeout(() => {
          flushLiveUpdate(false);
        }, 450);
      };

      const applyStreamLine = (rawLine: string, finalized: boolean) => {
        const line = rawLine.replace(/\r$/, '');
        if (!line) return;
        const pipeIdx = line.indexOf('|');
        if (pipeIdx <= 0) return;

        const key = line.slice(0, pipeIdx).trim();
        const value = line.slice(pipeIdx + 1);

        if (key === 'ERR') {
          if (finalized && value.trim()) {
            streamError = value.trim();
          }
          return;
        }
        if (key === 'LANG') {
          if (finalized && value.trim()) {
            liveDetected = value.trim();
            scheduleFlush();
          }
          return;
        }
        if (key === 'T') {
          if (value.trim()) {
            liveTitle = value.trim();
            scheduleFlush();
          }
          return;
        }
        if (key === 'D') {
          if (finalized || value.trim()) {
            liveDescription = value.trim();
            scheduleFlush();
          }
          return;
        }

        const idx = Number(key);
        if (!Number.isInteger(idx) || idx < 0 || !value.trim()) return;

        if (idx < blockMap.length) {
          const entry = blockMap[idx];
          if (entry.field === 'text') {
            liveBlocks[entry.blockIdx].text = value.trim();
            scheduleFlush();
          } else if (
            entry.field === 'item' &&
            typeof entry.itemIdx === 'number' &&
            liveBlocks[entry.blockIdx].items
          ) {
            liveBlocks[entry.blockIdx].items![entry.itemIdx] = value.trim();
            scheduleFlush();
          }
        } else {
          const linkIdx = idx - linkStartIdx;
          if (linkIdx >= 0 && linkIdx < linkSlice.length && liveLinks[linkIdx]) {
            liveLinks[linkIdx].label = value.trim();
            scheduleFlush();
          }
        }
      };

      updateTab(tabId, (tab) => ({
        ...tab,
        translating: true,
        translationError: null,
        translatedData: buildSnapshot(),
        showingTranslation: true,
      }));

      try {
        const resp = await fetch('/api/translate/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            targetLanguage: lang,
            title: pageData.title,
            description: pageData.description,
            texts,
          }),
        });

        if (!resp.ok) {
          let errMsg = 'Could not translate this page right now.';
          try {
            const payload = (await resp.json()) as { error?: string };
            if (payload?.error) errMsg = payload.error;
          } catch {
            // keep default error
          }
          throw new Error(errMsg);
        }

        const reader = resp.body?.getReader();
        if (!reader) {
          throw new Error('Live translation stream is unavailable right now.');
        }

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (controller.signal.aborted) {
            reader.cancel().catch(() => undefined);
            return;
          }
          if (value) {
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';
            for (const completeLine of lines) {
              applyStreamLine(completeLine, true);
            }
            if (buffer) {
              applyStreamLine(buffer, false);
            }
          }
        }

        buffer += decoder.decode();
        if (buffer.trim()) {
          applyStreamLine(buffer, true);
        }

        if (liveDetected === 'Detecting...') {
          liveDetected = 'Original';
        }

        if (streamError) {
          throw new Error(streamError);
        }

        flushLiveUpdate(true);
      } catch (err) {
        if (flushTimer !== null) {
          window.clearTimeout(flushTimer);
          flushTimer = null;
        }
        if (controller.signal.aborted) return;
        updateTab(tabId, (tab) => ({
          ...tab,
          translating: false,
          translationError:
            err instanceof Error ? err.message : 'Could not translate this page right now.',
        }));
      } finally {
        if (translationAbortRef.current.get(tabId) === controller) {
          translationAbortRef.current.delete(tabId);
        }
      }
    },
    [cancelTabTranslation, updateTab]
  );

  const executeNavigation = useCallback(
    async (tabId: string, rawInput: string, pushHistory = true) => {
      const trimmed = rawInput.trim();
      if (!trimmed) return;
      cancelTabTranslation(tabId);
      setOpenPopover(null);

      const performSearch = async (queryText: string) => {
        // 1. Built-in Omara Search (Private Meta-Search with Instant Knowledge Cards & Zero Ads)
        if (searchEngineConfig.engineId === 'omara') {
          const searchUrl = `omara://search?q=${encodeURIComponent(queryText)}`;
          recordHistoryVisit({
            url: searchUrl,
            title: `Omara Search: ${queryText}`,
            host: 'Omara Search',
            kind: 'search',
          });
          updateTab(tabId, (tab) => {
            const nextHistory = pushHistory
              ? [...tab.history.slice(0, tab.historyIndex + 1), searchUrl]
              : tab.history;
            return {
              ...tab,
              kind: 'search',
              url: searchUrl,
              title: `${queryText} — Omara Search`,
              loading: true,
              error: null,
              searchData: null,
              history: nextHistory,
              historyIndex: pushHistory ? nextHistory.length - 1 : tab.historyIndex,
            };
          });
          try {
            let payload: SearchPageData & { error?: string };
            if (isDesktopApp && window.omaraDesktop?.runPrivateSearch) {
              payload = await window.omaraDesktop.runPrivateSearch(queryText, shields.familySafe);
            } else {
              const resp = await fetch(
                `/api/search?q=${encodeURIComponent(queryText)}${shields.familySafe ? '&familySafe=1' : ''}`
              );
              payload = (await resp.json()) as SearchPageData & { error?: string };
              if (!resp.ok || payload.error) {
                throw new Error(payload.error || 'Omara Search failed.');
              }
            }
            if (payload.adsRemoved > 0) {
              setStats((s) => ({ ...s, adsBlocked: s.adsBlocked + payload.adsRemoved }));
            }
            updateTab(tabId, (tab) => ({
              ...tab,
              loading: false,
              searchData: payload,
              error: null,
            }));
          } catch (err) {
            updateTab(tabId, (tab) => ({
              ...tab,
              loading: false,
              error: err instanceof Error ? err.message : 'Unable to reach Omara Search.',
            }));
          }
          return;
        }

        // 2. External or Custom Search Engine chosen in Settings (DuckDuckGo, Brave, Startpage, Google, Bing, Qwant, Ecosia, Custom)
        const targetSearchUrl = buildSearchEngineUrl(
          queryText,
          searchEngineConfig,
          shields.familySafe
        );
        let host = targetSearchUrl;
        try {
          host = new URL(targetSearchUrl).hostname;
        } catch {
          host = 'Search';
        }
        recordHistoryVisit({
          url: targetSearchUrl,
          title: `Search: ${queryText}`,
          host,
          kind: 'web',
        });
        updateTab(tabId, (tab) => {
          const nextHistory = pushHistory
            ? [...tab.history.slice(0, tab.historyIndex + 1), targetSearchUrl]
            : tab.history;
          return {
            ...tab,
            kind: 'web',
            url: targetSearchUrl,
            title: `Search: ${queryText}`,
            loading: true,
            error: null,
            history: nextHistory,
            historyIndex: pushHistory ? nextHistory.length - 1 : tab.historyIndex,
          };
        });
        if (isDesktopApp) {
          nativeControllersRef.current.get(tabId)?.navigate(targetSearchUrl);
        } else {
          // Web preview mode fallback: open via /api/search if external search engine selected
          try {
            const resp = await fetch(
              `/api/search?q=${encodeURIComponent(queryText)}${shields.familySafe ? '&familySafe=1' : ''}`
            );
            const payload = (await resp.json()) as SearchPageData & { error?: string };
            if (!resp.ok || payload.error) throw new Error(payload.error || 'Search failed.');
            updateTab(tabId, (tab) => ({
              ...tab,
              kind: 'search',
              loading: false,
              searchData: payload,
              error: null,
            }));
          } catch (err) {
            updateTab(tabId, (tab) => ({
              ...tab,
              loading: false,
              error: err instanceof Error ? err.message : 'Search failed.',
            }));
          }
        }
      };

      // Handle internal Omara pages (decode omara://search?q=... directly into search)
      if (trimmed.startsWith('omara://search?q=')) {
        const decodedQuery = decodeURIComponent(trimmed.replace('omara://search?q=', '')).trim();
        if (decodedQuery) {
          await performSearch(decodedQuery);
          return;
        }
      }

      if (trimmed.startsWith('omara://')) {
        const kind = resolveInternalKind(trimmed);
        const docIdMatch = trimmed.split('/')[3];
        const titleMap: Record<BrowserTab['kind'], string> = {
          newtab: 'Home',
          sheets: 'Excel Studio',
          docs: 'Word Studio',
          vault: 'My Files',
          pdf: 'PDF Viewer',
          shields: 'Ad Blocker',
          extensions: 'Extensions',
          settings: 'Settings',
          passwords: 'Password Vault',
          history: 'Browsing History',
          downloads: 'Download Manager',
          search: 'Omara Search',
          web: 'Web Page',
        };

        if (kind !== 'newtab' && kind !== 'history') {
          recordHistoryVisit({
            url: trimmed,
            title: titleMap[kind],
            host: 'omara://',
            kind: 'internal',
          });
        }

        updateTab(tabId, (tab) => {
          const nextHistory = pushHistory
            ? [...tab.history.slice(0, tab.historyIndex + 1), trimmed]
            : tab.history;
          return {
            ...tab,
            kind,
            url: trimmed,
            title: titleMap[kind],
            loading: false,
            error: null,
            activeDocId: docIdMatch || tab.activeDocId,
            history: nextHistory,
            historyIndex: pushHistory ? nextHistory.length - 1 : tab.historyIndex,
          };
        });
        return;
      }

      // Ad-free private search vs direct URL browse
      if (!looksLikeUrl(trimmed)) {
        await performSearch(trimmed);
        return;
      }

      const normalizedUrl = /^https?:\/\//i.test(trimmed)
        ? shields.httpsOnly && trimmed.startsWith('http://')
          ? trimmed.replace(/^http:\/\//i, 'https://')
          : trimmed
        : `https://${trimmed}`;

      updateTab(tabId, (tab) => {
        const nextHistory = pushHistory
          ? [...tab.history.slice(0, tab.historyIndex + 1), normalizedUrl]
          : tab.history;
        return {
          ...tab,
          kind: 'web',
          url: normalizedUrl,
          title: normalizedUrl.replace(/^https?:\/\//, '').split('/')[0],
          loading: true,
          error: null,
          history: nextHistory,
          historyIndex: pushHistory ? nextHistory.length - 1 : tab.historyIndex,
        };
      });

      if (isDesktopApp) {
        let host = normalizedUrl;
        try {
          host = new URL(normalizedUrl).hostname;
        } catch {
          host = normalizedUrl;
        }
        recordHistoryVisit({
          url: normalizedUrl,
          title: host,
          host,
          kind: 'web',
        });
        nativeControllersRef.current.get(tabId)?.navigate(normalizedUrl);
        return;
      }

      try {
        let navHost = '';
        try {
          navHost = new URL(normalizedUrl).hostname.toLowerCase();
        } catch {
          navHost = '';
        }
        const hostExtensionsPaused = Boolean(navHost && pausedExtensionHosts.includes(navHost));
        const effectiveShields =
          shields.enabled && !hostExtensionsPaused
            ? shields
            : {
                blockAds: false,
                blockTrackers: false,
                blockSocial: false,
                blockCookieNags: false,
                stripUtm: false,
                familySafe: shields.familySafe,
                customBlockedDomains: [],
              };

        const resp = await fetch('/api/browse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: normalizedUrl,
            shields: effectiveShields,
            vpnRegion: vpn.connected ? vpn.selectedNodeId : undefined,
          }),
        });
        const payload = (await resp.json()) as WebPageData & { error?: string };
        if (!resp.ok || payload.error) {
          throw new Error(payload.error || 'Could not load website.');
        }

        setStats((s) => ({
          pagesCleaned: s.pagesCleaned + 1,
          adsBlocked: s.adsBlocked + payload.summary.ads,
          trackersBlocked: s.trackersBlocked + payload.summary.trackers + payload.summary.social,
          cookieNagsRemoved: s.cookieNagsRemoved + payload.summary.cookieNags,
          utmParamsStripped: s.utmParamsStripped + payload.summary.utmStripped,
          scriptsIsolated: s.scriptsIsolated + payload.summary.scriptsIsolated,
        }));

        recordHistoryVisit({
          url: payload.finalUrl,
          title: payload.title || payload.host,
          host: payload.host,
          kind: 'web',
          adsBlocked: payload.summary.totalBlocked,
        });

        updateTab(tabId, (tab) => ({
          ...tab,
          loading: false,
          url: payload.finalUrl,
          title: payload.title || payload.host,
          viewMode: 'sandbox',
          webData: payload,
          translatedData: null,
          showingTranslation: false,
          translating: false,
          translationError: null,
          error: null,
        }));

        if (translationConfig.autoTranslate && translationConfig.targetLanguage) {
          void translateTabPage(tabId, payload, translationConfig.targetLanguage);
        }
      } catch (err) {
        updateTab(tabId, (tab) => ({
          ...tab,
          loading: false,
          webData: null,
          translatedData: null,
          showingTranslation: false,
          translating: false,
          translationError: null,
          error: err instanceof Error ? err.message : 'Unable to open this page.',
        }));
      }
    },
    [
      shields,
      pausedExtensionHosts,
      vpn.connected,
      vpn.selectedNodeId,
      translationConfig.autoTranslate,
      translationConfig.targetLanguage,
      cancelTabTranslation,
      translateTabPage,
      recordHistoryVisit,
      updateTab,
      searchEngineConfig,
      isDesktopApp,
    ]
  );

  const [memoryStats, setMemoryStats] = useState<{
    totalMb: number;
    processCount: number;
    rendererCount: number;
  } | null>(null);

  const switchToTab = useCallback(
    (targetId: string) => {
      if (targetId === activeTabId) return;
      const fromIdx = tabs.findIndex((t) => t.id === activeTabId);
      const toIdx = tabs.findIndex((t) => t.id === targetId);
      setTabTransition(toIdx > fromIdx ? 'forward' : 'backward');
      const now = Date.now();
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id === activeTabId) return { ...t, lastActiveAt: now };
          if (t.id === targetId) return { ...t, sleeping: false, lastActiveAt: now };
          return t;
        })
      );
      setActiveTabId(targetId);
    },
    [activeTabId, tabs]
  );

  // Automatic Smart Tab Sleeping: hibernates idle background web tabs after 5 min to save RAM
  useEffect(() => {
    if (!isDesktopApp) return;
    const SLEEP_AFTER_MS = 5 * 60 * 1000;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setTabs((prev) => {
        let changed = false;
        const next = prev.map((t) => {
          if (
            t.kind === 'web' &&
            t.id !== activeTabId &&
            !t.pinned &&
            !t.isAudible &&
            !t.sleeping &&
            now - (t.lastActiveAt ?? now) >= SLEEP_AFTER_MS
          ) {
            changed = true;
            return { ...t, sleeping: true };
          }
          return t;
        });
        return changed ? next : prev;
      });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [isDesktopApp, activeTabId]);

  // Live desktop RAM usage monitor (polls every 12s)
  useEffect(() => {
    if (!isDesktopApp || !window.omaraDesktop?.getMemoryStats) return;
    let alive = true;
    const refresh = () => {
      void window.omaraDesktop?.getMemoryStats?.().then((stats) => {
        if (alive && stats) setMemoryStats(stats);
      });
    };
    refresh();
    const timer = window.setInterval(refresh, 12_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [isDesktopApp]);

  const handleFreeMemory = useCallback(async () => {
    let sleptCount = 0;
    setTabs((prev) =>
      prev.map((t) => {
        if (t.kind === 'web' && t.id !== activeTabId && !t.pinned && !t.isAudible && !t.sleeping) {
          sleptCount += 1;
          return { ...t, sleeping: true };
        }
        return t;
      })
    );
    if (isDesktopApp && window.omaraDesktop?.trimMemory) {
      const res = await window.omaraDesktop.trimMemory();
      const refreshed = await window.omaraDesktop.getMemoryStats?.();
      if (refreshed) setMemoryStats(refreshed);
      const freed = Math.max(0, res.beforeMb - res.afterMb);
      showToast(
        sleptCount > 0
          ? `Memory Saver: slept ${sleptCount} idle tab${sleptCount === 1 ? '' : 's'} & cleared caches (${refreshed?.totalMb ?? res.afterMb} MB)`
          : freed > 0
            ? `Memory Saver: freed ~${freed} MB of cache (${res.afterMb} MB active)`
            : `Memory Saver: caches trimmed (${res.afterMb} MB active)`
      );
    } else {
      showToast(
        sleptCount > 0
          ? `Memory Saver: slept ${sleptCount} background tab${sleptCount === 1 ? '' : 's'}.`
          : 'Memory Saver: all tabs are already optimized.'
      );
    }
  }, [activeTabId, isDesktopApp, showToast]);

  const openInNewTab = useCallback(
    (url: string) => {
      const next = { ...createTab(url, 'Home'), lastActiveAt: Date.now() };
      setTabTransition('new');
      setTabs((prev) => [...prev, next]);
      setActiveTabId(next.id);
      if (url !== 'omara://newtab') {
        setTimeout(() => {
          executeNavigation(next.id, url, false);
        }, 0);
      }
    },
    [executeNavigation]
  );

  // Sync Electron desktop Chromium engine with Omara's privacy shields, downloads, and new-tab events
  useEffect(() => {
    if (!isDesktopApp || !window.omaraDesktop) return;
    let active = true;
    void window.omaraDesktop.getWebviewPreloadPath().then((p) => {
      if (active) setWebviewPreloadUrl(p);
    });
    const offBlocked = window.omaraDesktop.onBlockedEvent((evt) => {
      setStats((s) => ({
        ...s,
        adsBlocked: evt.category === 'ad' ? s.adsBlocked + 1 : s.adsBlocked,
        trackersBlocked:
          evt.category === 'tracker' || evt.category === 'social'
            ? s.trackersBlocked + 1
            : s.trackersBlocked,
        utmParamsStripped: evt.category === 'utm-param' ? s.utmParamsStripped + 1 : s.utmParamsStripped,
      }));
    });
    const offNewTab = window.omaraDesktop.onOpenUrlInNewTab((url) => {
      openInNewTab(url);
    });
    const offDownload = window.omaraDesktop.onDownloadEvent((evt) => {
      let host = 'download';
      try {
        host = new URL(evt.url).hostname;
      } catch {
        host = 'download';
      }
      const mappedStatus =
        evt.state === 'completed'
          ? 'completed'
          : evt.state === 'cancelled'
            ? 'canceled'
            : evt.state === 'interrupted'
              ? 'failed'
              : 'downloading';
      let isBrandNew = false;
      setDownloads((prev) => {
        const existing = prev.find((d) => d.id === evt.id);
        const now = Date.now();
        if (existing) {
          return prev.map((d) =>
            d.id === evt.id
              ? {
                  ...d,
                  status: mappedStatus,
                  savePath: evt.savePath || d.savePath,
                  receivedBytes: evt.receivedBytes,
                  totalBytes: evt.totalBytes > 0 ? evt.totalBytes : null,
                  updatedAt: now,
                  completedAt: mappedStatus === 'completed' ? now : d.completedAt,
                }
              : d
          );
        }
        isBrandNew = true;
        return [
          {
            id: evt.id,
            filename: evt.filename,
            url: evt.url,
            host,
            mimeType: evt.mimeType,
            status: mappedStatus,
            savePath: evt.savePath,
            receivedBytes: evt.receivedBytes,
            totalBytes: evt.totalBytes > 0 ? evt.totalBytes : null,
            resumable: true,
            speedBps: 0,
            createdAt: now,
            updatedAt: now,
            completedAt: mappedStatus === 'completed' ? now : undefined,
            source: 'remote',
          },
          ...prev,
        ];
      });
      if (isBrandNew) {
        setOpenPopover('downloads');
      }
      if (mappedStatus === 'completed') {
        showToast(`Downloaded ${evt.filename}`);
      }
    });
    return () => {
      active = false;
      offBlocked();
      offNewTab();
      offDownload();
    };
  }, [isDesktopApp, openInNewTab, showToast]);

  useEffect(() => {
    if (!isDesktopApp || !window.omaraDesktop) return;
    void window.omaraDesktop.updateShieldConfig({
      ...shields,
      pausedHosts: pausedExtensionHosts,
    });
  }, [isDesktopApp, shields, pausedExtensionHosts]);

  useEffect(() => {
    if (!isDesktopApp || !window.omaraDesktop) return;
    void window.omaraDesktop.updateVpnConfig({
      connected: vpn.connected,
      webrtcGuard: vpn.webrtcGuard,
      dnsProvider: vpn.dnsProvider,
      proxyUrl: vpn.customProxyUrl,
    });
  }, [isDesktopApp, vpn.connected, vpn.webrtcGuard, vpn.dnsProvider, vpn.customProxyUrl]);

  const handleCheckForUpdates = useCallback(
    async (manual = false) => {
      if (!isDesktopApp || !window.omaraDesktop?.checkForUpdates) {
        if (manual) showToast('Auto-updates are available in the Omara desktop app.');
        return;
      }
      const result = await window.omaraDesktop.checkForUpdates();
      if (result.hasUpdate) {
        setUpdateInfo(result);
        if (manual) showToast(`Omara v${result.latestVersion} is ready to download!`);
      } else if (manual) {
        showToast(`You're up to date (Omara v${result.currentVersion}).`);
      }
    },
    [isDesktopApp, showToast]
  );

  // Silent startup check for a newer GitHub Release in desktop mode
  useEffect(() => {
    if (!isDesktopApp) return;
    const timer = window.setTimeout(() => {
      void handleCheckForUpdates(false);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [isDesktopApp, handleCheckForUpdates]);

  const handleNativeWebViewStateChange = useCallback(
    (
      tabId: string,
      patch: {
        url?: string;
        title?: string;
        favicon?: string;
        loading?: boolean;
        canGoBack?: boolean;
        canGoForward?: boolean;
        isAudible?: boolean;
        error?: string | null;
      }
    ) => {
      if (patch.url && patch.url.startsWith('http')) {
        let host = patch.url;
        try {
          host = new URL(patch.url).hostname;
        } catch {
          host = patch.url;
        }
        recordHistoryVisit({
          url: patch.url,
          title: patch.title || host,
          host,
          kind: 'web',
        });
      }
      updateTab(tabId, (t) => ({
        ...t,
        url: patch.url ?? t.url,
        title: patch.title ?? t.title,
        favicon: patch.favicon ?? t.favicon,
        loading: patch.loading ?? t.loading,
        nativeCanGoBack: patch.canGoBack ?? t.nativeCanGoBack,
        nativeCanGoForward: patch.canGoForward ?? t.nativeCanGoForward,
        isAudible: patch.isAudible !== undefined ? patch.isAudible : t.isAudible,
        error: patch.error !== undefined ? patch.error : t.error,
      }));
    },
    [recordHistoryVisit, updateTab]
  );

  const handleTogglePinTab = useCallback(
    (tabId: string) => {
      setTabs((prev) => {
        const updated = prev.map((t) => (t.id === tabId ? { ...t, pinned: !t.pinned } : t));
        return [...updated.filter((t) => t.pinned), ...updated.filter((t) => !t.pinned)];
      });
    },
    []
  );

  const handleToggleMuteTab = useCallback(
    (tabId: string) => {
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== tabId) return t;
          const nextMuted = !t.isMuted;
          nativeControllersRef.current.get(tabId)?.setAudioMuted(nextMuted);
          showToast(nextMuted ? `Muted "${t.title}"` : `Unmuted "${t.title}"`);
          return { ...t, isMuted: nextMuted };
        })
      );
    },
    [showToast]
  );

  const handleExtractActivePageText = useCallback(async () => {
    if (!activeTab) return null;
    const ctrl = nativeControllersRef.current.get(activeTab.id);
    if (ctrl) {
      return ctrl.extractPageText();
    }
    return null;
  }, [activeTab]);

  const handleImportBookmarksFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = parseBookmarksHtml(text);
        if (parsed.length === 0) {
          showToast('No bookmarks found in that HTML file.');
          return;
        }
        setBookmarks((prev) => {
          const existingUrls = new Set(prev.map((b) => b.url));
          const added = parsed.filter((b) => !existingUrls.has(b.url));
          showToast(
            added.length > 0
              ? `Imported ${added.length} bookmark${added.length === 1 ? '' : 's'} into Omara!`
              : 'All bookmarks from that file are already saved.'
          );
          return [...prev, ...added];
        });
      } catch {
        showToast('Could not read that bookmarks file.');
      }
    },
    [showToast]
  );

  const closeTab = useCallback(
    (tabId: string) => {
      cancelTabTranslation(tabId);
      setTabs((prev) => {
        const closing = prev.find((t) => t.id === tabId);
        if (
          closing &&
          !ephemeral &&
          closing.url !== 'omara://newtab' &&
          !closing.url.startsWith('omara://history')
        ) {
          setClosedTabs((curr) =>
            [
              {
                id: `closed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                url: closing.url,
                title: closing.title,
                closedAt: Date.now(),
              },
              ...curr.filter((c) => c.url !== closing.url),
            ].slice(0, 15)
          );
        }

        if (prev.length === 1) {
          const fresh = createTab('omara://newtab', 'Home');
          setTabTransition('new');
          setActiveTabId(fresh.id);
          return [fresh];
        }
        const idx = prev.findIndex((t) => t.id === tabId);
        const filtered = prev.filter((t) => t.id !== tabId);
        if (tabId === activeTabId) {
          const fallback = filtered[Math.max(0, idx - 1)] || filtered[0];
          setTabTransition(idx > 0 ? 'backward' : 'forward');
          setActiveTabId(fallback.id);
        }
        return filtered;
      });
    },
    [activeTabId, cancelTabTranslation, ephemeral]
  );

  const handleReopenClosedTab = useCallback(
    (record: ClosedTabRecord) => {
      setClosedTabs((prev) => prev.filter((c) => c.id !== record.id));
      openInNewTab(record.url);
    },
    [openInNewTab]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
      } else if (key === 'l') {
        e.preventDefault();
        omniboxRef.current?.focus();
        omniboxRef.current?.select();
      } else if (key === 't' && e.shiftKey) {
        if (closedTabs.length > 0) {
          e.preventDefault();
          handleReopenClosedTab(closedTabs[0]);
        }
      } else if (key === 't') {
        e.preventDefault();
        openInNewTab('omara://newtab');
      } else if (key === 'h') {
        e.preventDefault();
        executeNavigation(activeTabId, 'omara://history');
      } else if (key === 'j') {
        e.preventDefault();
        executeNavigation(activeTabId, 'omara://downloads');
      } else if (key === 'b' && e.shiftKey) {
        e.preventDefault();
        setLayout((l) => ({
          ...l,
          favoritesPosition: l.favoritesPosition === 'hidden' ? 'top' : 'hidden',
        }));
      } else if (key === 'a' && e.shiftKey) {
        e.preventDefault();
        setOpenPopover((p) => (p === 'tabsearch' ? null : 'tabsearch'));
      } else if (key === 'w') {
        e.preventDefault();
        closeTab(activeTabId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTabId, closeTab, closedTabs, executeNavigation, handleReopenClosedTab, openInNewTab]);

  const handleBack = () => {
    if (!activeTab) return;
    if (isDesktopApp && activeTab.kind === 'web') {
      const ctrl = nativeControllersRef.current.get(activeTab.id);
      if (ctrl?.goBack()) return;
    }
    if (activeTab.historyIndex <= 0) return;
    const prevIdx = activeTab.historyIndex - 1;
    const targetUrl = activeTab.history[prevIdx];
    updateTab(activeTab.id, (t) => ({ ...t, historyIndex: prevIdx }));
    if (targetUrl.startsWith('omara://search?q=')) {
      const q = decodeURIComponent(targetUrl.replace('omara://search?q=', ''));
      executeNavigation(activeTab.id, q, false);
    } else {
      executeNavigation(activeTab.id, targetUrl, false);
    }
  };

  const handleForward = () => {
    if (!activeTab) return;
    if (isDesktopApp && activeTab.kind === 'web') {
      const ctrl = nativeControllersRef.current.get(activeTab.id);
      if (ctrl?.goForward()) return;
    }
    if (activeTab.historyIndex >= activeTab.history.length - 1) return;
    const nextIdx = activeTab.historyIndex + 1;
    const targetUrl = activeTab.history[nextIdx];
    updateTab(activeTab.id, (t) => ({ ...t, historyIndex: nextIdx }));
    if (targetUrl.startsWith('omara://search?q=')) {
      const q = decodeURIComponent(targetUrl.replace('omara://search?q=', ''));
      executeNavigation(activeTab.id, q, false);
    } else {
      executeNavigation(activeTab.id, targetUrl, false);
    }
  };

  const [swipeGesture, setSwipeGesture] = useState<SwipeGestureState | null>(null);
  const navHandlersRef = useRef({ back: handleBack, forward: handleForward });
  navHandlersRef.current = { back: handleBack, forward: handleForward };

  const handleGestureNavigate = useCallback((direction: 'back' | 'forward') => {
    if (direction === 'back') {
      navHandlersRef.current.back();
    } else {
      navHandlersRef.current.forward();
    }
  }, []);

  const handleWebViewSwipeGesture = useCallback(
    (payload: { phase: 'move' | 'commit' | 'cancel'; direction: 'back' | 'forward'; progress: number }) => {
      if (payload.phase === 'cancel') {
        setSwipeGesture(null);
      } else if (payload.phase === 'move') {
        setSwipeGesture({ direction: payload.direction, progress: payload.progress });
      } else if (payload.phase === 'commit') {
        setSwipeGesture({ direction: payload.direction, progress: 1, committed: true });
        handleGestureNavigate(payload.direction);
        window.setTimeout(() => setSwipeGesture(null), 220);
      }
    },
    [handleGestureNavigate]
  );

  // Listen for OS-level trackpad swipes (macOS) & mouse Back/Forward buttons (Windows/Linux) + Alt+Arrow
  useEffect(() => {
    const offNativeGesture = window.omaraDesktop?.onNavigateGesture?.((direction) => {
      setSwipeGesture({ direction, progress: 1, committed: true });
      handleGestureNavigate(direction);
      window.setTimeout(() => setSwipeGesture(null), 260);
    });

    const onNavKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleGestureNavigate('back');
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleGestureNavigate('forward');
        }
      } else if (e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === '[') {
          e.preventDefault();
          handleGestureNavigate('back');
        } else if (e.key === ']') {
          e.preventDefault();
          handleGestureNavigate('forward');
        }
      }
    };

    window.addEventListener('keydown', onNavKeyDown);
    return () => {
      offNativeGesture?.();
      window.removeEventListener('keydown', onNavKeyDown);
    };
  }, [handleGestureNavigate]);

  const handleReload = () => {
    if (!activeTab) return;
    if (isDesktopApp && activeTab.kind === 'web') {
      const ctrl = nativeControllersRef.current.get(activeTab.id);
      if (ctrl) {
        ctrl.reload();
        return;
      }
    }
    if (activeTab.kind === 'search' && activeTab.searchData) {
      executeNavigation(activeTab.id, activeTab.searchData.query, false);
    } else if (activeTab.kind === 'web') {
      executeNavigation(activeTab.id, activeTab.url, false);
    }
  };

  const [activeBurn, setActiveBurn] = useState<{ tabCount: number } | null>(null);
  const [findOpen, setFindOpen] = useState<boolean>(false);
  const [findQuery, setFindQuery] = useState<string>('');
  const [findMatch, setFindMatch] = useState<{ activeMatchOrdinal: number; matches: number }>({
    activeMatchOrdinal: 0,
    matches: 0,
  });
  const [hoverLinkUrl, setHoverLinkUrl] = useState<string>('');
  const [tabContextMenu, setTabContextMenu] = useState<{
    tabId: string;
    x: number;
    y: number;
  } | null>(null);

  // Clear hover link preview and find state cleanly when switching tabs
  useEffect(() => {
    setHoverLinkUrl('');
  }, [activeTabId]);

  const handleCloseFind = useCallback(() => {
    setFindOpen(false);
    setFindQuery('');
    setFindMatch({ activeMatchOrdinal: 0, matches: 0 });
    nativeControllersRef.current.get(activeTabId)?.stopFindInPage();
  }, [activeTabId]);

  const handleFindQueryChange = useCallback(
    (next: string) => {
      setFindQuery(next);
      if (!next.trim()) {
        setFindMatch({ activeMatchOrdinal: 0, matches: 0 });
        nativeControllersRef.current.get(activeTabId)?.stopFindInPage();
        return;
      }
      const ctrl = nativeControllersRef.current.get(activeTabId);
      if (ctrl) {
        ctrl.findInPage(next, { forward: true, findNext: false });
      }
    },
    [activeTabId]
  );

  const handleFindNext = useCallback(
    (forward: boolean) => {
      const q = findQuery.trim();
      if (!q) return;
      const ctrl = nativeControllersRef.current.get(activeTabId);
      if (ctrl) {
        ctrl.findInPage(q, { forward, findNext: true });
      } else if (typeof window !== 'undefined' && 'find' in window) {
        (window as Window & { find?: (s: string, cs?: boolean, back?: boolean) => boolean }).find?.(
          q,
          false,
          !forward
        );
      }
    },
    [activeTabId, findQuery]
  );

  const handleAdjustZoom = useCallback(
    (mode: 'in' | 'out' | 'reset') => {
      updateTab(activeTabId, (t) => {
        const current = t.zoomFactor ?? 1;
        const next =
          mode === 'reset'
            ? 1
            : mode === 'in'
              ? Math.min(2, Math.round((current + 0.1) * 10) / 10)
              : Math.max(0.5, Math.round((current - 0.1) * 10) / 10);
        return { ...t, zoomFactor: next };
      });
    },
    [activeTabId, updateTab]
  );

  const handleDuplicateTab = useCallback(
    (tabId: string) => {
      const source = tabs.find((t) => t.id === tabId);
      if (!source) return;
      openInNewTab(source.url);
    },
    [tabs, openInNewTab]
  );

  const handleReloadSpecificTab = useCallback(
    (tabId: string) => {
      const target = tabs.find((t) => t.id === tabId);
      if (!target) return;
      if (isDesktopApp && target.kind === 'web') {
        const ctrl = nativeControllersRef.current.get(tabId);
        if (ctrl) {
          ctrl.reload();
          return;
        }
      }
      if (target.kind === 'search' && target.searchData) {
        executeNavigation(tabId, target.searchData.query, false);
      } else if (target.kind === 'web') {
        executeNavigation(tabId, target.url, false);
      }
    },
    [tabs, isDesktopApp, executeNavigation]
  );

  const handleSleepSingleTab = useCallback(
    (tabId: string) => {
      if (tabId === activeTabId) return;
      updateTab(tabId, (t) => ({ ...t, sleeping: true }));
      showToast('Tab put to sleep to save RAM.');
    },
    [activeTabId, updateTab, showToast]
  );

  const handleCloseOtherTabs = useCallback(
    (keepId: string) => {
      setTabs((prev) => {
        const kept = prev.filter((t) => t.id === keepId || t.pinned);
        return kept.length > 0 ? kept : prev.slice(0, 1);
      });
      setActiveTabId(keepId);
    },
    []
  );

  const handleCloseTabsToRight = useCallback(
    (anchorId: string) => {
      setTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === anchorId);
        if (idx === -1) return prev;
        const kept = prev.filter((t, i) => i <= idx || t.pinned);
        if (!kept.some((t) => t.id === activeTabId)) {
          setActiveTabId(anchorId);
        }
        return kept;
      });
    },
    [activeTabId]
  );

  // Unified shortcut dispatcher (works both in main UI AND forwarded from inside live <webview> sites)
  const shortcutActionRef = useRef<(action: string) => void>(() => {});
  shortcutActionRef.current = (action: string) => {
    switch (action) {
      case 'new-tab':
        openInNewTab('omara://newtab');
        break;
      case 'close-tab':
        closeTab(activeTabId);
        break;
      case 'reopen-tab':
        if (closedTabs.length > 0) handleReopenClosedTab(closedTabs[0]);
        break;
      case 'focus-address':
        omniboxRef.current?.focus();
        omniboxRef.current?.select();
        break;
      case 'find':
        setFindOpen(true);
        break;
      case 'command-palette':
        setOpenPopover(null);
        setShowCommandPalette((v) => !v);
        break;
      case 'reload':
        handleReload();
        break;
      case 'history':
        executeNavigation(activeTabId, 'omara://history');
        break;
      case 'downloads':
        executeNavigation(activeTabId, 'omara://downloads');
        break;
      case 'zoom-in':
        handleAdjustZoom('in');
        break;
      case 'zoom-out':
        handleAdjustZoom('out');
        break;
      case 'zoom-reset':
        handleAdjustZoom('reset');
        break;
      case 'back':
        handleGestureNavigate('back');
        break;
      case 'forward':
        handleGestureNavigate('forward');
        break;
      case 'next-tab':
      case 'prev-tab': {
        if (tabs.length <= 1) break;
        const idx = tabs.findIndex((t) => t.id === activeTabId);
        const nextIdx =
          action === 'next-tab'
            ? (idx + 1) % tabs.length
            : (idx - 1 + tabs.length) % tabs.length;
        switchToTab(tabs[nextIdx].id);
        break;
      }
      default:
        break;
    }
  };

  useEffect(() => {
    const offShortcut = window.omaraDesktop?.onShortcut?.((action) => {
      shortcutActionRef.current(action);
    });

    const onExtraKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (e.key === 'F5' && !mod && !e.altKey) {
        e.preventDefault();
        shortcutActionRef.current('reload');
      } else if (mod && !e.altKey && key === 'f') {
        e.preventDefault();
        shortcutActionRef.current('find');
      } else if (mod && !e.altKey && (key === '=' || key === '+')) {
        e.preventDefault();
        shortcutActionRef.current('zoom-in');
      } else if (mod && !e.altKey && key === '-') {
        e.preventDefault();
        shortcutActionRef.current('zoom-out');
      } else if (mod && !e.altKey && key === '0') {
        e.preventDefault();
        shortcutActionRef.current('zoom-reset');
      } else if (e.ctrlKey && e.key === 'Tab') {
        e.preventDefault();
        shortcutActionRef.current(e.shiftKey ? 'prev-tab' : 'next-tab');
      }
    };

    window.addEventListener('keydown', onExtraKeyDown);
    return () => {
      offShortcut?.();
      window.removeEventListener('keydown', onExtraKeyDown);
    };
  }, []);

  const performClearSessionData = useCallback(() => {
    clearAllBrowserStorage();
    if (isDesktopApp) {
      void window.omaraDesktop?.burnSession();
    }
    const fresh = createTab('omara://newtab', 'Home');
    setTabs([fresh]);
    setActiveTabId(fresh.id);
    setStats({
      pagesCleaned: 0,
      adsBlocked: 0,
      trackersBlocked: 0,
      cookieNagsRemoved: 0,
      utmParamsStripped: 0,
      scriptsIsolated: 0,
    });
    setOpenPopover(null);
    setFindOpen(false);
    setFindQuery('');
    setSplitPane(null);
    setShowNotesDrawer(false);
    setShowMobileTabs(false);
    setShowAiPanel(false);
    setStickyNotes(STARTER_NOTES);
    setLayout(DEFAULT_LAYOUT_CONFIG);
    vaultKeyRef.current = null;
    vaultSaltRef.current = null;
    setVaultUnlocked(false);
    setVaultEntries([]);
    setEncryptedVaultBlob(null);
    setAutofilledByTab({});
    setHistoryEntries([]);
    setClosedTabs([]);
    downloadControllersRef.current.forEach((entry) => {
      entry.action = 'cancel';
      entry.controller.abort();
    });
    downloadControllersRef.current.clear();
    translationAbortRef.current.forEach((ctrl) => ctrl.abort());
    translationAbortRef.current.clear();
    setPausedExtensionHosts([]);
    setDownloads([]);
    void clearAllDownloadBytes();
  }, [isDesktopApp]);

  const handleClearSession = () => {
    if (activeBurn) return;
    setOpenPopover(null);
    setShowMobileTabs(false);
    setShowCommandPalette(false);
    setActiveBurn({ tabCount: tabs.length });
  };

  const handleDeleteHistoryEntry = useCallback((id: string) => {
    setHistoryEntries((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleDeleteHistoryDay = useCallback(
    (dayKey: string) => {
      setHistoryEntries((prev) =>
        prev.filter((item) => {
          const d = new Date(item.visitedAt);
          const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          return k !== dayKey;
        })
      );
      showToast('Removed that day from browsing history.');
    },
    [showToast]
  );

  const handleClearHistoryRange = useCallback(
    (range: 'hour' | 'today' | 'all') => {
      if (range === 'all') {
        setHistoryEntries([]);
        setClosedTabs([]);
        showToast('All browsing history cleared from this device.');
        return;
      }
      if (range === 'hour') {
        const cutoff = Date.now() - 60 * 60 * 1000;
        setHistoryEntries((prev) => prev.filter((item) => item.visitedAt < cutoff));
        showToast('Cleared browsing history from the last hour.');
        return;
      }
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const todayMs = startOfToday.getTime();
      setHistoryEntries((prev) => prev.filter((item) => item.visitedAt < todayMs));
      showToast("Cleared today's browsing history.");
    },
    [showToast]
  );

  const handleToggleBookmarkByUrl = useCallback(
    (title: string, url: string) => {
      setBookmarks((prev) => {
        const exists = prev.some((b) => b.url === url);
        if (exists) {
          showToast('Removed from favorites');
          return prev.filter((b) => b.url !== url);
        }
        showToast('Saved to favorites');
        return [...prev, { id: `bm-${Date.now()}`, title: title.slice(0, 28), url }];
      });
    },
    [showToast]
  );

  const cycleTextScale = () => {
    const next: TextScale =
      textScale === 'normal' ? 'large' : textScale === 'large' ? 'xlarge' : 'normal';
    setTextScale(next);
    const label = next === 'normal' ? 'Standard' : next === 'large' ? 'Large' : 'Extra Large';
    showToast(`Reading text size set to ${label}`);
  };

  const handleOpenLocalFiles = async (fileList: FileList) => {
    const imported: LocalFileRecord[] = [];
    for (const file of Array.from(fileList)) {
      const lower = file.name.toLowerCase();
      try {
        if (lower.endsWith('.xlsx')) {
          const sheets = await parseXlsxFile(file);
          imported.push({
            id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            kind: 'spreadsheet',
            extension: 'xlsx',
            updatedAt: Date.now(),
            sheets,
            sizeLabel: formatFileSize(file.size),
          });
        } else if (lower.endsWith('.csv')) {
          const text = await file.text();
          const sheet = parseCsvText(text, file.name.replace(/\.csv$/i, ''));
          imported.push({
            id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            kind: 'spreadsheet',
            extension: 'csv',
            updatedAt: Date.now(),
            sheets: [sheet],
            sizeLabel: formatFileSize(file.size),
          });
        } else if (lower.endsWith('.docx')) {
          const blocks = await parseDocxFile(file);
          imported.push({
            id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            kind: 'document',
            extension: 'docx',
            updatedAt: Date.now(),
            docBlocks: blocks,
            sizeLabel: formatFileSize(file.size),
          });
        } else if (lower.endsWith('.md') || lower.endsWith('.txt')) {
          const text = await file.text();
          const blocks = parseMarkdownOrText(text);
          imported.push({
            id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            kind: 'document',
            extension: lower.endsWith('.md') ? 'md' : 'txt',
            updatedAt: Date.now(),
            docBlocks: blocks,
            sizeLabel: formatFileSize(file.size),
          });
        } else if (lower.endsWith('.pdf')) {
          const pdfDataUrl = URL.createObjectURL(file);
          imported.push({
            id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            kind: 'pdf',
            extension: 'pdf',
            updatedAt: Date.now(),
            pdfDataUrl,
            sizeLabel: formatFileSize(file.size),
          });
        }
      } catch {
        showToast(`Could not open ${file.name}`);
      }
    }

    if (imported.length > 0) {
      setFiles((prev) => [...imported, ...prev]);
      const first = imported[0];
      const targetUrl =
        first.kind === 'spreadsheet'
          ? `omara://sheets/${first.id}`
          : first.kind === 'pdf'
            ? `omara://pdf/${first.id}`
            : `omara://docs/${first.id}`;
      executeNavigation(activeTab.id, targetUrl);
      showToast(`Opened ${first.name} on your device`);
    }
  };

  const createNewSpreadsheet = () => {
    const id = `file-xlsx-${Date.now()}`;
    const newRecord: LocalFileRecord = {
      id,
      name: `Spreadsheet_${files.filter((f) => f.kind === 'spreadsheet').length + 1}.xlsx`,
      kind: 'spreadsheet',
      extension: 'xlsx',
      updatedAt: Date.now(),
      sizeLabel: '4 KB',
      sheets: [
        {
          name: 'Sheet 1',
          rows: [
            ['Item', 'Category', 'Quantity', 'Price ($)', 'Total ($)'],
            ['Groceries', 'Home', '2', '45', '=C2*D2'],
            ['Books', 'Learning', '3', '20', '=C3*D3'],
            ['Total', '', '=SUM(C2:C3)', '', '=SUM(E2:E3)'],
          ],
        },
      ],
    };
    setFiles((prev) => [newRecord, ...prev]);
    executeNavigation(activeTab.id, `omara://sheets/${id}`);
  };

  const createNewWordDoc = (initialTitle?: string, initialBlocks?: DocBlock[]) => {
    const id = `file-docx-${Date.now()}`;
    const safeName = initialTitle
      ? `${initialTitle.replace(/[^a-z0-9]+/gi, '_').slice(0, 36)}.docx`
      : `Document_${files.filter((f) => f.kind === 'document').length + 1}.docx`;
    const newRecord: LocalFileRecord = {
      id,
      name: safeName,
      kind: 'document',
      extension: 'docx',
      updatedAt: Date.now(),
      sizeLabel: '5 KB',
      docBlocks: initialBlocks || [
        { id: `h1-${Date.now()}`, type: 'h1', text: initialTitle || 'Untitled Document' },
        { id: `p-${Date.now()}`, type: 'p', text: 'Start writing your notes here, then click Export .docx to save as a Microsoft Word file.' },
      ],
    };
    setFiles((prev) => [newRecord, ...prev]);
    executeNavigation(activeTab.id, `omara://docs/${id}`);
  };

  const handleClipWebPageToWord = (
    data: WebPageData,
    translated?: TranslatedWebContent | null
  ) => {
    const title = translated ? translated.title : data.title;
    const sourceBlocks = translated ? translated.blocks : data.blocks;
    const blocks: DocBlock[] = [
      { id: `clip-h1-${Date.now()}`, type: 'h1', text: title },
      {
        id: `clip-src-${Date.now()}`,
        type: 'quote',
        text: translated
          ? `Saved & translated to ${translated.targetLanguage} from ${data.finalUrl}`
          : `Saved cleanly from ${data.finalUrl}`,
      },
    ];
    sourceBlocks.slice(0, 45).forEach((b, idx) => {
      if ((b.type === 'h1' || b.type === 'h2' || b.type === 'h3') && b.text) {
        blocks.push({ id: `clip-${idx}`, type: b.type === 'h1' ? 'h2' : b.type, text: b.text });
      } else if (b.type === 'p' && b.text) {
        blocks.push({ id: `clip-${idx}`, type: 'p', text: b.text });
      } else if ((b.type === 'ul' || b.type === 'ol') && b.items) {
        b.items.slice(0, 8).forEach((item, i) => {
          blocks.push({ id: `clip-${idx}-${i}`, type: 'bullet', text: item });
        });
      } else if (b.type === 'blockquote' && b.text) {
        blocks.push({ id: `clip-${idx}`, type: 'quote', text: b.text });
      }
    });
    createNewWordDoc(title, blocks);
    showToast('Saved clean article to Word Studio (.docx)');
  };

  const handleExportNoteToWord = (note: StickyNoteItem) => {
    const lines = note.body
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const blocks: DocBlock[] = [
      { id: `note-h1-${Date.now()}`, type: 'h1', text: note.title || 'Sticky Note' },
      ...(lines.length > 0
        ? lines.map((line, idx) => ({
            id: `note-p-${Date.now()}-${idx}`,
            type: 'p' as const,
            text: line,
          }))
        : [{ id: `note-p-${Date.now()}`, type: 'p' as const, text: '' }]),
    ];
    const id = `file-docx-${Date.now()}`;
    const safeName = `${(note.title || 'Sticky_Note').replace(/[^a-z0-9]+/gi, '_').slice(0, 36)}.docx`;
    const newRecord: LocalFileRecord = {
      id,
      name: safeName,
      kind: 'document',
      extension: 'docx',
      updatedAt: Date.now(),
      sizeLabel: '4 KB',
      docBlocks: blocks,
    };
    setFiles((prev) => [newRecord, ...prev]);
    if (splitPane) {
      setSplitPane('docs');
      setSplitFileId(id);
    } else {
      executeNavigation(activeTab.id, `omara://docs/${id}`);
    }
    showToast('Opened sticky note in Word Studio (.docx)');
  };

  const handleSaveAiToWord = (title: string, content: string) => {
    const lines = content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const blocks: DocBlock[] = [
      { id: `ai-h1-${Date.now()}`, type: 'h1', text: title || 'AI Notes' },
      ...lines.map((line, idx) => {
        if (/^[-*•]\s+/.test(line)) {
          return {
            id: `ai-b-${Date.now()}-${idx}`,
            type: 'bullet' as const,
            text: line.replace(/^[-*•]\s+/, ''),
          };
        }
        return {
          id: `ai-p-${Date.now()}-${idx}`,
          type: 'p' as const,
          text: line.replace(/^#{1,3}\s+/, ''),
        };
      }),
    ];
    createNewWordDoc(title || 'AI_Notes', blocks);
    showToast('Saved AI response to Word Studio (.docx)');
  };

  const handleSelectFocusMode = (mode: BrowserFocusMode) => {
    const profile = BROWSER_FOCUS_PROFILES.find((p) => p.id === mode);
    if (!profile) return;
    setLayout((prev) => ({ ...prev, focusMode: mode }));
    // Replace built-in profile starter favorites while keeping any custom favorites the user manually added
    const builtInIds = new Set(
      BROWSER_FOCUS_PROFILES.flatMap((p) => p.bookmarks.map((b) => b.id))
    );
    setBookmarks((prev) => {
      const userCustom = prev.filter((b) => !builtInIds.has(b.id));
      return [...profile.bookmarks, ...userCustom];
    });
    showToast(`${profile.name} Focus active`);
  };

  const toggleBookmarkCurrent = () => {
    if (!activeTab || activeTab.url === 'omara://newtab') return;
    const exists = bookmarks.some((b) => b.url === activeTab.url);
    if (exists) {
      setBookmarks((prev) => prev.filter((b) => b.url !== activeTab.url));
      showToast('Removed from favorites');
    } else {
      setBookmarks((prev) => [
        ...prev,
        { id: `bm-${Date.now()}`, title: activeTab.title.slice(0, 24), url: activeTab.url },
      ]);
      showToast('Saved to favorites');
    }
  };

  const handleOpenExtension = (id: ExtensionId) => {
    if (id === 'vpn') {
      setOpenPopover((p) => (p === 'vpn' ? null : 'vpn'));
      return;
    }
    if (id === 'shields') {
      setOpenPopover((p) => (p === 'shields' ? null : 'shields'));
      return;
    }
    if (id === 'translate') {
      setOpenPopover((p) => (p === 'translate' ? null : 'translate'));
      return;
    }
    if (id === 'passwords') {
      setOpenPopover((p) => (p === 'passwords' ? null : 'passwords'));
      return;
    }
    if (id === 'downloads') {
      setOpenPopover((p) => (p === 'downloads' ? null : 'downloads'));
      return;
    }
    if (id === 'clipper') {
      if (activeTab.kind === 'web' && activeTab.webData) {
        handleClipWebPageToWord(
          activeTab.webData,
          activeTab.showingTranslation ? activeTab.translatedData : null
        );
      } else {
        showToast('Open any web page first to save it into Word (.docx).');
      }
      return;
    }
    const ext = extensions.find((e) => e.id === id);
    if (ext?.internalUrl) {
      executeNavigation(activeTab.id, ext.internalUrl);
    }
  };

  const isBookmarked = bookmarks.some((b) => b.url === activeTab.url);
  const spreadsheets = files.filter((f) => f.kind === 'spreadsheet');
  const wordDocs = files.filter((f) => f.kind === 'document');
  const activeSpreadsheet =
    spreadsheets.find((f) => f.id === activeTab.activeDocId) || spreadsheets[0] || null;
  const activeWordDoc =
    wordDocs.find((f) => f.id === activeTab.activeDocId) || wordDocs[0] || null;
  const splitSpreadsheet =
    spreadsheets.find((f) => f.id === splitFileId) || spreadsheets[0] || null;
  const splitWordDoc =
    wordDocs.find((f) => f.id === splitFileId) || wordDocs[0] || null;
  const activePdf =
    files.find((f) => f.kind === 'pdf' && f.id === activeTab.activeDocId) ||
    files.find((f) => f.kind === 'pdf') ||
    null;

  const pinnedExtensions = extensions.filter((e) => e.enabled && e.pinned);
  const activeWebHost = useMemo(() => {
    if (activeTab.kind !== 'web') return null;
    if (activeTab.webData?.host) return activeTab.webData.host.toLowerCase();
    try {
      return new URL(activeTab.url).hostname.toLowerCase();
    } catch {
      return null;
    }
  }, [activeTab.kind, activeTab.url, activeTab.webData?.host]);
  const siteExtensionsAllowed = !activeWebHost || !pausedExtensionHosts.includes(activeWebHost);
  const accent = ACCENT_THEMES[layout.accentColor] || ACCENT_THEMES.sky;
  const isVerticalTabs = layout.tabsPosition === 'left' || layout.tabsPosition === 'right';
  const isBottomToolbar = layout.toolbarPosition === 'bottom';

  const toolbarPadClass =
    layout.density === 'compact'
      ? 'px-2.5 py-1'
      : layout.density === 'spacious'
        ? 'px-4 py-3'
        : 'px-3 py-2';

  const sidebarWidthClass =
    layout.sidebarWidth === 'compact'
      ? 'w-44'
      : layout.sidebarWidth === 'wide'
        ? 'w-72'
        : 'w-56';

  const renderTabIcon = (kind: BrowserTab['kind'], favicon?: string) => {
    if (kind === 'web' && favicon) {
      return (
        <img
          src={favicon}
          alt=""
          className="w-3.5 h-3.5 rounded-[3px] object-contain shrink-0"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = 'none';
          }}
        />
      );
    }
    if (kind === 'sheets') {
      return <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    }
    if (kind === 'docs') {
      return <FileText className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />;
    }
    if (kind === 'vault' || kind === 'pdf') {
      return <FolderOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />;
    }
    if (kind === 'shields') {
      return <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    }
    if (kind === 'settings') {
      return <Settings className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 shrink-0" />;
    }
    if (kind === 'passwords') {
      return <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    }
    if (kind === 'history') {
      return <History className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />;
    }
    if (kind === 'downloads') {
      return <Download className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />;
    }
    return <Globe className="w-3.5 h-3.5 text-neutral-400 shrink-0" />;
  };

  const matchingPasswordsForActiveTab = useMemo(() => {
    if (!vaultUnlocked || activeTab.kind !== 'web' || !activeTab.url) return [];
    return findMatchingCredentials(vaultEntries, activeTab.url);
  }, [vaultUnlocked, activeTab.kind, activeTab.url, vaultEntries]);

  const handleAutofillOnActiveTab = useCallback(
    (entry: PasswordEntry) => {
      setAutofilledByTab((prev) => ({ ...prev, [activeTab.id]: entry }));
      showToast(`Autofilled "${entry.title}" offline`);
    },
    [activeTab.id, showToast]
  );

  const handleOpenAndAutofillEntry = useCallback(
    (entry: PasswordEntry) => {
      const targetUrl = /^https?:\/\//i.test(entry.domain)
        ? entry.domain
        : `https://${entry.domain}`;
      setAutofilledByTab((prev) => ({ ...prev, [activeTab.id]: entry }));
      executeNavigation(activeTab.id, targetUrl);
      showToast(`Opening ${entry.domain} with offline autofill ready`);
    },
    [activeTab.id, executeNavigation, showToast]
  );

  const renderWindowControls = (compact = false) => (
    <div className={`flex items-center ${compact ? 'gap-1' : 'gap-1.5'} shrink-0`}>
      <button
        type="button"
        onClick={cycleTextScale}
        title="Change reading text size"
        className="px-2 py-1 text-[11px] font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-300/60 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
      >
        {textScale === 'normal' ? 'Aa' : textScale === 'large' ? 'Aa+' : 'Aa++'}
      </button>

      <button
        type="button"
        onClick={() => {
          setEphemeral((v) => !v);
          showToast(
            !ephemeral
              ? 'Private Mode on — nothing is saved on this device'
              : 'Private Mode off — files & preferences saved locally'
          );
        }}
        title="Toggle zero-history Private Mode"
        className={`inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          ephemeral
            ? accent.activeBtn
            : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-300/60 dark:hover:bg-neutral-800'
        }`}
      >
        <EyeOff className="w-3.5 h-3.5" />
        {!compact && (
          <span className="hidden sm:inline">{ephemeral ? 'Private On' : 'Private'}</span>
        )}
      </button>

      <button
        type="button"
        onClick={() => setDarkMode((d) => !d)}
        title="Switch Light or Dark look"
        aria-label="Toggle theme"
        className="p-1.5 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-300/60 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
      >
        {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
      </button>

      <button
        type="button"
        onClick={handleClearSession}
        title="Clear all open tabs, history, and browser data"
        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/50 rounded-md transition-colors cursor-pointer whitespace-nowrap"
      >
        <Flame className="w-3.5 h-3.5" />
        {!compact && <span>Clear All</span>}
      </button>
    </div>
  );

  const horizontalTabStrip = (
    <div
      style={{
        backgroundColor: 'var(--omara-frame)',
        color: 'var(--omara-frame-text)',
        borderColor: 'var(--omara-border)',
      }}
      className={`relative hidden md:flex items-end justify-between gap-2 px-2 ${
        layout.tabsPosition === 'bottom'
          ? 'pb-1.5 pt-0.5'
          : isDesktopApp
            ? `pt-1.5 pb-0 min-h-[38px] omara-drag-region ${isMacDesktop ? 'pl-[76px]' : 'pr-[140px]'}`
            : 'pt-1.5 pb-0'
      } select-none shrink-0 transition-colors z-30`}
    >
      <div className="flex items-end gap-0.5 min-w-0 flex-1 overflow-x-auto">
        {/* Omara Pangolin Brand Mark (Top-Left, Edge Style) */}
        <button
          type="button"
          onClick={() => executeNavigation(activeTab.id, 'omara://newtab')}
          title="Omara Home"
          aria-label="Omara Home"
          className="self-center mr-1 mb-0.5 p-0.5 rounded-lg hover:bg-black/8 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0 flex items-center justify-center"
        >
          <OmaraLogo size={22} mode={ephemeral ? 'private' : 'default'} />
        </button>

        {/* Tab Search & Recent Tabs Dropdown Button (Edge / Chrome Style) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpenPopover((p) => (p === 'tabsearch' ? null : 'tabsearch'));
          }}
          title="Search open & recent tabs (Ctrl+Shift+A)"
          aria-label="Search open and recent tabs"
          aria-expanded={openPopover === 'tabsearch'}
          style={
            openPopover === 'tabsearch'
              ? {
                  backgroundColor: 'var(--omara-toolbar)',
                  color: 'var(--omara-toolbar-text)',
                }
              : { color: 'var(--omara-frame-text)' }
          }
          className="self-center mr-1.5 mb-0.5 p-1.5 rounded-lg omara-tab-inactive transition-colors cursor-pointer shrink-0"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>

        {tabs.map((tab, idx) => {
          const isActive = tab.id === activeTab.id;
          const nextTab = tabs[idx + 1];
          const showDivider = !isActive && nextTab && nextTab.id !== activeTab.id;
          const isBottomTabs = layout.tabsPosition === 'bottom';
          return (
            <React.Fragment key={tab.id}>
              <div
                onClick={() => switchToTab(tab.id)}
                onDoubleClick={() => handleTogglePinTab(tab.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setTabContextMenu({ tabId: tab.id, x: e.clientX, y: e.clientY });
                }}
                title={
                  tab.sleeping
                    ? `${tab.title} (Sleeping to save RAM — click to wake)`
                    : tab.pinned
                      ? `${tab.title} (Pinned — double-click to unpin)`
                      : tab.title
                }
                style={
                  isActive
                    ? {
                        backgroundColor: 'var(--omara-toolbar)',
                        color: 'var(--omara-toolbar-text)',
                      }
                    : {
                        color: 'var(--omara-frame-muted)',
                      }
                }
                className={`omara-no-drag omara-tap-target omara-tab-enter group relative flex items-center gap-1.5 ${
                  tab.pinned
                    ? 'max-w-[132px] min-w-[74px] shrink-0 px-2.5'
                    : 'max-w-[230px] min-w-[110px] flex-1 px-3'
                } ${
                  layout.density === 'compact' ? 'py-1.5' : 'py-2'
                } ${
                  isBottomTabs ? 'rounded-b-[10px]' : 'rounded-t-[10px]'
                } text-xs cursor-pointer transition-colors overflow-hidden ${
                  isActive
                    ? isBottomTabs
                      ? 'font-medium -mt-px z-10'
                      : 'font-medium -mb-px z-10'
                    : 'omara-tab-inactive mb-0.5 rounded-[8px]'
                } ${tab.sleeping && !isActive ? 'opacity-65' : ''}`}
              >
                {renderTabIcon(tab.kind, tab.favicon)}
                <span className="truncate flex-1">{tab.title}</span>

                {(tab.isAudible || tab.isMuted) && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleMuteTab(tab.id);
                    }}
                    title={tab.isMuted ? 'Unmute tab audio' : 'Mute tab audio'}
                    aria-label={tab.isMuted ? `Unmute ${tab.title}` : `Mute ${tab.title}`}
                    className={`p-0.5 rounded-md cursor-pointer omara-chrome-btn shrink-0 ${
                      tab.isMuted
                        ? 'text-red-500'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {tab.isMuted ? (
                      <VolumeX className="w-3 h-3" />
                    ) : (
                      <Volume2 className="w-3 h-3" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleTogglePinTab(tab.id);
                  }}
                  title={tab.pinned ? 'Unpin tab' : 'Pin tab'}
                  aria-label={tab.pinned ? `Unpin ${tab.title}` : `Pin ${tab.title}`}
                  className={`p-0.5 rounded-md transition-opacity cursor-pointer omara-chrome-btn shrink-0 ${
                    tab.pinned
                      ? 'text-amber-600 dark:text-amber-400 opacity-90'
                      : 'opacity-0 group-hover:opacity-65 hover:opacity-100'
                  }`}
                >
                  <Pin className="w-2.5 h-2.5" />
                </button>

                {!tab.pinned && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                    aria-label={`Close ${tab.title}`}
                    className={`p-0.5 rounded-md transition-opacity cursor-pointer omara-chrome-btn shrink-0 ${
                      isActive
                        ? 'opacity-65 hover:opacity-100'
                        : 'opacity-0 group-hover:opacity-75 hover:opacity-100'
                    }`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              {showDivider && (
                <span
                  aria-hidden="true"
                  className="self-center h-3.5 w-px mx-0.5 shrink-0 opacity-50"
                  style={{ backgroundColor: 'var(--omara-frame-muted)' }}
                />
              )}
            </React.Fragment>
          );
        })}

        <button
          type="button"
          onClick={() => openInNewTab('omara://newtab')}
          title="New Tab (Ctrl+T)"
          aria-label="New tab"
          style={{ color: 'var(--omara-frame-text)' }}
          className="self-center p-1.5 ml-1 mb-0.5 rounded-lg transition-colors cursor-pointer shrink-0 omara-tab-inactive"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Quiet right corner: Memory Saver, Update available & Private Mode indicator */}
      <div className="flex items-center gap-1.5 shrink-0 pb-1">
        {isDesktopApp && memoryStats && (
          <button
            type="button"
            onClick={() => void handleFreeMemory()}
            title={`Memory Saver — ${memoryStats.totalMb} MB RAM used (${memoryStats.processCount} processes). Click to sleep idle tabs & free RAM.`}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-lg omara-chrome-btn cursor-pointer transition-colors"
            style={{ color: 'var(--omara-frame-text)' }}
          >
            <Zap className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            <span className="font-mono tabular-nums">{memoryStats.totalMb} MB</span>
          </button>
        )}
        {updateInfo?.hasUpdate && (
          <button
            type="button"
            onClick={() => {
              const target =
                updateInfo.downloadUrl ||
                updateInfo.releaseUrl ||
                'https://github.com/omarhawraz/omara-private-browser/releases/latest';
              if (window.omaraDesktop?.openExternal) {
                void window.omaraDesktop.openExternal(target);
              } else {
                openInNewTab(target);
              }
            }}
            title={`Download Omara v${updateInfo.latestVersion}`}
            className="omara-popover-enter inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shadow-xs"
          >
            <Download className="w-3 h-3" />
            <span>Update v{updateInfo.latestVersion}</span>
          </button>
        )}
        {ephemeral && (
          <button
            type="button"
            onClick={() => {
              setEphemeral(false);
              showToast('Private Mode off — files & preferences saved locally');
            }}
            title="Private Mode is active — click to exit"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--omara-accent-soft)',
              color: 'var(--omara-accent-text)',
            }}
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>Private</span>
          </button>
        )}
      </div>

      {/* Tab Search & Recent Tabs Popover */}
      {openPopover === 'tabsearch' && (
        <TabSearchPopover
          tabs={tabs}
          activeTabId={activeTab.id}
          closedTabs={closedTabs}
          recentHistory={historyEntries.filter((h) => h.kind === 'web' || h.kind === 'search')}
          anchorBottom={layout.tabsPosition === 'bottom'}
          onSelectTab={(id) => switchToTab(id)}
          onCloseTab={(id) => closeTab(id)}
          onReopenClosedTab={handleReopenClosedTab}
          onOpenUrl={(url) => openInNewTab(url)}
          onNewTab={() => openInNewTab('omara://newtab')}
          onClose={() => setOpenPopover(null)}
        />
      )}
    </div>
  );

  const verticalTabSidebar = (
    <aside
      style={{
        backgroundColor: 'var(--omara-frame)',
        color: 'var(--omara-frame-text)',
        borderColor: 'var(--omara-border)',
      }}
      className={`hidden md:flex ${sidebarWidthClass} h-full ${
        layout.tabsPosition === 'left' ? 'border-r' : 'border-l'
      } flex-col justify-between shrink-0 select-none transition-colors`}
    >
      <div className="flex flex-col min-h-0 flex-1">
        {/* Clean Header & New Tab */}
        <div
          className="flex items-center justify-between px-3 py-2.5 border-b"
          style={{ borderColor: 'var(--omara-border)' }}
        >
          <span className="font-display text-sm font-semibold tracking-tight inline-flex items-center gap-2">
            <OmaraLogo size={20} mode={ephemeral ? 'private' : 'default'} />
            <span>Omara</span>
          </span>
          <button
            type="button"
            onClick={() => openInNewTab('omara://newtab')}
            title="New Tab (Ctrl+T)"
            style={{
              backgroundColor: 'var(--omara-accent)',
              color: 'var(--omara-accent-fg)',
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg transition-opacity hover:opacity-90 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Tab</span>
          </button>
        </div>

        {/* Vertical Open Tabs List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          <div
            className="px-2 pt-1 pb-1 text-[11px] font-medium"
            style={{ color: 'var(--omara-frame-muted)' }}
          >
            Open tabs · {tabs.length}
          </div>
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                onClick={() => switchToTab(tab.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setTabContextMenu({ tabId: tab.id, x: e.clientX, y: e.clientY });
                }}
                style={
                  isActive
                    ? {
                        backgroundColor: 'var(--omara-toolbar)',
                        color: 'var(--omara-toolbar-text)',
                      }
                    : { color: 'var(--omara-frame-muted)' }
                }
                className={`omara-tab-enter-vertical group flex items-center gap-2 px-2.5 ${
                  layout.density === 'compact' ? 'py-1.5' : 'py-2'
                } rounded-lg text-xs cursor-pointer transition-colors ${
                  isActive ? 'font-medium shadow-xs' : 'omara-tab-inactive'
                } ${tab.sleeping && !isActive ? 'opacity-65' : ''}`}
              >
                {renderTabIcon(tab.kind, tab.favicon)}
                <span className="truncate flex-1">{tab.title}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                  aria-label={`Close ${tab.title}`}
                  className="p-0.5 rounded-md omara-chrome-btn opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}

          {/* Favorites tucked inside vertical sidebar if configured */}
          {layout.favoritesPosition === 'sidebar' && (
            <div
              className="pt-4 mt-3 border-t space-y-0.5"
              style={{ borderColor: 'var(--omara-border)' }}
            >
              <div
                className="px-2 pb-1 text-[11px] font-medium"
                style={{ color: 'var(--omara-frame-muted)' }}
              >
                Favorites
              </div>
              {bookmarks.map((bm) => (
                <button
                  key={bm.id}
                  type="button"
                  onClick={() => executeNavigation(activeTab.id, bm.url)}
                  style={{ color: 'var(--omara-frame-text)' }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 text-xs omara-tab-inactive rounded-lg transition-colors cursor-pointer text-left truncate"
                >
                  <Star className="w-3 h-3 opacity-65 shrink-0" />
                  <span className="truncate">{bm.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Controls inside Vertical Sidebar */}
      <div
        className="p-2.5 border-t flex items-center justify-between gap-1"
        style={{ borderColor: 'var(--omara-border)' }}
      >
        {renderWindowControls(true)}
      </div>
    </aside>
  );

  const bookmarksBarVisible =
    layout.favoritesPosition === 'top' || (layout.favoritesPosition === 'sidebar' && !isVerticalTabs);
  const hasOuterLayer = layout.edgeFrame !== false;

  const addressToolbar = (
    <div
      style={{
        backgroundColor: 'var(--omara-toolbar)',
        color: 'var(--omara-toolbar-text)',
        borderColor: 'var(--omara-border)',
      }}
      className={`relative flex items-center gap-2 md:gap-2.5 ${toolbarPadClass} ${
        isDesktopApp && layout.tabsPosition !== 'top' && !isBottomToolbar
          ? `omara-drag-region ${isMacDesktop ? 'pl-[76px]' : 'pr-[140px]'}`
          : ''
      } ${
        isBottomToolbar
          ? hasOuterLayer
            ? ''
            : 'border-t'
          : hasOuterLayer && !bookmarksBarVisible
            ? 'border-b md:border-b-0'
            : 'border-b'
      } shrink-0 transition-colors z-20`}
    >
      {/* Desktop/Tablet Navigation Controls (Mobile uses bottom bar) */}
      <div className="hidden md:flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={handleBack}
          disabled={activeTab.historyIndex <= 0 && !activeTab.nativeCanGoBack}
          aria-label="Back"
          title="Back"
          className="p-1.5 rounded-lg omara-chrome-btn disabled:opacity-30 cursor-pointer disabled:cursor-default transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleForward}
          disabled={activeTab.historyIndex >= activeTab.history.length - 1 && !activeTab.nativeCanGoForward}
          aria-label="Forward"
          title="Forward"
          className="p-1.5 rounded-lg omara-chrome-btn disabled:opacity-30 cursor-pointer disabled:cursor-default transition-colors"
        >
          <ArrowRight className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleReload}
          aria-label="Reload page"
          title="Reload"
          className="p-1.5 rounded-lg omara-chrome-btn cursor-pointer transition-colors"
        >
          <RotateCw className={`w-4 h-4 ${activeTab.loading ? 'animate-spin' : ''}`} />
        </button>
        <button
          type="button"
          onClick={() => executeNavigation(activeTab.id, 'omara://newtab')}
          aria-label="Home"
          title="Home"
          className="p-1.5 rounded-lg omara-chrome-btn cursor-pointer transition-colors"
        >
          <Home className="w-4 h-4" />
        </button>
      </div>

      {/* Native DuckDuckGo-style Address & Search Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (omniboxSelectedIdx >= 0 && omniboxSelectedIdx < omniboxSuggestions.length) {
            const chosen = omniboxSuggestions[omniboxSelectedIdx];
            setOmniboxFocused(false);
            setOmniboxSelectedIdx(-1);
            omniboxRef.current?.blur();
            if (chosen.kind === 'ai') {
              handleAskAiFromSearch(chosen.value);
            } else {
              executeNavigation(activeTab.id, chosen.value);
            }
            return;
          }
          if (addressDraft.trim()) {
            setOmniboxFocused(false);
            setOmniboxSelectedIdx(-1);
            executeNavigation(activeTab.id, addressDraft.trim());
            omniboxRef.current?.blur();
          }
        }}
        className={`relative flex-1 min-w-0 flex items-center gap-1.5 md:gap-2 omara-omnibox rounded-lg px-2.5 min-h-[38px] md:min-h-0 ${
          layout.density === 'compact' ? 'py-1' : 'py-1.5'
        } transition-all`}
      >
        <button
          type="button"
          onClick={() => setOpenPopover((p) => (p === 'shields' ? null : 'shields'))}
          title={
            shields.enabled
              ? 'Privacy Protection active — view blocked trackers & ads'
              : 'Privacy Protection paused — click to enable'
          }
          aria-label="Site privacy and ad blocker"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md omara-chrome-btn transition-colors cursor-pointer shrink-0"
        >
          {shields.enabled ? (
            <ShieldCheck className="w-4 h-4 md:w-3.5 md:h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <ShieldOff className="w-4 h-4 md:w-3.5 md:h-3.5 text-neutral-400 shrink-0" />
          )}
          {activeTab.webData && activeTab.webData.summary.totalBlocked > 0 && (
            <span className="text-[11px] font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
              {activeTab.webData.summary.totalBlocked}
            </span>
          )}
        </button>

        <input
          ref={omniboxRef}
          type="text"
          value={addressDraft}
          onFocus={() => setOmniboxFocused(true)}
          onBlur={() => window.setTimeout(() => setOmniboxFocused(false), 120)}
          onChange={(e) => {
            setAddressDraft(e.target.value);
            setOmniboxSelectedIdx(-1);
          }}
          onKeyDown={(e) => {
            if (e.altKey && e.key === 'Enter' && addressDraft.trim()) {
              e.preventDefault();
              setOmniboxFocused(false);
              setOmniboxSelectedIdx(-1);
              omniboxRef.current?.blur();
              handleAskAiFromSearch(addressDraft.trim());
              return;
            }
            if (!omniboxSuggestions.length) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOmniboxSelectedIdx((prev) =>
                prev < omniboxSuggestions.length - 1 ? prev + 1 : 0
              );
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setOmniboxSelectedIdx((prev) =>
                prev > 0 ? prev - 1 : omniboxSuggestions.length - 1
              );
            } else if (e.key === 'Escape') {
              setOmniboxFocused(false);
              setOmniboxSelectedIdx(-1);
            }
          }}
          placeholder="Search privately or enter address"
          aria-label="Address bar"
          autoComplete="off"
          style={{ color: 'var(--omara-toolbar-text)' }}
          className="flex-1 min-w-0 bg-transparent text-[14px] md:text-[13px] placeholder:opacity-55 focus:outline-none"
        />

        {omniboxFocused && addressDraft.length > 0 && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setAddressDraft('');
              setOmniboxSelectedIdx(-1);
              omniboxRef.current?.focus();
            }}
            aria-label="Clear address bar"
            style={{ color: 'var(--omara-toolbar-muted)' }}
            className="p-1 rounded-md omara-chrome-btn transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        {activeTab.kind === 'web' &&
          (isDesktopApp ? activeTab.url.startsWith('http') : Boolean(activeTab.webData)) && (
          <button
            type="button"
            onClick={() => setOpenPopover((p) => (p === 'translate' ? null : 'translate'))}
            title={
              activeTab.showingTranslation && activeTab.translatedData
                ? `Translated to ${activeTab.translatedData.targetLanguage}`
                : 'Translate this page'
            }
            aria-label="Translate this page"
            style={
              activeTab.showingTranslation || openPopover === 'translate'
                ? {
                    backgroundColor: 'var(--omara-accent-soft)',
                    color: 'var(--omara-accent-text)',
                  }
                : { color: 'var(--omara-toolbar-muted)' }
            }
            className="p-1.5 md:p-1 rounded-md omara-chrome-btn transition-colors cursor-pointer shrink-0"
          >
            <Languages className={`w-4 h-4 md:w-3.5 md:h-3.5 ${activeTab.translating ? 'animate-pulse' : ''}`} />
          </button>
        )}

        {activeTab.kind === 'web' && (
          <button
            type="button"
            onClick={handleReload}
            aria-label="Reload page"
            title="Reload"
            style={{ color: 'var(--omara-toolbar-muted)' }}
            className="md:hidden p-1.5 rounded-md omara-chrome-btn transition-colors cursor-pointer shrink-0"
          >
            <RotateCw className={`w-4 h-4 ${activeTab.loading ? 'animate-spin' : ''}`} />
          </button>
        )}

        {activeTab.kind === 'web' && (activeTab.zoomFactor ?? 1) !== 1 && (
          <button
            type="button"
            onClick={() => handleAdjustZoom('reset')}
            title="Click to reset zoom to 100% (Ctrl+0)"
            aria-label="Reset zoom"
            style={{
              backgroundColor: 'var(--omara-accent-soft)',
              color: 'var(--omara-accent-text)',
            }}
            className="px-1.5 py-0.5 rounded-md text-[11px] font-mono tabular-nums font-semibold cursor-pointer shrink-0"
          >
            {Math.round((activeTab.zoomFactor ?? 1) * 100)}%
          </button>
        )}

        {activeTab.url !== 'omara://newtab' && (
          <button
            type="button"
            onClick={toggleBookmarkCurrent}
            title={isBookmarked ? 'Remove favorite' : 'Add to favorites'}
            aria-label="Toggle favorite"
            className="p-1.5 md:p-1 rounded-md omara-chrome-btn transition-colors cursor-pointer shrink-0"
            style={{ color: isBookmarked ? 'var(--omara-accent)' : 'var(--omara-toolbar-muted)' }}
          >
            <Star className={`w-4 h-4 md:w-3.5 md:h-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
          </button>
        )}

        {omniboxFocused && omniboxSuggestions.length > 0 && (
          <SearchSuggestionsDropdown
            query={addressDraft}
            rows={omniboxSuggestions}
            selectedIndex={omniboxSelectedIdx}
            anchorBottom={isBottomToolbar}
            onHoverIndex={setOmniboxSelectedIdx}
            onSelectRow={(row: SuggestionRow) => {
              setOmniboxFocused(false);
              setOmniboxSelectedIdx(-1);
              omniboxRef.current?.blur();
              if (row.kind === 'ai') {
                handleAskAiFromSearch(row.value);
              } else {
                executeNavigation(activeTab.id, row.value);
              }
            }}
          />
        )}
      </form>

      {/* Right Action Cluster */}
      <div className="relative flex items-center gap-0.5 shrink-0">
        {/* Signature DuckDuckGo-style Fire Button (Desktop & Tablet) */}
        <button
          type="button"
          onClick={() => setOpenPopover((p) => (p === 'fire' ? null : 'fire'))}
          title="Burn tabs and browsing data"
          aria-label="Burn tabs and browsing data"
          aria-expanded={openPopover === 'fire'}
          className={`hidden md:inline-flex items-center justify-center p-1.5 rounded-lg transition-colors cursor-pointer ${
            openPopover === 'fire'
              ? 'bg-[#de5833]/15 text-[#de5833]'
              : 'text-[#de5833] hover:bg-[#de5833]/12'
          }`}
        >
          <Flame className="w-4 h-4" />
        </button>

        {/* Privacy VPN Quick Button */}
        <button
          type="button"
          onClick={() => setOpenPopover((p) => (p === 'vpn' ? null : 'vpn'))}
          title={vpn.connected ? `Omara VPN · ${activeNode.city}, ${activeNode.code}` : 'Omara VPN Off'}
          aria-label="Omara VPN"
          style={
            openPopover === 'vpn'
              ? {
                  backgroundColor: 'var(--omara-accent-soft)',
                  color: 'var(--omara-accent-text)',
                }
              : undefined
          }
          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium omara-chrome-btn transition-colors cursor-pointer whitespace-nowrap"
        >
          <Lock
            className={`w-4 h-4 md:w-3.5 md:h-3.5 shrink-0 ${
              vpn.connected ? 'text-emerald-600 dark:text-emerald-400' : 'opacity-55'
            }`}
          />
          {vpn.connected && (
            <span className="hidden lg:inline text-[11px] font-medium opacity-80">
              {activeNode.code}
            </span>
          )}
        </button>

        {/* User-Pinned Extensions (Desktop & Tablet) */}
        {pinnedExtensions.map((ext) => {
          if (ext.id === 'shields') {
            return (
              <button
                key={ext.id}
                type="button"
                onClick={() => handleOpenExtension('shields')}
                title="Omara Ad Blocker"
                className="hidden md:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium omara-chrome-btn transition-colors cursor-pointer whitespace-nowrap"
              >
                {shields.enabled ? (
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <ShieldOff className="w-3.5 h-3.5 opacity-55 shrink-0" />
                )}
                <span className="font-mono tabular-nums text-[11px]">
                  {activeTab.webData
                    ? activeTab.webData.summary.totalBlocked
                    : stats.adsBlocked + stats.trackersBlocked}
                </span>
              </button>
            );
          }

          if (ext.id === 'vpn') return null;

          if (ext.id === 'translate') {
            return (
              <button
                key={ext.id}
                type="button"
                onClick={() => handleOpenExtension('translate')}
                title="Omara Page Translator"
                className="hidden md:inline-flex items-center gap-1 p-1.5 rounded-lg text-xs font-medium omara-chrome-btn transition-colors cursor-pointer whitespace-nowrap"
              >
                <Languages className="w-4 h-4 shrink-0" style={{ color: 'var(--omara-accent)' }} />
                {layout.showExtensionLabels && (
                  <span className="hidden lg:inline pr-1">Translate</span>
                )}
              </button>
            );
          }

          if (ext.id === 'passwords') {
            const matchCount = matchingPasswordsForActiveTab.length;
            return (
              <button
                key={ext.id}
                type="button"
                onClick={() => handleOpenExtension('passwords')}
                title="Omara Password Vault"
                className="hidden md:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium omara-chrome-btn transition-colors cursor-pointer whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                {matchCount > 0 ? (
                  <span className="font-mono tabular-nums text-[11px]">{matchCount}</span>
                ) : (
                  layout.showExtensionLabels && (
                    <span className="hidden xl:inline">{ext.shortName}</span>
                  )
                )}
              </button>
            );
          }

          if (ext.id === 'downloads') {
            return null;
          }

          const iconMap: Record<ExtensionId, React.ReactNode> = {
            shields: <ShieldCheck className="w-3.5 h-3.5" />,
            vpn: <Lock className="w-3.5 h-3.5" />,
            translate: <Languages className="w-3.5 h-3.5" />,
            passwords: <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
            downloads: <Download className="w-3.5 h-3.5" />,
            sheets: <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
            docs: <FileText className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />,
            vault: <FolderOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />,
            clipper: <Scissors className="w-3.5 h-3.5" />,
          };

          return (
            <button
              key={ext.id}
              type="button"
              onClick={() => handleOpenExtension(ext.id)}
              title={ext.name}
              className="hidden md:inline-flex items-center gap-1 p-1.5 rounded-lg text-xs font-medium omara-chrome-btn transition-colors cursor-pointer whitespace-nowrap"
            >
              {iconMap[ext.id]}
              {layout.showExtensionLabels && (
                <span className="hidden xl:inline pr-1">{ext.shortName}</span>
              )}
            </button>
          );
        })}

        {/* Dedicated Always-Visible Downloads Flyout Button (Edge-style) */}
        {(() => {
          const activeDownloads = downloads.filter(
            (d) => d.status === 'downloading' || d.status === 'queued'
          ).length;
          return (
            <button
              type="button"
              onClick={() => setOpenPopover((p) => (p === 'downloads' ? null : 'downloads'))}
              title="Downloads (Ctrl+J)"
              aria-label="Downloads"
              aria-expanded={openPopover === 'downloads'}
              style={
                openPopover === 'downloads' || activeTab.kind === 'downloads'
                  ? {
                      backgroundColor: 'var(--omara-accent-soft)',
                      color: 'var(--omara-accent-text)',
                    }
                  : undefined
              }
              className="hidden sm:inline-flex items-center gap-1 p-1.5 rounded-lg omara-chrome-btn transition-colors cursor-pointer"
            >
              <Download
                className={`w-4 h-4 ${
                  activeDownloads > 0 ? 'text-sky-600 dark:text-sky-400 animate-bounce' : ''
                }`}
              />
              {activeDownloads > 0 && (
                <span className="font-mono tabular-nums text-[11px] font-semibold text-sky-600 dark:text-sky-400 pr-0.5">
                  {activeDownloads}
                </span>
              )}
            </button>
          );
        })()}

        {/* Extensions Menu Button */}
        <button
          type="button"
          onClick={() => setOpenPopover((p) => (p === 'extensions' ? null : 'extensions'))}
          title="Extensions"
          aria-label="Extensions menu"
          aria-expanded={openPopover === 'extensions'}
          style={
            openPopover === 'extensions' || activeTab.kind === 'extensions'
              ? {
                  backgroundColor: 'var(--omara-accent-soft)',
                  color: 'var(--omara-accent-text)',
                }
              : undefined
          }
          className="hidden sm:inline-flex p-1.5 rounded-lg omara-chrome-btn transition-colors cursor-pointer"
        >
          <Puzzle className="w-4 h-4" />
        </button>

        <span
          aria-hidden="true"
          className="hidden md:inline-block h-4 w-px mx-1 shrink-0"
          style={{ backgroundColor: 'var(--omara-border)' }}
        />

        {/* Customize Theme & Layout Panel Toggle (Desktop & Tablet) */}
        <button
          type="button"
          onClick={() => {
            setOpenPopover(null);
            setShowCustomizePanel((v) => {
              if (!v) setShowAiPanel(false);
              return !v;
            });
          }}
          title="Customize browser colors & layout"
          aria-label="Customize Omara"
          style={
            showCustomizePanel
              ? {
                  backgroundColor: 'var(--omara-accent-soft)',
                  color: 'var(--omara-accent-text)',
                }
              : undefined
          }
          className="hidden md:inline-flex p-1.5 rounded-lg omara-chrome-btn transition-colors cursor-pointer"
        >
          <Palette className="w-4 h-4" />
        </button>

        {/* Desktop & Tablet Browser Menu (⋮) — Mobile uses bottom nav bar */}
        <button
          type="button"
          onClick={() => setOpenPopover((p) => (p === 'menu' ? null : 'menu'))}
          title="Omara menu"
          aria-label="Browser menu"
          aria-expanded={openPopover === 'menu'}
          style={
            openPopover === 'menu'
              ? {
                  backgroundColor: 'var(--omara-accent-soft)',
                  color: 'var(--omara-accent-text)',
                }
              : undefined
          }
          className="hidden md:inline-flex p-1.5 rounded-lg omara-chrome-btn transition-colors cursor-pointer"
        >
          <MoreVertical className="w-4 h-4" />
        </button>

        {/* Edge-Style Multi-AI Side Panel Button (Matches Omara Warm Sand Chrome) */}
        <button
          type="button"
          onClick={() => {
            setOpenPopover(null);
            setShowAiPanel((v) => {
              if (!v) setShowCustomizePanel(false);
              return !v;
            });
          }}
          title="AI Side Panel — Gemini, Copilot, Claude, ChatGPT, or any AI"
          aria-label="Toggle AI Side Panel"
          aria-expanded={showAiPanel}
          style={
            showAiPanel
              ? {
                  backgroundColor: 'var(--omara-accent-soft)',
                  color: 'var(--omara-accent-text)',
                }
              : undefined
          }
          className="inline-flex items-center gap-1.5 px-2 md:px-2.5 py-1.5 rounded-lg text-xs font-medium omara-chrome-btn transition-colors cursor-pointer ml-0.5 shrink-0"
        >
          <Sparkles
            className="w-3.5 h-3.5 shrink-0"
            style={{ color: 'var(--omara-accent)' }}
          />
          <span className="hidden lg:inline whitespace-nowrap">
            {BUILT_IN_AI_PROVIDERS.find((p) => p.id === selectedAiProvider)?.name ||
              customAiProviders.find((p) => p.id === selectedAiProvider)?.name ||
              'AI'}
          </span>
        </button>

        {openPopover === 'fire' && (
          <div
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Burn browsing data"
            className={`omara-popover-enter hidden md:block absolute right-0 ${
              isBottomToolbar ? 'bottom-full mb-2' : 'top-full mt-2'
            } z-50 w-76 max-w-[calc(100vw-16px)] bg-white dark:bg-[#2b2b2b] border border-neutral-200 dark:border-[#3d3d3d] rounded-xl shadow-xl p-4`}
          >
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#de5833]/12 text-[#de5833] flex items-center justify-center shrink-0">
                <Flame className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  Burn tabs and data?
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">
                  Closes all {tabs.length} open {tabs.length === 1 ? 'tab' : 'tabs'} and clears local history, downloads, and temporary caches.
                </p>
              </div>
            </div>

            <div className="mt-3.5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpenPopover(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearSession}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#de5833] hover:bg-[#c84c29] text-white transition-colors cursor-pointer shadow-xs"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Burn</span>
              </button>
            </div>
          </div>
        )}

        {openPopover === 'shields' && (
          <ShieldPopover
            shields={shields}
            stats={stats}
            currentPageSummary={activeTab.webData?.summary}
            currentHost={activeTab.webData?.host}
            anchorBottom={isBottomToolbar}
            onUpdateShields={setShields}
            onOpenFullSettings={() => executeNavigation(activeTab.id, 'omara://shields')}
            onClose={() => setOpenPopover(null)}
          />
        )}

        {openPopover === 'vpn' && (
          <VpnPopover
            vpn={vpn}
            activeNode={activeNode}
            anchorBottom={isBottomToolbar}
            onUpdateVpn={setVpn}
            onClose={() => setOpenPopover(null)}
          />
        )}

        {openPopover === 'translate' && (
          <TranslatePopover
            config={translationConfig}
            canTranslateCurrent={Boolean(
              activeTab.kind === 'web' &&
                (isDesktopApp ? activeTab.url.startsWith('http') : Boolean(activeTab.webData))
            )}
            translating={Boolean(activeTab.translating)}
            showingTranslation={Boolean(activeTab.showingTranslation)}
            translatedData={activeTab.translatedData}
            translationError={activeTab.translationError}
            anchorBottom={isBottomToolbar}
            onUpdateConfig={setTranslationConfig}
            onTranslateNow={async (lang) => {
              if (isDesktopApp && activeTab.kind === 'web') {
                const ctrl = nativeControllersRef.current.get(activeTab.id);
                if (!ctrl) return;
                const resolved = resolveTranslationLanguage(lang);
                updateTab(activeTab.id, (t) => ({
                  ...t,
                  translating: true,
                  translationError: null,
                }));
                try {
                  const res = await ctrl.translatePage(resolved.translateCode, Boolean(resolved.rtl));
                  updateTab(activeTab.id, (t) => ({
                    ...t,
                    translating: false,
                    showingTranslation: true,
                    translationError: null,
                    translatedData: {
                      targetLanguage: resolved.name,
                      detectedLanguage: res.detectedLang || 'Original',
                      title: t.title,
                      description: '',
                      blocks: [],
                      links: [],
                    },
                  }));
                  showToast(`Translated page into ${resolved.name}`);
                } catch (err) {
                  updateTab(activeTab.id, (t) => ({
                    ...t,
                    translating: false,
                    translationError:
                      err instanceof Error ? err.message : 'Unable to translate this page.',
                  }));
                }
                return;
              }
              if (activeTab.kind === 'web' && activeTab.webData) {
                void translateTabPage(activeTab.id, activeTab.webData, lang);
              }
            }}
            onShowOriginal={() => {
              cancelTabTranslation(activeTab.id);
              if (isDesktopApp && activeTab.kind === 'web') {
                void nativeControllersRef.current.get(activeTab.id)?.restoreOriginalPage();
              }
              updateTab(activeTab.id, (t) => ({
                ...t,
                translating: false,
                showingTranslation: false,
              }));
            }}
            onClose={() => setOpenPopover(null)}
          />
        )}

        {openPopover === 'passwords' && (
          <PasswordPopover
            hasVault={Boolean(encryptedVaultBlob)}
            unlocked={vaultUnlocked}
            entries={vaultEntries}
            currentUrl={activeTab.url}
            currentTitle={activeTab.title}
            anchorBottom={isBottomToolbar}
            onCreateVault={handleCreateVault}
            onUnlockVault={handleUnlockVault}
            onLockVault={handleLockVault}
            onQuickSaveEntry={handleSavePasswordEntry}
            onAutofillCurrentPage={handleAutofillOnActiveTab}
            onOpenFullVault={() => executeNavigation(activeTab.id, 'omara://passwords')}
            onNotify={showToast}
            onClose={() => setOpenPopover(null)}
          />
        )}

        {openPopover === 'history' && (
          <HistoryPopover
            entries={historyEntries}
            closedTabs={closedTabs}
            ephemeral={ephemeral}
            historyPaused={historyPaused}
            anchorBottom={isBottomToolbar}
            onOpenUrl={(url) => executeNavigation(activeTab.id, url)}
            onOpenInNewTab={openInNewTab}
            onReopenClosedTab={handleReopenClosedTab}
            onToggleHistoryPaused={() => {
              setHistoryPaused((p) => {
                showToast(!p ? 'Browsing history paused.' : 'Browsing history resumed.');
                return !p;
              });
            }}
            onOpenFullHistory={() => executeNavigation(activeTab.id, 'omara://history')}
            onClose={() => setOpenPopover(null)}
          />
        )}

        {openPopover === 'downloads' && (
          <DownloadPopover
            downloads={downloads}
            anchorBottom={isBottomToolbar}
            onStartDownload={handleStartDownload}
            onPauseDownload={handlePauseDownload}
            onResumeDownload={handleResumeDownload}
            onCancelDownload={handleCancelDownload}
            onRetryDownload={handleRetryDownload}
            onDeleteDownload={handleDeleteDownload}
            onClearFinished={handleClearFinishedDownloads}
            onOpenFullManager={() => executeNavigation(activeTab.id, 'omara://downloads')}
            onNotify={showToast}
            onClose={() => setOpenPopover(null)}
          />
        )}

        {openPopover === 'extensions' && (
          <ExtensionsPopover
            extensions={extensions}
            currentHost={activeWebHost}
            siteExtensionsAllowed={siteExtensionsAllowed}
            anchorBottom={isBottomToolbar}
            onToggleSiteAllowed={() => {
              if (!activeWebHost) return;
              setPausedExtensionHosts((prev) => {
                const isPaused = prev.includes(activeWebHost);
                showToast(
                  isPaused
                    ? `Extensions allowed on ${activeWebHost}`
                    : `Extensions paused on ${activeWebHost}`
                );
                return isPaused
                  ? prev.filter((h) => h !== activeWebHost)
                  : [activeWebHost, ...prev];
              });
            }}
            onOpenExtension={handleOpenExtension}
            onOpenInSidePanel={(pane) => setSplitPane(pane)}
            onTogglePin={(id) => {
              setExtensions((prev) =>
                prev.map((e) => (e.id === id ? { ...e, pinned: !e.pinned } : e))
              );
            }}
            onToggleExtension={(id) => {
              setExtensions((prev) =>
                prev.map((e) => (e.id === id ? { ...e, enabled: !e.enabled } : e))
              );
            }}
            onOpenManageExtensions={() => executeNavigation(activeTab.id, 'omara://extensions')}
            onOpenSettings={() => executeNavigation(activeTab.id, 'omara://settings')}
            onClose={() => setOpenPopover(null)}
          />
        )}
        {openPopover === 'menu' && (
          <div className="hidden md:block">
            <BrowserMenuPopover
              darkMode={darkMode}
              ephemeral={ephemeral}
              bookmarksVisible={bookmarksBarVisible}
              textScale={textScale}
              splitOpen={Boolean(splitPane)}
              notesOpen={showNotesDrawer}
              aiPanelOpen={showAiPanel}
              vpnConnected={vpn.connected}
              vpnCity={`${activeNode.city}, ${activeNode.code}`}
              anchorBottom={isBottomToolbar}
              onNewTab={() => openInNewTab('omara://newtab')}
              onTogglePrivate={() => {
                setEphemeral((v) => {
                  showToast(
                    !v
                      ? 'Private Mode on — nothing is saved on this device'
                      : 'Private Mode off — files & preferences saved locally'
                  );
                  return !v;
                });
              }}
              onOpenHistory={() => executeNavigation(activeTab.id, 'omara://history')}
              onOpenDownloads={() => executeNavigation(activeTab.id, 'omara://downloads')}
              onToggleBookmarksBar={() =>
                setLayout((l) => ({
                  ...l,
                  favoritesPosition: l.favoritesPosition === 'hidden' ? 'top' : 'hidden',
                }))
              }
              onOpenPasswords={() => executeNavigation(activeTab.id, 'omara://passwords')}
              onOpenExtensions={() => executeNavigation(activeTab.id, 'omara://extensions')}
              onOpenShields={() => executeNavigation(activeTab.id, 'omara://shields')}
              onOpenVpn={() => setOpenPopover('vpn')}
              onChangeTextScale={setTextScale}
              onToggleAiPanel={() => {
                setShowCustomizePanel(false);
                setShowAiPanel((v) => !v);
              }}
              onToggleSplit={() => setSplitPane((p) => (p ? null : 'docs'))}
              onToggleNotes={() => setShowNotesDrawer((v) => !v)}
              onOpenCustomize={() => {
                setShowAiPanel(false);
                setShowCustomizePanel(true);
              }}
              onToggleDarkMode={() => setDarkMode((d) => !d)}
              onOpenSettings={() => executeNavigation(activeTab.id, 'omara://settings')}
              onClearAll={handleClearSession}
              onClose={() => setOpenPopover(null)}
            />
          </div>
        )}
      </div>
    </div>
  );

  const horizontalFavoritesBar = bookmarksBarVisible ? (
    <div
      style={{
        backgroundColor: 'var(--omara-toolbar)',
        color: 'var(--omara-toolbar-muted)',
        borderColor: 'var(--omara-border)',
      }}
      className={`hidden md:flex items-center gap-1 px-3 py-1 ${
        isBottomToolbar
          ? hasOuterLayer
            ? ''
            : 'border-t'
          : hasOuterLayer
            ? ''
            : 'border-b'
      } overflow-x-auto text-xs shrink-0 transition-colors`}
    >
      {bookmarks.map((bm) => (
        <button
          key={bm.id}
          type="button"
          onClick={() => executeNavigation(activeTab.id, bm.url)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg omara-chrome-btn transition-colors cursor-pointer whitespace-nowrap shrink-0"
          style={{ color: 'var(--omara-toolbar-text)' }}
        >
          <Globe className="w-3 h-3 opacity-55 shrink-0" />
          <span>{bm.title}</span>
        </button>
      ))}
    </div>
  ) : null;

  const tabPanelAnimationClass =
    tabTransition === 'new'
      ? 'omara-panel-new-tab'
      : tabTransition === 'forward'
        ? isVerticalTabs
          ? 'omara-panel-slide-down'
          : 'omara-panel-slide-right'
        : tabTransition === 'backward'
          ? isVerticalTabs
            ? 'omara-panel-slide-up'
            : 'omara-panel-slide-left'
          : '';

  const lazyFallback = (
    <div className="h-full w-full flex items-center justify-center text-xs text-stone-500 dark:text-stone-400">
      Loading workspace…
    </div>
  );

  const activeViewportContent = (
    <div
      className={`relative flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden ${
        activeBurn ? 'omara-burning-scorch' : ''
      }`}
    >
      {/* Razor-thin silky page loading progress bar along top edge */}
      {activeTab.loading && (
        <div
          aria-hidden="true"
          className="omara-loading-bar pointer-events-none absolute top-0 left-0 right-0 h-[2.5px] z-30"
        />
      )}

      {isDesktopApp &&
        tabs
          .filter((tab) => tab.kind === 'web' && !tab.sleeping)
          .map((tab) => (
            <NativeWebView
              key={`native-${tab.id}`}
              tabId={tab.id}
              url={tab.url}
              active={tab.id === activeTab.id && activeTab.kind === 'web'}
              ephemeral={ephemeral}
              textScale={textScale}
              zoomFactor={tab.zoomFactor ?? 1}
              isMuted={tab.isMuted}
              preloadUrl={webviewPreloadUrl}
              onStateChange={handleNativeWebViewStateChange}
              onRegisterController={registerNativeController}
              onSwipeGesture={handleWebViewSwipeGesture}
              onFindResult={tab.id === activeTab.id ? setFindMatch : undefined}
              onHoverLink={tab.id === activeTab.id ? setHoverLinkUrl : undefined}
            />
          ))}

      {/* Floating Ctrl+F Find-in-Page Bar */}
      {findOpen && (
        <FindInPageBar
          query={findQuery}
          activeMatch={findMatch.activeMatchOrdinal}
          totalMatches={findMatch.matches}
          onChangeQuery={handleFindQueryChange}
          onFindNext={handleFindNext}
          onClose={handleCloseFind}
        />
      )}

      {/* Bottom-left Hover Link URL Preview Pill (phishing protection & native browser feel) */}
      {hoverLinkUrl && (
        <div
          aria-hidden="true"
          style={{
            backgroundColor: 'var(--omara-ntp-surface)',
            borderColor: 'var(--omara-border)',
            color: 'var(--omara-toolbar-muted)',
          }}
          className="pointer-events-none absolute left-2 bottom-2 z-30 max-w-[65%] truncate px-2.5 py-1 rounded-lg border shadow-md text-[11px] font-mono backdrop-blur-md"
        >
          {hoverLinkUrl}
        </div>
      )}

      {!(isDesktopApp && activeTab.kind === 'web') && (
      <div key={activeTab.id} className={`h-full w-full ${tabPanelAnimationClass}`}>
      <Suspense fallback={lazyFallback}>
      {activeTab.kind === 'newtab' && (
        <NewTabView
          stats={stats}
          vpn={vpn}
          activeNode={activeNode}
          bookmarks={bookmarks}
          recentHistory={historyEntries.filter((h) => h.kind === 'web' || h.kind === 'search')}
          ephemeral={ephemeral}
          layout={layout}
          onNavigate={(input) => executeNavigation(activeTab.id, input)}
          onAskAi={handleAskAiFromSearch}
          onOpenFiles={handleOpenLocalFiles}
          onUpdateBookmarks={setBookmarks}
          onOpenCustomize={() => setShowCustomizePanel(true)}
        />
      )}

      {!isDesktopApp && activeTab.kind === 'web' && (
        <WebPageView
          loading={activeTab.loading}
          error={activeTab.error}
          data={activeTab.webData}
          textScale={textScale}
          targetLanguage={translationConfig.targetLanguage}
          translatedData={activeTab.translatedData}
          showingTranslation={activeTab.showingTranslation}
          translating={activeTab.translating}
          translationError={activeTab.translationError}
          matchingCredentials={matchingPasswordsForActiveTab}
          autofilledCredential={autofilledByTab[activeTab.id] || null}
          onAutofillCredential={handleAutofillOnActiveTab}
          onClearAutofill={() =>
            setAutofilledByTab((prev) => ({ ...prev, [activeTab.id]: null }))
          }
          onOpenTranslateMenu={() => setOpenPopover('translate')}
          onToggleOriginal={(showTranslated) => {
            if (!showTranslated) {
              cancelTabTranslation(activeTab.id);
            }
            updateTab(activeTab.id, (t) => ({
              ...t,
              translating: showTranslated ? t.translating : false,
              showingTranslation: showTranslated,
            }));
          }}
          onNavigate={(url) => executeNavigation(activeTab.id, url)}
          onReload={handleReload}
          onClipToWord={handleClipWebPageToWord}
        />
      )}

      {activeTab.kind === 'search' && (
        <SearchResultsView
          loading={activeTab.loading}
          error={activeTab.error}
          data={activeTab.searchData}
          onNavigate={(input) => executeNavigation(activeTab.id, input)}
          onAskAi={handleAskAiFromSearch}
          onOpenSearchSettings={() => executeNavigation(activeTab.id, 'omara://settings')}
        />
      )}

      {activeTab.kind === 'sheets' && (
        <SheetCraftView
          file={activeSpreadsheet}
          allSpreadsheets={spreadsheets}
          onSelectFile={(id) =>
            updateTab(activeTab.id, (t) => ({ ...t, activeDocId: id, url: `omara://sheets/${id}` }))
          }
          onUpdateFile={(updated) =>
            setFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)))
          }
          onCreateNewSpreadsheet={createNewSpreadsheet}
          onUploadFiles={handleOpenLocalFiles}
        />
      )}

      {activeTab.kind === 'docs' && (
        <DocStudioView
          file={activeWordDoc}
          allDocs={wordDocs}
          onSelectFile={(id) =>
            updateTab(activeTab.id, (t) => ({ ...t, activeDocId: id, url: `omara://docs/${id}` }))
          }
          onUpdateFile={(updated) =>
            setFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)))
          }
          onCreateNewDoc={() => createNewWordDoc()}
          onUploadFiles={handleOpenLocalFiles}
        />
      )}

      {(activeTab.kind === 'vault' || activeTab.kind === 'pdf') && (
        <VaultDeskView
          files={files}
          activePdf={activePdf}
          mode={activeTab.kind === 'pdf' ? 'pdf' : 'vault'}
          onOpenFile={(f) => {
            const target =
              f.kind === 'spreadsheet'
                ? `omara://sheets/${f.id}`
                : f.kind === 'pdf'
                  ? `omara://pdf/${f.id}`
                  : `omara://docs/${f.id}`;
            executeNavigation(activeTab.id, target);
          }}
          onDeleteFile={(id) => setFiles((prev) => prev.filter((f) => f.id !== id))}
          onCreateSpreadsheet={createNewSpreadsheet}
          onCreateWordDoc={() => createNewWordDoc()}
          onUploadFiles={handleOpenLocalFiles}
          onBackToVault={() => executeNavigation(activeTab.id, 'omara://vault')}
        />
      )}

      {activeTab.kind === 'shields' && (
        <ShieldsPageView shields={shields} stats={stats} onUpdateShields={setShields} />
      )}

      {activeTab.kind === 'extensions' && (
        <ExtensionsPageView
          extensions={extensions}
          pausedHosts={pausedExtensionHosts}
          onResumeHost={(host) => {
            setPausedExtensionHosts((prev) => prev.filter((h) => h !== host));
            showToast(`Extensions allowed again on ${host}`);
          }}
          onToggleExtension={(id) =>
            setExtensions((prev) =>
              prev.map((e) => (e.id === id ? { ...e, enabled: !e.enabled } : e))
            )
          }
          onTogglePin={(id) =>
            setExtensions((prev) =>
              prev.map((e) => (e.id === id ? { ...e, pinned: !e.pinned } : e))
            )
          }
          onOpenExtension={handleOpenExtension}
        />
      )}

      {activeTab.kind === 'settings' && (
        <SettingsView
          layout={layout}
          darkMode={darkMode}
          textScale={textScale}
          ephemeral={ephemeral}
          shields={shields}
          vpn={vpn}
          searchEngineConfig={searchEngineConfig}
          translationConfig={translationConfig}
          extensions={extensions}
          bookmarks={bookmarks}
          splitOpen={Boolean(splitPane)}
          notesOpen={showNotesDrawer}
          onUpdateLayout={setLayout}
          onToggleDarkMode={setDarkMode}
          onChangeTextScale={setTextScale}
          onToggleEphemeral={setEphemeral}
          onUpdateShields={setShields}
          onUpdateVpn={setVpn}
          onUpdateSearchEngine={setSearchEngineConfig}
          onUpdateTranslation={setTranslationConfig}
          onToggleExtension={(id) =>
            setExtensions((prev) =>
              prev.map((e) => (e.id === id ? { ...e, enabled: !e.enabled } : e))
            )
          }
          onTogglePinExtension={(id) =>
            setExtensions((prev) =>
              prev.map((e) => (e.id === id ? { ...e, pinned: !e.pinned } : e))
            )
          }
          onUpdateBookmarks={setBookmarks}
          onToggleSplitPreview={() => setSplitPane((p) => (p ? null : 'docs'))}
          onToggleNotesPreview={() => setShowNotesDrawer((v) => !v)}
          onResetLayout={() => {
            setLayout(DEFAULT_LAYOUT_CONFIG);
            showToast('Layout restored to classic defaults.');
          }}
          onClearAllData={handleClearSession}
        />
      )}

      {activeTab.kind === 'passwords' && (
        <PasswordVaultView
          hasVault={Boolean(encryptedVaultBlob)}
          unlocked={vaultUnlocked}
          entries={vaultEntries}
          encryptedBlob={encryptedVaultBlob}
          autoLockMinutes={autoLockMinutes}
          onChangeAutoLockMinutes={setAutoLockMinutes}
          onCreateVault={handleCreateVault}
          onUnlockVault={handleUnlockVault}
          onChangeMasterPassphrase={handleChangeMasterPassphrase}
          onLockVault={handleLockVault}
          onResetVault={handleResetVault}
          onSaveEntry={handleSavePasswordEntry}
          onDeleteEntry={handleDeletePasswordEntry}
          onImportEncryptedBlob={handleImportEncryptedVault}
          onOpenAndAutofill={handleOpenAndAutofillEntry}
          onNotify={showToast}
        />
      )}

      {activeTab.kind === 'history' && (
        <HistoryView
          entries={historyEntries}
          closedTabs={closedTabs}
          bookmarks={bookmarks}
          ephemeral={ephemeral}
          historyPaused={historyPaused}
          onToggleHistoryPaused={() => {
            setHistoryPaused((p) => {
              showToast(!p ? 'Browsing history paused.' : 'Browsing history resumed.');
              return !p;
            });
          }}
          onOpenUrl={(url) => executeNavigation(activeTab.id, url)}
          onOpenInNewTab={openInNewTab}
          onReopenClosedTab={handleReopenClosedTab}
          onToggleBookmark={handleToggleBookmarkByUrl}
          onDeleteEntry={handleDeleteHistoryEntry}
          onDeleteDay={handleDeleteHistoryDay}
          onClearRange={handleClearHistoryRange}
        />
      )}

      {activeTab.kind === 'downloads' && (
        <DownloadsView
          downloads={downloads}
          onStartDownload={handleStartDownload}
          onPauseDownload={handlePauseDownload}
          onResumeDownload={handleResumeDownload}
          onCancelDownload={handleCancelDownload}
          onRetryDownload={handleRetryDownload}
          onDeleteDownload={handleDeleteDownload}
          onClearFinished={handleClearFinishedDownloads}
          onInspectLocalFiles={handleInspectLocalFiles}
          onOpenInOmara={async (record) => {
            const bytes = await loadDownloadBytes(record.id);
            if (!bytes) {
              showToast('Offline file data is no longer stored locally.');
              return;
            }
            const copy = new Uint8Array(bytes.byteLength);
            copy.set(bytes);
            const fileObj = new File([copy.buffer], record.filename, {
              type: record.mimeType || 'application/octet-stream',
            });
            const dt = new DataTransfer();
            dt.items.add(fileObj);
            await handleOpenLocalFiles(dt.files);
          }}
          onNotify={showToast}
        />
      )}
      </Suspense>
      </div>
      )}
    </div>
  );

  const splitWorkspaceSection = splitPane ? (
    <section
      className={`${
        layout.splitDirection === 'vertical'
          ? 'h-1/2 min-h-[220px] w-full border-t'
          : 'h-1/2 w-full border-t lg:w-1/2 lg:min-w-[360px] lg:h-full lg:border-t-0 lg:border-l'
      } border-neutral-200 dark:border-[#363636] flex flex-col bg-white dark:bg-[#222222] shrink-0`}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#f7f7f7] dark:bg-[#262626] border-b border-neutral-200 dark:border-neutral-800 shrink-0">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'docs', label: 'Word Studio' },
              { id: 'sheets', label: 'Excel Studio' },
              { id: 'vault', label: 'My Files' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSplitPane(item.id)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                splitPane === item.id
                  ? 'bg-white dark:bg-[#1e1e1e] text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-800'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setLayout((l) => ({
                ...l,
                splitDirection: l.splitDirection === 'horizontal' ? 'vertical' : 'horizontal',
              }))
            }
            title="Switch between side-by-side and top-and-bottom split"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 rounded cursor-pointer"
          >
            {layout.splitDirection === 'horizontal' ? (
              <Rows2 className="w-3.5 h-3.5" />
            ) : (
              <Columns2 className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {layout.splitDirection === 'horizontal' ? 'Stack' : 'Side'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSplitPane(null)}
            aria-label="Close split screen"
            className="p-1 text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-100 rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        <Suspense fallback={lazyFallback}>
        {splitPane === 'docs' && (
          <DocStudioView
            file={splitWordDoc}
            allDocs={wordDocs}
            onSelectFile={(id) => setSplitFileId(id)}
            onUpdateFile={(updated) =>
              setFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)))
            }
            onCreateNewDoc={() => {
              const id = `file-docx-${Date.now()}`;
              const fresh: LocalFileRecord = {
                id,
                name: `Document_${wordDocs.length + 1}.docx`,
                kind: 'document',
                extension: 'docx',
                updatedAt: Date.now(),
                sizeLabel: '4 KB',
                docBlocks: [
                  { id: `h1-${Date.now()}`, type: 'h1', text: 'Untitled Document' },
                  { id: `p-${Date.now()}`, type: 'p', text: '' },
                ],
              };
              setFiles((prev) => [fresh, ...prev]);
              setSplitFileId(id);
            }}
            onUploadFiles={handleOpenLocalFiles}
          />
        )}

        {splitPane === 'sheets' && (
          <SheetCraftView
            file={splitSpreadsheet}
            allSpreadsheets={spreadsheets}
            onSelectFile={(id) => setSplitFileId(id)}
            onUpdateFile={(updated) =>
              setFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)))
            }
            onCreateNewSpreadsheet={() => {
              const id = `file-xlsx-${Date.now()}`;
              const fresh: LocalFileRecord = {
                id,
                name: `Spreadsheet_${spreadsheets.length + 1}.xlsx`,
                kind: 'spreadsheet',
                extension: 'xlsx',
                updatedAt: Date.now(),
                sizeLabel: '4 KB',
                sheets: [
                  {
                    name: 'Sheet 1',
                    rows: [
                      ['Item', 'Quantity', 'Price ($)', 'Total ($)'],
                      ['Item 1', '1', '25', '=B2*C2'],
                      ['Total', '=SUM(B2:B2)', '', '=SUM(D2:D2)'],
                    ],
                  },
                ],
              };
              setFiles((prev) => [fresh, ...prev]);
              setSplitFileId(id);
            }}
            onUploadFiles={handleOpenLocalFiles}
          />
        )}

        {splitPane === 'vault' && (
          <VaultDeskView
            files={files}
            activePdf={activePdf}
            mode="vault"
            onOpenFile={(f) => {
              if (f.kind === 'spreadsheet') {
                setSplitFileId(f.id);
                setSplitPane('sheets');
              } else if (f.kind === 'document') {
                setSplitFileId(f.id);
                setSplitPane('docs');
              } else {
                executeNavigation(activeTab.id, `omara://pdf/${f.id}`);
              }
            }}
            onDeleteFile={(id) => setFiles((prev) => prev.filter((f) => f.id !== id))}
            onCreateSpreadsheet={() => setSplitPane('sheets')}
            onCreateWordDoc={() => setSplitPane('docs')}
            onUploadFiles={handleOpenLocalFiles}
            onBackToVault={() => setSplitPane('vault')}
          />
        )}
        </Suspense>
      </div>
    </section>
  ) : null;

  const viewportFramePadClass = !hasOuterLayer
    ? ''
    : layout.toolbarPosition === 'bottom'
      ? 'md:px-2 md:pt-2'
      : 'md:px-2 md:pb-2 md:pt-1';

  return (
    <div
      style={{ backgroundColor: 'var(--omara-toolbar)' }}
      className="h-[100dvh] w-full flex flex-col overflow-hidden text-neutral-900 dark:text-neutral-100 transition-colors"
    >
      {/* Top Horizontal Chrome (Full-width bars above the framed page box) */}
      {layout.tabsPosition === 'top' && horizontalTabStrip}
      {layout.toolbarPosition === 'top' && addressToolbar}
      {layout.toolbarPosition === 'top' && horizontalFavoritesBar}

      {/* Bottom Viewport Section: Optional Sidebars + Microsoft Edge-Style Outer Frame around Page & Side Panels */}
      <main
        className="flex-1 min-h-0 flex overflow-hidden"
        onClick={() => {
          if (openPopover) setOpenPopover(null);
        }}
      >
        {layout.tabsPosition === 'left' && verticalTabSidebar}

        {/* Outer Layer framing the bottom webpage box and docked side panels (Microsoft Edge style) */}
        <div
          style={hasOuterLayer ? { backgroundColor: 'var(--omara-toolbar)' } : undefined}
          className={`flex-1 min-w-0 min-h-0 flex overflow-hidden transition-colors ${viewportFramePadClass} ${
            hasOuterLayer ? 'md:gap-2' : ''
          }`}
        >
          {showNotesDrawer && layout.notesSide === 'left' && (
            <StickyNotesDrawer
              notes={stickyNotes}
              currentTabTitle={activeTab.title}
              currentTabUrl={activeTab.url}
              side="left"
              framed={hasOuterLayer}
              onUpdateNotes={setStickyNotes}
              onExportNoteToWord={handleExportNoteToWord}
              onClose={() => setShowNotesDrawer(false)}
            />
          )}

          <div
            className={`flex-1 min-w-0 min-h-0 flex overflow-hidden bg-[#f7f7f7] dark:bg-[#222222] ${
              layout.splitDirection === 'vertical' ? 'flex-col' : 'flex-col lg:flex-row'
            } ${
              hasOuterLayer
                ? 'md:rounded-[10px] md:border md:border-black/12 dark:md:border-white/12 md:shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                : ''
            }`}
          >
            {activeViewportContent}
            {splitWorkspaceSection}
          </div>

          {showNotesDrawer && layout.notesSide === 'right' && (
            <StickyNotesDrawer
              notes={stickyNotes}
              currentTabTitle={activeTab.title}
              currentTabUrl={activeTab.url}
              side="right"
              framed={hasOuterLayer}
              onUpdateNotes={setStickyNotes}
              onExportNoteToWord={handleExportNoteToWord}
              onClose={() => setShowNotesDrawer(false)}
            />
          )}

          {showCustomizePanel && (
            <CustomizeChromePanel
              layout={layout}
              darkMode={darkMode}
              ephemeral={ephemeral}
              textScale={textScale}
              framed={hasOuterLayer}
              onUpdateLayout={setLayout}
              onSelectFocusMode={handleSelectFocusMode}
              onToggleDarkMode={setDarkMode}
              onChangeTextScale={setTextScale}
              onResetDefaults={() => {
                setLayout(DEFAULT_LAYOUT_CONFIG);
                setBookmarks(BROWSER_FOCUS_PROFILES[0].bookmarks);
                showToast('Restored Omara default theme.');
              }}
              onOpenFullSettings={() => executeNavigation(activeTab.id, 'omara://settings')}
              onClose={() => setShowCustomizePanel(false)}
            />
          )}

          {showAiPanel && (
            <AiSidePanel
              selectedProviderId={selectedAiProvider}
              customProviders={customAiProviders}
              pendingPrompt={pendingAiPrompt}
              framed={hasOuterLayer}
              onSelectProvider={setSelectedAiProvider}
              onAddCustomProvider={(provider) =>
                setCustomAiProviders((prev) => [...prev, provider])
              }
              onRemoveCustomProvider={(id) =>
                setCustomAiProviders((prev) => prev.filter((p) => p.id !== id))
              }
              onOpenUrlInTab={(url) => openInNewTab(url)}
              onNotify={showToast}
              onClose={() => setShowAiPanel(false)}
            />
          )}
        </div>

        {layout.tabsPosition === 'right' && verticalTabSidebar}
      </main>

      {/* Bottom Horizontal Chrome (when positioned at bottom on desktop/tablet) */}
      {layout.toolbarPosition === 'bottom' && horizontalFavoritesBar}
      {layout.toolbarPosition === 'bottom' && addressToolbar}
      {layout.tabsPosition === 'bottom' && horizontalTabStrip}

      {/* Hidden HTML Bookmark Importer Input (Chrome / Edge / Brave / Firefox / Safari) */}
      <input
        ref={bookmarkImportInputRef}
        type="file"
        accept=".html,.htm"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleImportBookmarksFile(file);
          e.target.value = '';
        }}
      />

      {/* Spotlight-style Ctrl+K Command Palette */}
      <CommandPalette
        open={showCommandPalette}
        tabs={tabs}
        activeTab={activeTab}
        bookmarks={bookmarks}
        history={historyEntries}
        files={files}
        darkMode={darkMode}
        familySafe={shields.familySafe}
        onClose={() => setShowCommandPalette(false)}
        onSwitchTab={switchToTab}
        onNavigate={(input) => executeNavigation(activeTab.id, input)}
        onTogglePinActiveTab={() => handleTogglePinTab(activeTab.id)}
        onToggleMuteActiveTab={() => handleToggleMuteTab(activeTab.id)}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onToggleAiPanel={() => setShowAiPanel((v) => !v)}
        onToggleFamilySafe={() =>
          setShields((s) => ({ ...s, familySafe: !s.familySafe }))
        }
        onBurnSession={handleClearSession}
        onNewSpreadsheet={createNewSpreadsheet}
        onNewWordDoc={() => createNewWordDoc()}
        onImportBookmarks={() => bookmarkImportInputRef.current?.click()}
        onCheckForUpdates={() => void handleCheckForUpdates(true)}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="omara-toast-enter fixed bottom-16 md:bottom-5 right-4 left-4 md:left-auto z-50 px-4 py-2.5 rounded-xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-950 text-xs font-medium shadow-lg text-center md:text-left">
          {toast}
        </div>
      )}

      {/* Mobile Native Bottom Navigation Bar (Phones < 768px) */}
      <nav
        aria-label="Mobile browser navigation"
        style={{
          backgroundColor: 'var(--omara-toolbar)',
          color: 'var(--omara-toolbar-text)',
          borderColor: 'var(--omara-border)',
        }}
        className="relative flex md:hidden items-center justify-around border-t px-2 pt-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] shrink-0 select-none z-30"
      >
        <button
          type="button"
          onClick={handleBack}
          disabled={activeTab.historyIndex <= 0 && !activeTab.nativeCanGoBack}
          aria-label="Back"
          className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl omara-chrome-btn disabled:opacity-30 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={handleForward}
          disabled={activeTab.historyIndex >= activeTab.history.length - 1 && !activeTab.nativeCanGoForward}
          aria-label="Forward"
          className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl omara-chrome-btn disabled:opacity-30 transition-colors cursor-pointer"
        >
          <ArrowRight className="w-5 h-5" />
        </button>

        {/* Mobile Fire Button */}
        <button
          type="button"
          onClick={() => setOpenPopover((p) => (p === 'fire' ? null : 'fire'))}
          aria-label="Burn tabs and data"
          className={`flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl transition-colors cursor-pointer ${
            openPopover === 'fire'
              ? 'bg-[#de5833]/15 text-[#de5833]'
              : 'text-[#de5833] active:bg-[#de5833]/15'
          }`}
        >
          <Flame className="w-5 h-5" />
        </button>

        {/* Mobile Tab Switcher Badge */}
        <button
          type="button"
          onClick={() => {
            setOpenPopover(null);
            setShowMobileTabs(true);
          }}
          aria-label={`Open tabs (${tabs.length})`}
          className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl omara-chrome-btn transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md border-[1.75px] border-current text-[11px] font-semibold font-mono tabular-nums leading-none">
            {tabs.length}
          </span>
        </button>

        {/* Mobile Browser Menu (⋮) */}
        <button
          type="button"
          onClick={() => setOpenPopover((p) => (p === 'menu' ? null : 'menu'))}
          aria-label="Browser menu"
          aria-expanded={openPopover === 'menu'}
          className="flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl omara-chrome-btn transition-colors cursor-pointer"
        >
          <MoreVertical className="w-5 h-5" />
        </button>

        {/* Mobile Bottom-Anchored Fire Confirmation Popover */}
        {openPopover === 'fire' && (
          <div
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Burn browsing data"
            className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 w-72 max-w-[calc(100vw-24px)] bg-white dark:bg-[#2b2b2b] border border-neutral-200 dark:border-[#3d3d3d] rounded-2xl shadow-2xl p-4"
          >
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#de5833]/12 text-[#de5833] flex items-center justify-center shrink-0">
                <Flame className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  Burn tabs and data?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                  Closes all {tabs.length} open {tabs.length === 1 ? 'tab' : 'tabs'} and clears local history, downloads, and temporary caches.
                </p>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpenPopover(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearSession}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#de5833] hover:bg-[#c84c29] text-white transition-colors cursor-pointer"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Burn</span>
              </button>
            </div>
          </div>
        )}

        {/* Mobile Bottom-Anchored Menu Popover */}
        {openPopover === 'menu' && (
          <div className="absolute right-2 bottom-full mb-1 z-50">
            <BrowserMenuPopover
              darkMode={darkMode}
              ephemeral={ephemeral}
              bookmarksVisible={bookmarksBarVisible}
              textScale={textScale}
              splitOpen={Boolean(splitPane)}
              notesOpen={showNotesDrawer}
              aiPanelOpen={showAiPanel}
              vpnConnected={vpn.connected}
              vpnCity={`${activeNode.city}, ${activeNode.code}`}
              anchorBottom
              onNewTab={() => openInNewTab('omara://newtab')}
              onTogglePrivate={() => {
                setEphemeral((v) => {
                  showToast(
                    !v
                      ? 'Private Mode on — nothing is saved on this device'
                      : 'Private Mode off — files & preferences saved locally'
                  );
                  return !v;
                });
              }}
              onOpenHistory={() => executeNavigation(activeTab.id, 'omara://history')}
              onOpenDownloads={() => executeNavigation(activeTab.id, 'omara://downloads')}
              onToggleBookmarksBar={() =>
                setLayout((l) => ({
                  ...l,
                  favoritesPosition: l.favoritesPosition === 'hidden' ? 'top' : 'hidden',
                }))
              }
              onOpenPasswords={() => executeNavigation(activeTab.id, 'omara://passwords')}
              onOpenExtensions={() => executeNavigation(activeTab.id, 'omara://extensions')}
              onOpenShields={() => executeNavigation(activeTab.id, 'omara://shields')}
              onOpenVpn={() => setOpenPopover('vpn')}
              onChangeTextScale={setTextScale}
              onToggleAiPanel={() => {
                setShowCustomizePanel(false);
                setShowAiPanel((v) => !v);
              }}
              onToggleSplit={() => setSplitPane((p) => (p ? null : 'docs'))}
              onToggleNotes={() => setShowNotesDrawer((v) => !v)}
              onOpenCustomize={() => {
                setShowAiPanel(false);
                setShowCustomizePanel(true);
              }}
              onToggleDarkMode={() => setDarkMode((d) => !d)}
              onOpenSettings={() => executeNavigation(activeTab.id, 'omara://settings')}
              onClearAll={handleClearSession}
              onClose={() => setOpenPopover(null)}
            />
          </div>
        )}
      </nav>

      {/* Mobile & Tablet Touch Tab Switcher Overlay */}
      {showMobileTabs && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Open tabs"
          className="fixed inset-0 z-50 flex flex-col bg-[#f2f2f2] dark:bg-[#1a1a1a] text-neutral-900 dark:text-neutral-100 select-none"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-200 dark:border-[#2e2e2e] bg-white dark:bg-[#242424]">
            <div className="flex items-center gap-2.5">
              <span className="text-sm font-semibold">
                {tabs.length} {tabs.length === 1 ? 'Tab' : 'Tabs'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setEphemeral((v) => {
                    showToast(
                      !v
                        ? 'Private Mode on — nothing is saved on this device'
                        : 'Private Mode off — files & preferences saved locally'
                    );
                    return !v;
                  });
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  ephemeral
                    ? 'bg-[#de5833]/15 text-[#de5833]'
                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>{ephemeral ? 'Private On' : 'Private'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearSession}
                aria-label="Burn all tabs"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#de5833] bg-[#de5833]/10 active:bg-[#de5833]/20 transition-colors cursor-pointer"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Burn All</span>
              </button>
              <button
                type="button"
                onClick={() => setShowMobileTabs(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-neutral-900 dark:text-neutral-100 bg-neutral-200/80 dark:bg-neutral-800 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>

          {/* Search Tabs Input (Mobile) */}
          <div className="px-4 py-2.5 bg-white dark:bg-[#242424] border-b border-neutral-200 dark:border-[#2e2e2e]">
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-neutral-100 dark:bg-[#1c1c1c] max-w-3xl mx-auto">
              <input
                type="text"
                value={mobileTabQuery}
                onChange={(e) => setMobileTabQuery(e.target.value)}
                placeholder="Search open & recent tabs..."
                aria-label="Search open and recent tabs"
                className="flex-1 min-w-0 bg-transparent text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none"
              />
              {mobileTabQuery && (
                <button
                  type="button"
                  onClick={() => setMobileTabQuery('')}
                  aria-label="Clear search"
                  className="p-0.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Tab Cards Grid + Recently Closed Tabs */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-3xl mx-auto">
              {tabs
                .filter((tab) => {
                  const q = mobileTabQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    tab.title.toLowerCase().includes(q) ||
                    tab.url.toLowerCase().includes(q)
                  );
                })
                .map((tab) => {
                  const isActive = tab.id === activeTab.id;
                  const displayHost =
                    tab.url === 'omara://newtab'
                      ? 'New Tab'
                      : tab.url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
                  return (
                    <div
                      key={tab.id}
                      onClick={() => {
                        switchToTab(tab.id);
                        setShowMobileTabs(false);
                        setMobileTabQuery('');
                      }}
                      style={isActive ? { borderColor: 'var(--omara-accent)' } : undefined}
                      className={`relative flex flex-col justify-between p-3 rounded-xl border-2 bg-white dark:bg-[#262626] min-h-[112px] cursor-pointer transition-all shadow-xs ${
                        isActive
                          ? 'shadow-md'
                          : 'border-neutral-200 dark:border-[#343434] hover:border-neutral-300 dark:hover:border-neutral-600'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {renderTabIcon(tab.kind)}
                          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                            {tab.title}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            closeTab(tab.id);
                          }}
                          aria-label={`Close ${tab.title}`}
                          className="p-1 -mr-1 -mt-1 rounded-lg text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="mt-4 text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                        {displayHost}
                      </div>
                    </div>
                  );
                })}
            </div>

            {closedTabs.length > 0 && (
              <div className="max-w-3xl mx-auto">
                <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-2">
                  Recently closed
                </div>
                <div className="space-y-1.5">
                  {closedTabs
                    .filter((rec) => {
                      const q = mobileTabQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        rec.title.toLowerCase().includes(q) ||
                        rec.url.toLowerCase().includes(q)
                      );
                    })
                    .slice(0, 5)
                    .map((rec) => (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() => {
                          handleReopenClosedTab(rec);
                          setShowMobileTabs(false);
                          setMobileTabQuery('');
                        }}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-white dark:bg-[#262626] border border-neutral-200 dark:border-[#343434] text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                            {rec.title}
                          </div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                            {rec.url.replace(/^https?:\/\//i, '').replace(/\/$/, '')}
                          </div>
                        </div>
                        <span className="text-[11px] font-medium shrink-0" style={{ color: 'var(--omara-accent-text)' }}>
                          Reopen
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Bar with + New Tab */}
          <div className="flex items-center justify-center px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-neutral-200 dark:border-[#2e2e2e] bg-white dark:bg-[#242424]">
            <button
              type="button"
              onClick={() => {
                openInNewTab('omara://newtab');
                setShowMobileTabs(false);
              }}
              style={{
                backgroundColor: 'var(--omara-accent)',
                color: 'var(--omara-accent-fg)',
              }}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold shadow-sm hover:opacity-95 transition-opacity cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Tab</span>
            </button>
          </div>
        </div>
      )}

      <SwipeGestureOverlay
        swipeState={swipeGesture}
        canGoBack={Boolean(
          activeTab &&
            (activeTab.historyIndex > 0 ||
              (isDesktopApp && activeTab.kind === 'web' && activeTab.nativeCanGoBack))
        )}
        canGoForward={Boolean(
          activeTab &&
            (activeTab.historyIndex < activeTab.history.length - 1 ||
              (isDesktopApp && activeTab.kind === 'web' && activeTab.nativeCanGoForward))
        )}
        onUpdateSwipe={setSwipeGesture}
        onNavigate={handleGestureNavigate}
      />

      {tabContextMenu && (() => {
        const ctxTab = tabs.find((t) => t.id === tabContextMenu.tabId);
        if (!ctxTab) return null;
        const ctxIdx = tabs.findIndex((t) => t.id === ctxTab.id);
        return (
          <TabContextMenu
            x={tabContextMenu.x}
            y={tabContextMenu.y}
            tab={ctxTab}
            isActive={ctxTab.id === activeTab.id}
            canCloseOthers={tabs.some((t) => t.id !== ctxTab.id && !t.pinned)}
            canCloseToRight={tabs.some((t, i) => i > ctxIdx && !t.pinned)}
            onReload={() => handleReloadSpecificTab(ctxTab.id)}
            onDuplicate={() => handleDuplicateTab(ctxTab.id)}
            onTogglePin={() => handleTogglePinTab(ctxTab.id)}
            onToggleMute={() => handleToggleMuteTab(ctxTab.id)}
            onSleepTab={() => handleSleepSingleTab(ctxTab.id)}
            onCloseOthers={() => handleCloseOtherTabs(ctxTab.id)}
            onCloseToRight={() => handleCloseTabsToRight(ctxTab.id)}
            onCloseTab={() => closeTab(ctxTab.id)}
            onCloseMenu={() => setTabContextMenu(null)}
          />
        );
      })()}

      {activeBurn && (
        <BurnOverlay
          tabCount={activeBurn.tabCount}
          onPeakWipe={performClearSessionData}
          onComplete={() => {
            setActiveBurn(null);
            showToast('Burned! All tabs, cookies, history, and caches cleared.');
          }}
        />
      )}
    </div>
  );
}
