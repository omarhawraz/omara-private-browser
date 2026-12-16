import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Globe,
  Plus,
  RotateCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { CustomAiProvider } from '../types/browser';

export interface BuiltInAiProvider {
  id: string;
  name: string;
  subtitle: string;
  badge: string;
  accentBg: string;
  accentText: string;
  url: string;
  shortMark: string;
}

export const BUILT_IN_AI_PROVIDERS: BuiltInAiProvider[] = [
  {
    id: 'duckai',
    name: 'Duck.ai',
    subtitle: 'Zero-login private AI (GPT, Claude, Llama)',
    badge: 'Private',
    accentBg: 'bg-emerald-500/15',
    accentText: 'text-emerald-700 dark:text-emerald-300',
    url: 'https://duck.ai',
    shortMark: 'Du',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    subtitle: 'gemini.google.com',
    badge: 'Web',
    accentBg: 'bg-sky-500/15',
    accentText: 'text-sky-700 dark:text-sky-300',
    url: 'https://gemini.google.com',
    shortMark: 'Ge',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    subtitle: 'chatgpt.com',
    badge: 'Web',
    accentBg: 'bg-teal-500/15',
    accentText: 'text-teal-700 dark:text-teal-300',
    url: 'https://chatgpt.com',
    shortMark: 'GP',
  },
  {
    id: 'claude',
    name: 'Claude',
    subtitle: 'claude.ai',
    badge: 'Web',
    accentBg: 'bg-orange-500/15',
    accentText: 'text-orange-700 dark:text-orange-300',
    url: 'https://claude.ai',
    shortMark: 'Cl',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    subtitle: 'perplexity.ai',
    badge: 'Search',
    accentBg: 'bg-cyan-500/15',
    accentText: 'text-cyan-700 dark:text-cyan-300',
    url: 'https://www.perplexity.ai',
    shortMark: 'Px',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    subtitle: 'chat.deepseek.com',
    badge: 'Web',
    accentBg: 'bg-indigo-500/15',
    accentText: 'text-indigo-700 dark:text-indigo-300',
    url: 'https://chat.deepseek.com',
    shortMark: 'DS',
  },
];

const AI_WIDTH_STORAGE_KEY = 'omara_ai_panel_width_v1';

interface AiSidePanelProps {
  selectedProviderId: string;
  customProviders: CustomAiProvider[];
  pendingPrompt?: { text: string; nonce: number } | null;
  framed?: boolean;
  onSelectProvider: (id: string) => void;
  onAddCustomProvider: (provider: CustomAiProvider) => void;
  onRemoveCustomProvider: (id: string) => void;
  onOpenUrlInTab: (url: string) => void;
  onNotify: (message: string) => void;
  onClose: () => void;
}

export default function AiSidePanel({
  selectedProviderId,
  customProviders,
  pendingPrompt,
  framed = true,
  onSelectProvider,
  onAddCustomProvider,
  onRemoveCustomProvider,
  onOpenUrlInTab,
  onNotify,
  onClose,
}: AiSidePanelProps) {
  const isDesktopApp = Boolean(typeof window !== 'undefined' && window.omaraDesktop?.isDesktop);

  const [panelWidth, setPanelWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(AI_WIDTH_STORAGE_KEY));
      return saved >= 340 && saved <= 680 ? saved : 420;
    } catch {
      return 420;
    }
  });
  const [resizing, setResizing] = useState(false);

  const [showAddCustom, setShowAddCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customFormError, setCustomFormError] = useState<string | null>(null);

  const [reloadNonce, setReloadNonce] = useState<Record<string, number>>({});
  const [providerUrlOverrides, setProviderUrlOverrides] = useState<Record<string, string>>({});
  const [mountedWebProviders, setMountedWebProviders] = useState<string[]>(() => {
    const initial =
      selectedProviderId && selectedProviderId !== 'assistant' ? selectedProviderId : 'duckai';
    return [initial];
  });

  const lastHandledPromptNonceRef = useRef<number>(0);

  const allProviders = useMemo<BuiltInAiProvider[]>(() => {
    const customMapped: BuiltInAiProvider[] = customProviders.map((cp) => {
      let hostSubtitle = cp.url;
      try {
        hostSubtitle = new URL(cp.url).hostname;
      } catch {
        // keep raw
      }
      return {
        id: cp.id,
        name: cp.name,
        subtitle: hostSubtitle,
        badge: 'Custom',
        accentBg: 'bg-stone-500/15',
        accentText: 'text-stone-700 dark:text-stone-300',
        url: cp.url,
        shortMark: cp.name.slice(0, 2).toUpperCase(),
      };
    });
    return [...BUILT_IN_AI_PROVIDERS, ...customMapped];
  }, [customProviders]);

  const activeProvider = useMemo(() => {
    return allProviders.find((p) => p.id === selectedProviderId) || BUILT_IN_AI_PROVIDERS[0];
  }, [allProviders, selectedProviderId]);

  useEffect(() => {
    setMountedWebProviders((prev) =>
      prev.includes(activeProvider.id) ? prev : [...prev, activeProvider.id]
    );
  }, [activeProvider.id]);

  // Route Alt+Enter "Ask Duck.ai" prompts straight into Duck.ai or copy for other AIs
  useEffect(() => {
    if (!pendingPrompt?.text || pendingPrompt.nonce === lastHandledPromptNonceRef.current) return;
    lastHandledPromptNonceRef.current = pendingPrompt.nonce;
    const text = pendingPrompt.text.trim();
    if (!text) return;

    if (activeProvider.id === 'duckai' && isDesktopApp) {
      setProviderUrlOverrides((prev) => ({
        ...prev,
        duckai: `https://duckduckgo.com/?q=${encodeURIComponent(text)}&ia=chat&duckai=1`,
      }));
      setReloadNonce((prev) => ({
        ...prev,
        duckai: (prev.duckai || 0) + 1,
      }));
    } else if (!isDesktopApp && activeProvider.id === 'duckai') {
      onOpenUrlInTab(`https://duckduckgo.com/?q=${encodeURIComponent(text)}&ia=chat&duckai=1`);
    } else {
      navigator.clipboard?.writeText(text).catch(() => {});
      onNotify(`Prompt copied for ${activeProvider.name}: "${text.slice(0, 48)}"`);
    }
  }, [pendingPrompt, activeProvider.id, activeProvider.name, isDesktopApp, onNotify, onOpenUrlInTab]);

  // Smooth horizontal drag-to-resize on the left edge
  const handleStartResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setResizing(true);
    const startX = e.clientX;
    const startW = panelWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(680, Math.max(340, startW + (startX - ev.clientX)));
      setPanelWidth(next);
    };
    const onUp = () => {
      setResizing(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      try {
        localStorage.setItem(AI_WIDTH_STORAGE_KEY, String(panelWidth));
      } catch {
        // ignore
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  useEffect(() => {
    if (!resizing) {
      try {
        localStorage.setItem(AI_WIDTH_STORAGE_KEY, String(panelWidth));
      } catch {
        // ignore
      }
    }
  }, [panelWidth, resizing]);

  const handleAddCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomFormError(null);
    const name = customName.trim();
    const rawUrl = customUrl.trim();
    if (!name || !rawUrl) {
      setCustomFormError('Please enter both a name and a website address.');
      return;
    }
    const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setCustomFormError('Address must start with https:// or http://');
        return;
      }
    } catch {
      setCustomFormError('Please enter a valid URL (e.g. grok.com or mistral.ai).');
      return;
    }
    const created: CustomAiProvider = {
      id: `custom-ai-${Date.now()}`,
      name: name.slice(0, 22),
      url: normalized,
    };
    onAddCustomProvider(created);
    onSelectProvider(created.id);
    setCustomName('');
    setCustomUrl('');
    setShowAddCustom(false);
    onNotify(`Added ${created.name} to AI panel.`);
  };

  return (
    <aside
      aria-label="AI Side Panel"
      style={{
        width: `${panelWidth}px`,
        backgroundColor: 'var(--omara-ntp-surface)',
        borderColor: 'var(--omara-border)',
      }}
      className={`omara-side-panel-enter relative flex flex-col shrink-0 h-full max-w-[92vw] overflow-hidden ${
        framed
          ? 'md:rounded-[10px] md:border md:shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
          : 'border-l'
      }`}
    >
      {/* Left Resize Handle */}
      <div
        onMouseDown={handleStartResize}
        title="Drag to resize AI panel"
        className="hidden md:block absolute left-0 top-0 bottom-0 w-1.5 cursor-col-resize z-20 hover:bg-amber-500/30 transition-colors"
      />

      {/* Sleek Glass Header */}
      <div
        style={{
          backgroundColor: 'var(--omara-toolbar)',
          borderColor: 'var(--omara-border)',
        }}
        className="px-3 pt-2.5 pb-2 border-b shrink-0 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div
              style={{
                backgroundColor: 'var(--omara-accent-soft)',
                color: 'var(--omara-accent-text)',
              }}
              className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-xs font-bold tracking-tight text-neutral-900 dark:text-neutral-100 truncate">
                  {activeProvider.name}
                </h2>
                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="w-2.5 h-2.5" />
                  <span>{activeProvider.badge}</span>
                </span>
              </div>
              <p className="text-[10.5px] text-neutral-500 dark:text-neutral-400 truncate">
                {activeProvider.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                setReloadNonce((prev) => ({
                  ...prev,
                  [activeProvider.id]: (prev[activeProvider.id] || 0) + 1,
                }))
              }
              title={`Reload ${activeProvider.name}`}
              aria-label={`Reload ${activeProvider.name}`}
              className="p-1.5 rounded-lg omara-chrome-btn cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenUrlInTab(activeProvider.url)}
              title={`Open ${activeProvider.name} in full tab`}
              aria-label={`Open ${activeProvider.name} in full tab`}
              className="p-1.5 rounded-lg omara-chrome-btn cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close AI panel"
              aria-label="Close AI panel"
              className="p-1.5 rounded-lg omara-chrome-btn cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tactile Horizontal Provider Pill Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {allProviders.map((provider) => {
            const isActive = provider.id === activeProvider.id;
            const isCustom = customProviders.some((c) => c.id === provider.id);
            return (
              <div key={provider.id} className="relative group shrink-0 flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    onSelectProvider(provider.id);
                    setShowAddCustom(false);
                  }}
                  style={
                    isActive
                      ? {
                          backgroundColor: 'var(--omara-accent)',
                          color: 'var(--omara-accent-fg)',
                        }
                      : {
                          backgroundColor: 'var(--omara-omnibox)',
                          color: 'var(--omara-toolbar-text)',
                        }
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium cursor-pointer shrink-0 ${
                    isActive ? 'shadow-xs' : 'hover:opacity-90'
                  }`}
                >
                  {provider.id === 'duckai' ? (
                    <ShieldCheck className="w-3 h-3 shrink-0" />
                  ) : (
                    <Globe className="w-3 h-3 shrink-0 opacity-75" />
                  )}
                  <span>{provider.name}</span>
                </button>
                {isCustom && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveCustomProvider(provider.id);
                      if (isActive) onSelectProvider('duckai');
                    }}
                    title={`Remove ${provider.name}`}
                    aria-label={`Remove ${provider.name}`}
                    className="ml-0.5 p-0.5 rounded-full text-neutral-400 hover:text-red-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setShowAddCustom((v) => !v)}
            title="Add any custom AI site (Grok, Mistral, Poe, etc.)"
            style={{
              backgroundColor: showAddCustom ? 'var(--omara-accent-soft)' : 'var(--omara-omnibox)',
              color: showAddCustom ? 'var(--omara-accent-text)' : 'var(--omara-toolbar-muted)',
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11.5px] font-medium cursor-pointer shrink-0"
          >
            <Plus className="w-3 h-3" />
            <span>Add</span>
          </button>
        </div>

        {/* Add Custom AI Form */}
        {showAddCustom && (
          <form
            onSubmit={handleAddCustomSubmit}
            style={{
              backgroundColor: 'var(--omara-ntp-surface)',
              borderColor: 'var(--omara-border)',
            }}
            className="omara-popover-enter p-2.5 rounded-xl border space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-200">
                Add Custom AI Provider
              </span>
              <button
                type="button"
                onClick={() => setShowAddCustom(false)}
                className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Name (e.g. Grok)"
                className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent text-xs outline-none"
              />
              <input
                type="text"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://grok.com"
                className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent text-xs outline-none"
              />
            </div>
            {customFormError && <p className="text-[11px] text-red-500">{customFormError}</p>}
            <button
              type="submit"
              style={{
                backgroundColor: 'var(--omara-accent)',
                color: 'var(--omara-accent-fg)',
              }}
              className="w-full py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Add to AI Panel
            </button>
          </form>
        )}
      </div>

      {/* Main Panel Body */}
      <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Persistent Real Chromium Webviews for Web AI Providers (Desktop Mode) */}
        {isDesktopApp &&
          allProviders
            .filter((p) => mountedWebProviders.includes(p.id))
            .map((provider) => {
              const isVisible = activeProvider.id === provider.id;
              return (
                <div
                  key={`${provider.id}-${reloadNonce[provider.id] || 0}`}
                  className={`flex-1 min-h-0 w-full ${isVisible ? 'flex flex-col' : 'hidden'}`}
                >
                  {React.createElement('webview', {
                    src: providerUrlOverrides[provider.id] || provider.url,
                    partition: 'persist:omara-ai',
                    allowpopups: 'true',
                    style: { width: '100%', height: '100%', flex: 1, display: 'flex' },
                  })}
                </div>
              );
            })}

        {/* Web Preview Mode Fallback */}
        {!isDesktopApp && (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center">
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              {activeProvider.name} runs natively in Omara Desktop
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-[280px] leading-relaxed">
              In the installed Omara desktop browser, {activeProvider.name} opens live inside this
              side panel using Chromium—with full login and zero iframe blocking.
            </p>
            <button
              type="button"
              onClick={() => onOpenUrlInTab(activeProvider.url)}
              style={{
                backgroundColor: 'var(--omara-accent)',
                color: 'var(--omara-accent-fg)',
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open {activeProvider.name} in Tab
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
