import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  FilePlus2,
  Globe,
  KeyRound,
  Languages,
  Layout,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  PasswordEntry,
  TextScale,
  TranslatedWebContent,
  WebPageData,
} from '../types/browser';
import { TRANSLATION_LANGUAGES } from '../utils/storage';
import { applyAutofillToSanitizedHtml } from '../utils/passwordCrypto';

const RTL_LANGUAGE_PATTERNS = [
  'arabic',
  'sorani',
  'persian',
  'farsi',
  'hebrew',
  'urdu',
  'pashto',
  'sindhi',
];

function isRtlLanguage(lang?: string | null): boolean {
  if (!lang) return false;
  const lower = lang.toLowerCase();
  return RTL_LANGUAGE_PATTERNS.some((p) => lower.includes(p));
}

function applyTranslationsToSanitizedHtml(
  html: string,
  original: WebPageData,
  translated: TranslatedWebContent,
  rtl: boolean
): string {
  if (!html || typeof DOMParser === 'undefined') return html;

  const replacements = new Map<string, string>();
  const register = (orig?: string, next?: string) => {
    const a = orig?.replace(/\s+/g, ' ').trim();
    const b = next?.trim();
    if (a && b && a !== b) {
      replacements.set(a, b);
    }
  };

  register(original.title, translated.title);
  register(original.description, translated.description);
  original.blocks.forEach((blk, idx) => {
    const tBlk = translated.blocks[idx];
    if (!tBlk) return;
    register(blk.text, tBlk.text);
    if (blk.items && tBlk.items) {
      blk.items.forEach((item, i) => register(item, tBlk.items?.[i]));
    }
  });
  original.links.forEach((lnk, idx) => {
    const tLnk = translated.links[idx];
    if (tLnk) register(lnk.label, tLnk.label);
  });

  if (replacements.size === 0 && !rtl) return html;

  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    if (rtl) {
      doc.documentElement.setAttribute('dir', 'rtl');
      doc.body?.setAttribute('dir', 'rtl');
    }

    if (doc.body && replacements.size > 0) {
      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      let current = walker.nextNode();
      while (current) {
        nodes.push(current as Text);
        current = walker.nextNode();
      }

      for (const node of nodes) {
        const parentTag = node.parentElement?.tagName?.toLowerCase();
        if (
          parentTag === 'script' ||
          parentTag === 'style' ||
          parentTag === 'code' ||
          parentTag === 'pre'
        ) {
          continue;
        }
        const normalized = (node.nodeValue || '').replace(/\s+/g, ' ').trim();
        if (!normalized) continue;
        const directHit = replacements.get(normalized);
        if (directHit) {
          node.nodeValue = directHit;
        }
      }

      const candidates = doc.body.querySelectorAll('h1, h2, h3, h4, p, li, blockquote, a');
      candidates.forEach((el) => {
        const normalized = (el.textContent || '').replace(/\s+/g, ' ').trim();
        const hit = replacements.get(normalized);
        if (hit && el.children.length <= 3) {
          el.textContent = hit;
        }
      });
    }

    return `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
  } catch {
    return html;
  }
}

function applyTextScaleToHtml(html: string, textScale: TextScale): string {
  if (!html || textScale === 'normal') return html;
  const zoomValue = textScale === 'xlarge' ? '1.22' : '1.12';
  const zoomStyle = `<style id="omara-text-scale">html{zoom:${zoomValue};}</style>`;
  if (html.includes('</head>')) {
    return html.replace('</head>', `${zoomStyle}</head>`);
  }
  return `${zoomStyle}${html}`;
}

interface WebPageViewProps {
  loading: boolean;
  error: string | null;
  data: WebPageData | null;
  textScale: TextScale;
  targetLanguage: string;
  translatedData?: TranslatedWebContent | null;
  showingTranslation?: boolean;
  translating?: boolean;
  translationError?: string | null;
  matchingCredentials?: PasswordEntry[];
  autofilledCredential?: PasswordEntry | null;
  onAutofillCredential?: (entry: PasswordEntry) => void;
  onClearAutofill?: () => void;
  onOpenTranslateMenu?: () => void;
  onToggleOriginal: (showTranslated: boolean) => void;
  onNavigate: (url: string) => void;
  onReload: () => void;
  onClipToWord: (data: WebPageData, translated?: TranslatedWebContent | null) => void;
}

const YOUTUBE_TOPICS = ['Music', 'Tech', 'Science', 'News', 'Documentaries', 'Gaming'];

export default function WebPageView({
  loading,
  error,
  data,
  textScale,
  targetLanguage,
  translatedData,
  showingTranslation,
  translating,
  translationError,
  matchingCredentials = [],
  autofilledCredential = null,
  onAutofillCredential,
  onClearAutofill,
  onOpenTranslateMenu,
  onToggleOriginal,
  onNavigate,
  onReload,
  onClipToWord,
}: WebPageViewProps) {
  const [showShieldDrawer, setShowShieldDrawer] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [copiedField, setCopiedField] = useState<'user' | 'pass' | null>(null);
  const [renderMode, setRenderMode] = useState<'clean' | 'reader' | 'live'>('clean');
  const [ytSearchDraft, setYtSearchDraft] = useState('');

  // Reset render mode & YouTube search bar when navigating to a new page
  useEffect(() => {
    setRenderMode('clean');
    if (data?.youtube?.query) {
      setYtSearchDraft(data.youtube.query);
    } else if (!data?.youtube) {
      setYtSearchDraft('');
    }
  }, [data?.finalUrl, data?.youtube?.query]);

  // Listen for safe link navigation events from Omara's sanitized iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; url?: string } | null;
      if (msg && msg.type === 'omara-navigate' && typeof msg.url === 'string') {
        if (/^https?:\/\//i.test(msg.url)) {
          onNavigate(msg.url);
        }
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onNavigate]);

  const activeTranslated = Boolean(showingTranslation && translatedData);
  const activeIsRtl = activeTranslated && isRtlLanguage(translatedData?.targetLanguage);

  const effectiveSanitizedHtml = useMemo(() => {
    if (!data?.sanitizedHtml) return '';
    let html = data.sanitizedHtml;
    if (autofilledCredential) {
      html = applyAutofillToSanitizedHtml(
        html,
        autofilledCredential.username,
        autofilledCredential.password
      );
    }
    if (activeTranslated && translatedData) {
      html = applyTranslationsToSanitizedHtml(html, data, translatedData, activeIsRtl);
    }
    return applyTextScaleToHtml(html, textScale);
  }, [data, autofilledCredential, activeTranslated, translatedData, activeIsRtl, textScale]);

  const copyCredentialField = async (val: string, field: 'user' | 'pass') => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(field);
      setTimeout(() => setCopiedField((c) => (c === field ? null : c)), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const displayTitle = activeTranslated ? translatedData!.title : data?.title || '';
  const displayDescription = activeTranslated
    ? translatedData!.description
    : data?.description || '';
  const displayBlocks = activeTranslated ? translatedData!.blocks : data?.blocks || [];
  const displayLinks = activeTranslated ? translatedData!.links : data?.links || [];

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [data?.finalUrl, activeTranslated]);

  const toggleReadAloud = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !data) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const narrationParts = [
      displayTitle,
      displayDescription,
      ...displayBlocks
        .filter((b) => b.text || b.items)
        .slice(0, 25)
        .map((b) => (b.text ? b.text : b.items?.join('. ') || '')),
    ].filter(Boolean);

    const utterance = new SpeechSynthesisUtterance(narrationParts.join('. ').slice(0, 4000));
    if (activeTranslated && translatedData) {
      const matched = TRANSLATION_LANGUAGES.find(
        (l) => l.name.toLowerCase() === translatedData.targetLanguage.toLowerCase()
      );
      if (matched) {
        utterance.lang = matched.speechCode;
      }
    }
    utterance.rate = 0.98;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleYouTubeSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = ytSearchDraft.trim();
    if (!q) return;
    onNavigate(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`);
  };

  if (loading) {
    return (
      <div className="h-full overflow-y-auto bg-white dark:bg-[#1e1e1e] p-8">
        <div className="max-w-3xl mx-auto space-y-5 animate-pulse">
          <div className="h-4 w-48 bg-neutral-200 dark:bg-neutral-800 rounded" />
          <div className="h-9 w-3/4 bg-neutral-200 dark:bg-neutral-800 rounded" />
          <div className="space-y-2.5 pt-4">
            <div className="h-4 w-full bg-neutral-200 dark:bg-neutral-800 rounded" />
            <div className="h-4 w-11/12 bg-neutral-200 dark:bg-neutral-800 rounded" />
            <div className="h-4 w-4/5 bg-neutral-200 dark:bg-neutral-800 rounded" />
          </div>
          <div className="space-y-2.5 pt-4">
            <div className="h-4 w-full bg-neutral-200 dark:bg-neutral-800 rounded" />
            <div className="h-4 w-5/6 bg-neutral-200 dark:bg-neutral-800 rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="h-full flex items-center justify-center bg-[#f7f7f7] dark:bg-[#1e1e1e] p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                Could not open this page
              </h2>
              <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                {error || 'This website did not send back a readable page right now.'}
              </p>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onReload}
                  style={{
                    backgroundColor: 'var(--omara-accent)',
                    color: 'var(--omara-accent-fg)',
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold hover:opacity-90 rounded-lg transition-opacity cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Try Again</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('omara://newtab')}
                  className="px-3.5 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer"
                >
                  Go Home
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const textScaleClass =
    textScale === 'xlarge'
      ? 'text-[17px]'
      : textScale === 'large'
        ? 'text-[15.5px]'
        : 'text-[14.5px]';

  return (
    <div className="relative h-full flex flex-col bg-white dark:bg-[#1e1e1e]">
      {/* Subtle Live Translation Progress Hairline */}
      {translating && (
        <div
          className="h-0.5 w-full overflow-hidden shrink-0"
          style={{ backgroundColor: 'var(--omara-accent-soft)' }}
        >
          <div
            className="h-full w-1/2 animate-pulse"
            style={{ backgroundColor: 'var(--omara-accent)' }}
          />
        </div>
      )}

      {/* Calm, Omara-Styled Page Toolbar */}
      <div
        style={{
          backgroundColor: 'var(--omara-toolbar)',
          borderColor: 'var(--omara-border)',
        }}
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b"
      >
        <div className="flex items-center gap-2.5 min-w-0 text-xs text-neutral-600 dark:text-neutral-400">
          <span className="font-medium text-neutral-900 dark:text-neutral-100 truncate max-w-[180px]">
            {data.siteName}
          </span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => setShowShieldDrawer((v) => !v)}
            className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 hover:underline font-medium cursor-pointer whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="font-mono tabular-nums">{data.summary.totalBlocked}</span>
            <span>blocked</span>
          </button>

          {(translating || activeTranslated) && (
            <>
              <span aria-hidden="true">·</span>
              <div
                className="inline-flex items-center gap-2 font-medium whitespace-nowrap"
                style={{ color: 'var(--omara-accent-text)' }}
              >
                <button
                  type="button"
                  onClick={onOpenTranslateMenu}
                  className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                >
                  {translating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <Languages className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {translating
                      ? `Translating to ${translatedData?.targetLanguage || targetLanguage}...`
                      : translatedData?.targetLanguage}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleOriginal(false)}
                  className="text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 underline cursor-pointer"
                >
                  Original
                </button>
              </div>
            </>
          )}

          {translationError && !translating && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-red-600 dark:text-red-400 truncate max-w-[220px]">
                {translationError}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Clean View Mode Switcher for Non-YouTube Sites */}
          {!data.youtube && (
            <div
              style={{ backgroundColor: 'var(--omara-omnibox)' }}
              className="inline-flex items-center p-0.5 rounded-lg text-[11px]"
            >
              {(
                [
                  { id: 'clean', label: 'Page', icon: Layout },
                  { id: 'reader', label: 'Reader', icon: BookOpen },
                  { id: 'live', label: 'Live', icon: Globe },
                ] as const
              ).map((mode) => {
                const Icon = mode.icon;
                const active = renderMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setRenderMode(mode.id)}
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--omara-toolbar)',
                            color: 'var(--omara-accent-text)',
                          }
                        : undefined
                    }
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                      active
                        ? 'shadow-2xs'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span className="hidden sm:inline">{mode.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={toggleReadAloud}
            style={
              speaking
                ? {
                    backgroundColor: 'var(--omara-accent)',
                    borderColor: 'var(--omara-accent)',
                    color: 'var(--omara-accent-fg)',
                  }
                : undefined
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              speaking
                ? ''
                : 'text-neutral-800 dark:text-neutral-100 bg-white dark:bg-[#2a2a2a] border-neutral-200 dark:border-[#3c3c3c] hover:bg-neutral-100 dark:hover:bg-[#333333]'
            }`}
          >
            {speaking ? (
              <Square className="w-3 h-3 fill-current" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" style={{ color: 'var(--omara-accent)' }} />
            )}
            <span className="hidden md:inline">{speaking ? 'Stop' : 'Read Aloud'}</span>
          </button>

          {!data.youtube && (
            <button
              type="button"
              onClick={() => onClipToWord(data, activeTranslated ? translatedData : null)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-100 bg-white dark:bg-[#2a2a2a] border border-neutral-200 dark:border-[#3c3c3c] hover:bg-neutral-100 dark:hover:bg-[#333333] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5" style={{ color: 'var(--omara-accent)' }} />
              <span className="hidden md:inline">Save to Word</span>
            </button>
          )}

          <a
            href={data.finalUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open original page in your system browser"
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-300 bg-white dark:bg-[#2a2a2a] border border-neutral-200 dark:border-[#3c3c3c] hover:bg-neutral-100 dark:hover:bg-[#333333] rounded-lg transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Offline Password Autofill Strip */}
      {(matchingCredentials.length > 0 || autofilledCredential) && (
        <div className="px-5 py-2 border-b border-neutral-200 dark:border-neutral-800 bg-emerald-50/70 dark:bg-emerald-950/30 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200 min-w-0">
            <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {autofilledCredential ? (
              <span className="truncate">
                Autofilled offline for <strong>{autofilledCredential.title}</strong> (
                <span className="font-mono">{autofilledCredential.username}</span>)
              </span>
            ) : (
              <span className="truncate">
                Saved login available for <strong>{data.host}</strong> (
                <span className="font-mono">{matchingCredentials[0].username}</span>)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {autofilledCredential ? (
              <>
                <button
                  type="button"
                  onClick={() => copyCredentialField(autofilledCredential.username, 'user')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 dark:text-emerald-100 bg-white dark:bg-[#262626] border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-neutral-800 rounded-md cursor-pointer"
                >
                  {copiedField === 'user' ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>Copy User</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyCredentialField(autofilledCredential.password, 'pass')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 dark:text-emerald-100 bg-white dark:bg-[#262626] border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-neutral-800 rounded-md cursor-pointer"
                >
                  {copiedField === 'pass' ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>Copy Pass</span>
                </button>
                {onClearAutofill && (
                  <button
                    type="button"
                    onClick={onClearAutofill}
                    aria-label="Dismiss autofill banner"
                    className="p-1 text-emerald-700 dark:text-emerald-300 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            ) : (
              onAutofillCredential && (
                <button
                  type="button"
                  onClick={() => onAutofillCredential(matchingCredentials[0])}
                  className="px-3 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-md cursor-pointer"
                >
                  Autofill Now
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* Main Viewport + Optional Shield Inspector Drawer */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 min-w-0 h-full overflow-hidden flex flex-col">
          {/* 1. Native Privacy-Enhanced YouTube Player & Browser */}
          {data.youtube ? (
            <div className="flex-1 overflow-y-auto bg-[#f7f7f7] dark:bg-[#1c1c1c]">
              {/* YouTube Search & Topic Bar */}
              <div className="sticky top-0 z-10 px-4 sm:px-6 py-3 bg-white/95 dark:bg-[#242424]/95 backdrop-blur-xs border-b border-neutral-200 dark:border-[#343434]">
                <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigate('https://www.youtube.com')}
                    className="inline-flex items-center gap-2 shrink-0 cursor-pointer self-start sm:self-auto"
                  >
                    <span className="w-7 h-5 rounded-md bg-[#cc1d1d] text-white flex items-center justify-center">
                      <Play className="w-3 h-3 fill-current ml-0.5" />
                    </span>
                    <span className="font-display text-sm font-bold text-neutral-900 dark:text-neutral-100">
                      YouTube
                    </span>
                  </button>

                  <form
                    onSubmit={handleYouTubeSearch}
                    className="flex-1 flex items-center gap-2 omara-omnibox rounded-lg px-3 py-1.5"
                  >
                    <input
                      type="text"
                      value={ytSearchDraft}
                      onChange={(e) => setYtSearchDraft(e.target.value)}
                      placeholder="Search YouTube videos..."
                      className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Search YouTube"
                      className="p-1 rounded-md text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
                    >
                      <Search className="w-4 h-4" />
                    </button>
                  </form>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
                    {YOUTUBE_TOPICS.map((topic) => (
                      <button
                        key={topic}
                        type="button"
                        onClick={() =>
                          onNavigate(
                            `https://www.youtube.com/results?search_query=${encodeURIComponent(topic)}`
                          )
                        }
                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-neutral-100 dark:bg-[#2f2f2f] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-[#3a3a3a] whitespace-nowrap transition-colors cursor-pointer"
                      >
                        {topic}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Watch Mode: Real Privacy-Enhanced Video Player + Up Next */}
              {data.youtube.mode === 'watch' && data.youtube.videoId ? (
                <div className="max-w-6xl mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-8 space-y-4">
                    <div className="aspect-video w-full rounded-xl overflow-hidden bg-black shadow-md border border-black/10 dark:border-white/10">
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${data.youtube.videoId}?autoplay=1&rel=0`}
                        title={displayTitle}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                        allowFullScreen
                        referrerPolicy="strict-origin-when-cross-origin"
                        className="w-full h-full border-0"
                      />
                    </div>

                    <div className="bg-white dark:bg-[#252525] rounded-xl border border-neutral-200 dark:border-[#343434] p-4">
                      <h1 className="font-display text-base sm:text-lg font-bold text-neutral-900 dark:text-neutral-100 leading-snug">
                        {displayTitle.replace(/\s*-\s*YouTube$/i, '')}
                      </h1>
                      {data.youtube.channel && (
                        <div
                          className="mt-1.5 text-xs font-semibold"
                          style={{ color: 'var(--omara-accent-text)' }}
                        >
                          {data.youtube.channel}
                        </div>
                      )}
                      {displayDescription && (
                        <p className="mt-2.5 text-xs sm:text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed whitespace-pre-line">
                          {displayDescription}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Up Next / Related Videos */}
                  <div className="lg:col-span-4 space-y-2.5">
                    <h2 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 px-0.5">
                      Up next
                    </h2>
                    {data.youtube.videos.length === 0 ? (
                      <div className="p-4 rounded-xl bg-white dark:bg-[#252525] border border-neutral-200 dark:border-[#343434] text-xs text-neutral-500">
                        Use the search bar above to discover more videos.
                      </div>
                    ) : (
                      data.youtube.videos.slice(0, 14).map((vid) => (
                        <button
                          key={vid.videoId}
                          type="button"
                          onClick={() => onNavigate(vid.url)}
                          className="w-full flex gap-2.5 p-2 rounded-xl bg-white dark:bg-[#252525] hover:bg-neutral-50 dark:hover:bg-[#2d2d2d] border border-neutral-200/80 dark:border-[#343434] text-left transition-colors cursor-pointer group"
                        >
                          <div className="relative w-32 aspect-video rounded-lg overflow-hidden bg-neutral-200 dark:bg-neutral-800 shrink-0">
                            <img
                              src={vid.thumbnail}
                              alt={vid.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-103 transition-transform"
                            />
                            {vid.duration && (
                              <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono">
                                {vid.duration}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 line-clamp-2 leading-snug">
                              {vid.title}
                            </div>
                            <div className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                              {vid.channel}
                            </div>
                            {vid.views && (
                              <div className="text-[10px] text-neutral-400 dark:text-neutral-500 truncate">
                                {vid.views}
                              </div>
                            )}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                /* Browse & Search Results Grid */
                <div className="max-w-6xl mx-auto p-4 sm:p-6">
                  {data.youtube.query && (
                    <div className="mb-4 text-xs text-neutral-500 dark:text-neutral-400">
                      Results for <strong className="text-neutral-900 dark:text-neutral-100">{data.youtube.query}</strong>
                    </div>
                  )}

                  {data.youtube.videos.length === 0 ? (
                    <div className="max-w-md mx-auto mt-10 p-6 rounded-xl bg-white dark:bg-[#252525] border border-neutral-200 dark:border-[#343434] text-center space-y-3">
                      <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        Search for any video to watch
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        Type a song, channel, or topic in the YouTube search bar above to play videos directly inside Omara.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {data.youtube.videos.map((vid) => (
                        <button
                          key={vid.videoId}
                          type="button"
                          onClick={() => onNavigate(vid.url)}
                          className="flex flex-col rounded-xl overflow-hidden bg-white dark:bg-[#252525] border border-neutral-200/80 dark:border-[#343434] hover:border-neutral-300 dark:hover:border-neutral-600 text-left transition-all cursor-pointer group"
                        >
                          <div className="relative aspect-video w-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                            <img
                              src={vid.thumbnail}
                              alt={vid.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-103 transition-transform"
                            />
                            {vid.duration && (
                              <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-mono">
                                {vid.duration}
                              </span>
                            )}
                          </div>
                          <div className="p-3 flex-1 flex flex-col justify-between">
                            <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 line-clamp-2 leading-snug">
                              {vid.title}
                            </div>
                            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                              <span className="truncate">{vid.channel}</span>
                              {vid.views && <span className="shrink-0 text-[10px]">{vid.views}</span>}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : renderMode === 'live' ? (
            /* 2. Direct Live Interactive Frame Mode */
            <div className="flex-1 flex flex-col min-h-0">
              <div className="px-4 py-2 text-[11px] bg-[#f7f7f7] dark:bg-[#262626] border-b border-neutral-200 dark:border-[#343434] flex items-center justify-between gap-2 text-neutral-600 dark:text-neutral-400">
                <span>
                  Live view loads the site directly. Some sites block framing for security—if blank, switch to Page/Reader or open externally.
                </span>
                <a
                  href={data.finalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--omara-accent-text)' }}
                  className="font-semibold hover:underline whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                >
                  <span>Open Externally</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <iframe
                src={data.finalUrl}
                title={displayTitle || data.title}
                referrerPolicy="no-referrer"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                className="flex-1 w-full border-0 bg-white"
              />
            </div>
          ) : renderMode === 'reader' ? (
            /* 3. Clean Distraction-Free Reader Mode */
            <div
              dir={activeIsRtl ? 'rtl' : 'ltr'}
              className="flex-1 overflow-y-auto bg-[#f7f7f7] dark:bg-[#1c1c1c] px-4 sm:px-8 py-8"
            >
              <article className="max-w-3xl mx-auto bg-white dark:bg-[#252525] border border-neutral-200 dark:border-[#343434] rounded-xl p-6 sm:p-9 space-y-4">
                <div className="space-y-2 pb-4 border-b border-neutral-200 dark:border-[#343434]">
                  <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    {data.siteName} · {data.host}
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-neutral-900 dark:text-neutral-50 leading-tight">
                    {displayTitle}
                  </h1>
                  {displayDescription && (
                    <p className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
                      {displayDescription}
                    </p>
                  )}
                </div>

                <div className={`space-y-4 text-neutral-800 dark:text-neutral-200 leading-relaxed ${textScaleClass}`}>
                  {displayBlocks.map((blk, idx) => {
                    if (blk.type === 'h1' || blk.type === 'h2') {
                      return (
                        <h2 key={idx} className="font-display text-lg font-bold pt-2 text-neutral-900 dark:text-neutral-50">
                          {blk.text}
                        </h2>
                      );
                    }
                    if (blk.type === 'h3') {
                      return (
                        <h3 key={idx} className="font-display text-base font-semibold pt-1 text-neutral-900 dark:text-neutral-100">
                          {blk.text}
                        </h3>
                      );
                    }
                    if (blk.type === 'blockquote') {
                      return (
                        <blockquote
                          key={idx}
                          style={{ borderColor: 'var(--omara-accent)' }}
                          className="border-l-3 pl-4 py-1 italic text-neutral-600 dark:text-neutral-300"
                        >
                          {blk.text}
                        </blockquote>
                      );
                    }
                    if (blk.type === 'ul' && blk.items) {
                      return (
                        <ul key={idx} className="list-disc pl-5 space-y-1.5">
                          {blk.items.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ul>
                      );
                    }
                    if (blk.type === 'ol' && blk.items) {
                      return (
                        <ol key={idx} className="list-decimal pl-5 space-y-1.5">
                          {blk.items.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ol>
                      );
                    }
                    if (blk.type === 'code') {
                      return (
                        <pre
                          key={idx}
                          className="p-3.5 rounded-lg bg-[#f7f7f7] dark:bg-[#1b1b1b] border border-neutral-200 dark:border-[#343434] overflow-x-auto text-xs font-mono"
                        >
                          {blk.text}
                        </pre>
                      );
                    }
                    if (blk.type === 'image' && blk.src) {
                      return (
                        <figure key={idx} className="my-4">
                          <img
                            src={blk.src}
                            alt={blk.alt || ''}
                            referrerPolicy="no-referrer"
                            className="max-w-full rounded-lg border border-neutral-200 dark:border-[#343434]"
                          />
                          {blk.alt && (
                            <figcaption className="mt-1.5 text-xs text-neutral-500">
                              {blk.alt}
                            </figcaption>
                          )}
                        </figure>
                      );
                    }
                    return <p key={idx}>{blk.text}</p>;
                  })}
                </div>

                {displayLinks.length > 0 && (
                  <div className="pt-5 mt-6 border-t border-neutral-200 dark:border-[#343434]">
                    <div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-2.5">
                      Links on this page
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {displayLinks.slice(0, 18).map((lnk, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => onNavigate(lnk.url)}
                          style={{ color: 'var(--omara-accent-text)' }}
                          className="px-2.5 py-1 rounded-lg text-xs bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-[#363636] hover:underline truncate max-w-[260px] cursor-pointer"
                        >
                          {lnk.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            </div>
          ) : (
            /* 4. Default Ad-Blocked Clean Page View (with clickable links & smart SPA fallback notice) */
            <div className="flex-1 flex flex-col min-h-0">
              {data.sparseDom && (
                <div
                  style={{
                    backgroundColor: 'var(--omara-accent-soft)',
                    borderColor: 'var(--omara-border)',
                  }}
                  className="px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <span className="text-neutral-800 dark:text-neutral-200">
                    <strong>{data.siteName}</strong> relies heavily on live JavaScript. Try Live view or open externally if content looks incomplete.
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setRenderMode('live')}
                      style={{
                        backgroundColor: 'var(--omara-accent)',
                        color: 'var(--omara-accent-fg)',
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold hover:opacity-95 cursor-pointer"
                    >
                      Try Live View
                    </button>
                    <a
                      href={data.finalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: 'var(--omara-accent-text)' }}
                      className="text-[11px] font-semibold hover:underline inline-flex items-center gap-1"
                    >
                      <span>Open Externally</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              )}

              {effectiveSanitizedHtml ? (
                <iframe
                  title={displayTitle || data.title}
                  sandbox="allow-scripts allow-popups"
                  referrerPolicy="no-referrer"
                  srcDoc={effectiveSanitizedHtml}
                  className="flex-1 w-full border-0 bg-white"
                />
              ) : (
                <div className="h-full overflow-y-auto p-6 bg-white dark:bg-[#1e1e1e]">
                  <pre className="max-w-4xl mx-auto p-4 rounded-lg bg-[#f7f7f7] dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 text-xs font-mono text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed">
                    {displayBlocks.map((b) => b.text || b.items?.join('\n') || '').join('\n\n') ||
                      displayTitle}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Friendly Per-Page Blocked Summary Drawer */}
        {showShieldDrawer && (
          <aside className="w-80 border-l border-neutral-200 dark:border-neutral-800 bg-[#f7f7f7] dark:bg-[#262626] flex flex-col shrink-0">
            <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
              <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                What Omara Blocked
              </div>
              <button
                type="button"
                onClick={() => setShowShieldDrawer(false)}
                aria-label="Close blocked log"
                className="p-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 p-4 border-b border-neutral-200 dark:border-neutral-800 text-xs">
              <div>
                <div className="text-neutral-500 dark:text-neutral-400">Ads</div>
                <div className="font-mono font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                  {data.summary.ads}
                </div>
              </div>
              <div>
                <div className="text-neutral-500 dark:text-neutral-400">Trackers</div>
                <div className="font-mono font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                  {data.summary.trackers + data.summary.social}
                </div>
              </div>
              <div>
                <div className="text-neutral-500 dark:text-neutral-400">Cookie Pop-ups</div>
                <div className="font-mono font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                  {data.summary.cookieNags}
                </div>
              </div>
              <div>
                <div className="text-neutral-500 dark:text-neutral-400">Scripts Stopped</div>
                <div className="font-mono font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                  {data.summary.scriptsIsolated}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-neutral-200 dark:divide-neutral-800">
              {data.blockedItems.length === 0 ? (
                <div className="p-4 text-xs text-neutral-500 dark:text-neutral-400">
                  This page was already clean—no ads or trackers were found.
                </div>
              ) : (
                data.blockedItems.map((item, idx) => (
                  <div key={idx} className="px-4 py-2.5 text-xs">
                    <div className="font-mono text-neutral-900 dark:text-neutral-100 truncate">
                      {item.target}
                    </div>
                    <div className="text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {item.reason}
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
