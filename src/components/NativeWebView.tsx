import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import type { TextScale } from '../types/browser';
import type { ElectronWebViewElement } from '../types/electron';

export interface NativeWebViewController {
  navigate: (url: string) => void;
  goBack: () => boolean;
  goForward: () => boolean;
  reload: () => void;
  stop: () => void;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  setAudioMuted: (muted: boolean) => void;
  findInPage: (text: string, options?: { forward?: boolean; findNext?: boolean }) => void;
  stopFindInPage: () => void;
  extractPageText: () => Promise<{ title: string; url: string; text: string } | null>;
  translatePage: (
    targetCode: string,
    isRtl?: boolean
  ) => Promise<{ translatedCount: number; detectedLang: string }>;
  restoreOriginalPage: () => Promise<void>;
}

interface NativeWebViewProps {
  tabId: string;
  url: string;
  active: boolean;
  ephemeral: boolean;
  textScale: TextScale;
  zoomFactor?: number;
  isMuted?: boolean;
  preloadUrl?: string;
  onStateChange: (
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
  ) => void;
  onRegisterController: (tabId: string, controller: NativeWebViewController | null) => void;
  onSwipeGesture?: (payload: {
    phase: 'move' | 'commit' | 'cancel';
    direction: 'back' | 'forward';
    progress: number;
  }) => void;
  onFindResult?: (result: { activeMatchOrdinal: number; matches: number }) => void;
  onHoverLink?: (url: string) => void;
}

export default function NativeWebView({
  tabId,
  url,
  active,
  ephemeral,
  textScale,
  zoomFactor = 1,
  isMuted = false,
  preloadUrl,
  onStateChange,
  onRegisterController,
  onSwipeGesture,
  onFindResult,
  onHoverLink,
}: NativeWebViewProps) {
  const webviewRef = useRef<ElectronWebViewElement | null>(null);
  const initialUrlRef = useRef<string>(url);
  const lastCommittedUrlRef = useRef<string>(url);
  const isDomReadyRef = useRef(false);
  const pendingUrlRef = useRef<string | null>(null);
  const [loadError, setLoadError] = useState<{ code: number; desc: string; url: string } | null>(
    null
  );

  // Sync imperative controller to App.tsx
  useEffect(() => {
    const controller: NativeWebViewController = {
      navigate: (nextUrl: string) => {
        setLoadError(null);
        lastCommittedUrlRef.current = nextUrl;
        const el = webviewRef.current;
        if (!el) return;
        if (isDomReadyRef.current) {
          void el.loadURL(nextUrl).catch(() => {});
        } else {
          pendingUrlRef.current = nextUrl;
          el.setAttribute('src', nextUrl);
        }
      },
      goBack: () => {
        const el = webviewRef.current;
        if (el && isDomReadyRef.current && el.canGoBack()) {
          el.goBack();
          return true;
        }
        return false;
      },
      goForward: () => {
        const el = webviewRef.current;
        if (el && isDomReadyRef.current && el.canGoForward()) {
          el.goForward();
          return true;
        }
        return false;
      },
      reload: () => {
        setLoadError(null);
        const el = webviewRef.current;
        if (el && isDomReadyRef.current) {
          el.reload();
        }
      },
      stop: () => {
        const el = webviewRef.current;
        if (el && isDomReadyRef.current) {
          el.stop();
        }
      },
      canGoBack: () => {
        const el = webviewRef.current;
        return Boolean(el && isDomReadyRef.current && el.canGoBack());
      },
      canGoForward: () => {
        const el = webviewRef.current;
        return Boolean(el && isDomReadyRef.current && el.canGoForward());
      },
      setAudioMuted: (muted: boolean) => {
        const el = webviewRef.current;
        if (el && isDomReadyRef.current) {
          try {
            el.setAudioMuted(muted);
          } catch {
            // ignore
          }
        }
      },
      findInPage: (text: string, options?: { forward?: boolean; findNext?: boolean }) => {
        const el = webviewRef.current;
        if (!el || !isDomReadyRef.current) return;
        try {
          if (!text.trim()) {
            el.stopFindInPage('clearSelection');
          } else {
            el.findInPage(text, {
              forward: options?.forward ?? true,
              findNext: options?.findNext ?? false,
            });
          }
        } catch {
          // ignore
        }
      },
      stopFindInPage: () => {
        const el = webviewRef.current;
        if (!el || !isDomReadyRef.current) return;
        try {
          el.stopFindInPage('clearSelection');
        } catch {
          // ignore
        }
      },
      extractPageText: async () => {
        const el = webviewRef.current;
        if (!el || !isDomReadyRef.current) return null;
        try {
          return await el.executeJavaScript<{ title: string; url: string; text: string }>(
            `(() => ({
              title: document.title || '',
              url: location.href || '',
              text: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 11000)
            }))()`
          );
        } catch {
          return null;
        }
      },
      translatePage: async (targetCode: string, isRtl = false) => {
        const el = webviewRef.current;
        if (!el || !isDomReadyRef.current || !window.omaraDesktop?.translateTexts) {
          throw new Error('Page is not ready to translate yet.');
        }

        // 1. Collect visible text nodes from live DOM and cache originals for 1-click restore
        const texts = await el.executeJavaScript<string[]>(`
          (() => {
            if (!window.__omaraTransCache) {
              window.__omaraTransCache = { origDir: document.documentElement.getAttribute('dir'), nodes: [] };
              const skipTags = new Set(['SCRIPT','STYLE','NOSCRIPT','CODE','PRE','TEXTAREA','INPUT','SVG','MATH']);
              const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
              let node;
              while ((node = walker.nextNode()) && window.__omaraTransCache.nodes.length < 220) {
                const parent = node.parentElement;
                if (!parent || skipTags.has(parent.tagName)) continue;
                const val = (node.nodeValue || '').replace(/\\s+/g, ' ').trim();
                if (val.length < 2 || val.length > 900) continue;
                if (/^[\\d\\s.,:/%$€£+\\-–—()\\[\\]]+$/.test(val)) continue;
                window.__omaraTransCache.nodes.push({ node, orig: node.nodeValue || '' });
              }
            }
            return window.__omaraTransCache.nodes.map((entry) => entry.orig.trim());
          })()
        `);

        if (!texts || texts.length === 0) {
          return { translatedCount: 0, detectedLang: 'auto' };
        }

        const { translations, detectedLang } = await window.omaraDesktop.translateTexts(
          texts,
          targetCode
        );

        // 2. Apply translated strings cleanly back onto the live page
        await el.executeJavaScript(`
          (() => {
            const cache = window.__omaraTransCache;
            const list = ${JSON.stringify(translations)};
            if (!cache || !Array.isArray(list)) return;
            cache.nodes.forEach((entry, idx) => {
              if (typeof list[idx] === 'string' && list[idx].trim()) {
                entry.node.nodeValue = list[idx];
              }
            });
            if (${isRtl ? 'true' : 'false'}) {
              document.documentElement.setAttribute('dir', 'rtl');
            } else if (cache.origDir) {
              document.documentElement.setAttribute('dir', cache.origDir);
            } else {
              document.documentElement.removeAttribute('dir');
            }
          })()
        `);

        return { translatedCount: translations.length, detectedLang };
      },
      restoreOriginalPage: async () => {
        const el = webviewRef.current;
        if (!el || !isDomReadyRef.current) return;
        try {
          await el.executeJavaScript(`
            (() => {
              const cache = window.__omaraTransCache;
              if (!cache) return;
              cache.nodes.forEach((entry) => {
                entry.node.nodeValue = entry.orig;
              });
              if (cache.origDir) {
                document.documentElement.setAttribute('dir', cache.origDir);
              } else {
                document.documentElement.removeAttribute('dir');
              }
            })()
          `);
        } catch {
          // ignore
        }
      },
    };

    onRegisterController(tabId, controller);
    return () => onRegisterController(tabId, null);
  }, [tabId, onRegisterController]);

  // Apply textScale + per-tab zoomFactor natively to Chromium
  useEffect(() => {
    const el = webviewRef.current;
    if (!el || !isDomReadyRef.current) return;
    const baseFactor = textScale === 'xlarge' ? 1.24 : textScale === 'large' ? 1.12 : 1.0;
    const combined = Math.min(2.5, Math.max(0.5, baseFactor * zoomFactor));
    try {
      el.setZoomFactor(combined);
    } catch {
      // Ignore if guest is resetting
    }
  }, [textScale, zoomFactor]);

  // Apply mute state natively to Chromium audio
  useEffect(() => {
    const el = webviewRef.current;
    if (!el || !isDomReadyRef.current) return;
    try {
      el.setAudioMuted(Boolean(isMuted));
    } catch {
      // Ignore
    }
  }, [isMuted]);

  // Navigate when parent explicitly updates the tab URL
  useEffect(() => {
    if (!url || !url.startsWith('http')) return;
    if (url === lastCommittedUrlRef.current) return;
    lastCommittedUrlRef.current = url;
    setLoadError(null);
    const el = webviewRef.current;
    if (!el) return;
    if (isDomReadyRef.current) {
      void el.loadURL(url).catch(() => {});
    } else {
      pendingUrlRef.current = url;
      el.setAttribute('src', url);
    }
  }, [url]);

  // Wire Chromium webview lifecycle, favicon, find-in-page, hover link, & audio events
  useEffect(() => {
    const el = webviewRef.current;
    if (!el) return;

    const syncHistoryFlags = () => {
      try {
        return {
          canGoBack: el.canGoBack(),
          canGoForward: el.canGoForward(),
        };
      } catch {
        return {};
      }
    };

    const handleDomReady = () => {
      isDomReadyRef.current = true;
      const baseFactor = textScale === 'xlarge' ? 1.24 : textScale === 'large' ? 1.12 : 1.0;
      const combined = Math.min(2.5, Math.max(0.5, baseFactor * zoomFactor));
      try {
        el.setZoomFactor(combined);
        el.setAudioMuted(Boolean(isMuted));
      } catch {
        // Ignore
      }
      if (pendingUrlRef.current) {
        const target = pendingUrlRef.current;
        pendingUrlRef.current = null;
        if (target !== el.getURL()) {
          void el.loadURL(target).catch(() => {});
        }
      }
    };

    const handleStartLoading = () => {
      setLoadError(null);
      onStateChange(tabId, { loading: true, error: null });
    };

    const handleStopLoading = () => {
      onStateChange(tabId, {
        loading: false,
        ...syncHistoryFlags(),
      });
    };

    const handleNavigate = (event: Event) => {
      const navEvent = event as Event & { url?: string };
      if (!navEvent.url) return;
      lastCommittedUrlRef.current = navEvent.url;
      setLoadError(null);
      onStateChange(tabId, {
        url: navEvent.url,
        error: null,
        ...syncHistoryFlags(),
      });
    };

    const handleTitleUpdate = (event: Event) => {
      const titleEvent = event as Event & { title?: string };
      if (titleEvent.title) {
        onStateChange(tabId, { title: titleEvent.title });
      }
    };

    const handleFaviconUpdate = (event: Event) => {
      const favEvent = event as Event & { favicons?: string[] };
      const best = favEvent.favicons?.find((f) => typeof f === 'string' && f.startsWith('http'));
      if (best) {
        onStateChange(tabId, { favicon: best });
      }
    };

    const handleTargetUrl = (event: Event) => {
      const targetEvent = event as Event & { url?: string };
      onHoverLink?.(targetEvent.url || '');
    };

    const handleFoundInPage = (event: Event) => {
      const findEvent = event as Event & {
        result?: { activeMatchOrdinal?: number; matches?: number };
      };
      if (findEvent.result && onFindResult) {
        onFindResult({
          activeMatchOrdinal: findEvent.result.activeMatchOrdinal ?? 0,
          matches: findEvent.result.matches ?? 0,
        });
      }
    };

    const handleMediaStart = () => {
      onStateChange(tabId, { isAudible: true });
    };

    const handleMediaPause = () => {
      onStateChange(tabId, { isAudible: false });
    };

    const handleFailLoad = (event: Event) => {
      const errEvent = event as Event & {
        errorCode?: number;
        errorDescription?: string;
        validatedURL?: string;
        isMainFrame?: boolean;
      };
      if (errEvent.isMainFrame === false || errEvent.errorCode === -3) return;
      const code = errEvent.errorCode ?? -1;
      const desc = errEvent.errorDescription || 'Unable to load this website.';
      const failedUrl = errEvent.validatedURL || lastCommittedUrlRef.current;
      setLoadError({ code, desc, url: failedUrl });
      onStateChange(tabId, { loading: false, error: desc });
    };

    const handleIpcMessage = (event: Event) => {
      const ipcEvt = event as Event & { channel?: string; args?: unknown[] };
      if (ipcEvt.channel === 'omara:swipe-gesture' && ipcEvt.args?.[0] && onSwipeGesture) {
        const payload = ipcEvt.args[0] as {
          phase?: 'move' | 'commit' | 'cancel';
          direction?: 'back' | 'forward';
          progress?: number;
        };
        if (payload.phase && payload.direction) {
          onSwipeGesture({
            phase: payload.phase,
            direction: payload.direction,
            progress: typeof payload.progress === 'number' ? payload.progress : 0,
          });
        }
      }
    };

    el.addEventListener('dom-ready', handleDomReady);
    el.addEventListener('did-start-loading', handleStartLoading);
    el.addEventListener('did-stop-loading', handleStopLoading);
    el.addEventListener('did-navigate', handleNavigate);
    el.addEventListener('did-navigate-in-page', handleNavigate);
    el.addEventListener('page-title-updated', handleTitleUpdate);
    el.addEventListener('page-favicon-updated', handleFaviconUpdate);
    el.addEventListener('update-target-url', handleTargetUrl);
    el.addEventListener('found-in-page', handleFoundInPage);
    el.addEventListener('media-started-playing', handleMediaStart);
    el.addEventListener('media-paused', handleMediaPause);
    el.addEventListener('did-fail-load', handleFailLoad);
    el.addEventListener('ipc-message', handleIpcMessage);

    return () => {
      el.removeEventListener('dom-ready', handleDomReady);
      el.removeEventListener('did-start-loading', handleStartLoading);
      el.removeEventListener('did-stop-loading', handleStopLoading);
      el.removeEventListener('did-navigate', handleNavigate);
      el.removeEventListener('did-navigate-in-page', handleNavigate);
      el.removeEventListener('page-title-updated', handleTitleUpdate);
      el.removeEventListener('page-favicon-updated', handleFaviconUpdate);
      el.removeEventListener('update-target-url', handleTargetUrl);
      el.removeEventListener('found-in-page', handleFoundInPage);
      el.removeEventListener('media-started-playing', handleMediaStart);
      el.removeEventListener('media-paused', handleMediaPause);
      el.removeEventListener('did-fail-load', handleFailLoad);
      el.removeEventListener('ipc-message', handleIpcMessage);
    };
  }, [tabId, onStateChange, onSwipeGesture, onFindResult, onHoverLink]);

  const partition = ephemeral ? 'omara-ephemeral' : 'persist:omara';
  const isDnsError =
    loadError &&
    (loadError.code === -105 ||
      loadError.code === -137 ||
      loadError.desc.toUpperCase().includes('NAME_NOT_RESOLVED') ||
      loadError.desc.toUpperCase().includes('DNS'));

  return (
    <div
      className={`absolute inset-0 h-full w-full bg-white dark:bg-[#191715] ${
        active ? 'flex flex-col z-10' : 'hidden'
      }`}
    >
      {React.createElement('webview', {
        ref: webviewRef,
        src: initialUrlRef.current,
        partition,
        preload: preloadUrl || undefined,
        allowpopups: 'true',
        style: { width: '100%', height: '100%', flex: 1, display: 'flex' },
      })}

      {loadError && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#f8f5f1] dark:bg-[#1c1815] p-6">
          <div className="omara-modal-enter max-w-md w-full rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#24201c] p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                {loadError.code === -20 ? (
                  <ShieldCheck className="h-5 w-5" />
                ) : (
                  <AlertCircle className="h-5 w-5" />
                )}
              </div>
              <div>
                <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                  {loadError.code === -20
                    ? 'Blocked by Omara Privacy Shield'
                    : "This website couldn't be reached"}
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 truncate max-w-[280px]">
                  {loadError.url}
                </p>
              </div>
            </div>
            <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              {loadError.code === -20
                ? 'Omara blocked this address based on your Family Safe or custom shield rules.'
                : `Check your internet connection or try reloading. (${loadError.desc})`}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setLoadError(null);
                  webviewRef.current?.reload();
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#3B2D23] hover:bg-[#4e3b2e] text-white px-4 py-2 text-sm font-medium cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" />
                Try again
              </button>
              {isDnsError && window.omaraDesktop?.updateVpnConfig && (
                <button
                  type="button"
                  onClick={async () => {
                    await window.omaraDesktop?.updateVpnConfig({
                      connected: false,
                      dnsProvider: 'System DNS (Fastest)',
                    });
                    setLoadError(null);
                    webviewRef.current?.reload();
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-stone-300 dark:border-stone-700 px-3.5 py-2 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  Use System DNS & Retry
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
