import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  MessageSquarePlus,
  Plus,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { AiChatMessage, CustomAiProvider, WebPageData } from '../types/browser';

export interface BuiltInAiProvider {
  id: string;
  name: string;
  subtitle: string;
  mode: 'native-gemini' | 'web';
  url?: string;
  shortMark: string;
}

export const BUILT_IN_AI_PROVIDERS: BuiltInAiProvider[] = [
  {
    id: 'gemini',
    name: 'Gemini',
    subtitle: 'Built-in · Reads open page · Instant',
    mode: 'native-gemini',
    shortMark: 'Ge',
  },
  {
    id: 'copilot',
    name: 'Copilot',
    subtitle: 'copilot.microsoft.com',
    mode: 'web',
    url: 'https://copilot.microsoft.com',
    shortMark: 'Co',
  },
  {
    id: 'claude',
    name: 'Claude',
    subtitle: 'claude.ai',
    mode: 'web',
    url: 'https://claude.ai',
    shortMark: 'Cl',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    subtitle: 'chatgpt.com',
    mode: 'web',
    url: 'https://chatgpt.com',
    shortMark: 'GP',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    subtitle: 'perplexity.ai',
    mode: 'web',
    url: 'https://www.perplexity.ai',
    shortMark: 'Px',
  },
  {
    id: 'duckai',
    name: 'Duck.ai',
    subtitle: 'duck.ai · Private AI chat',
    mode: 'web',
    url: 'https://duck.ai',
    shortMark: 'Du',
  },
  {
    id: 'grok',
    name: 'Grok',
    subtitle: 'grok.com',
    mode: 'web',
    url: 'https://grok.com',
    shortMark: 'Gr',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    subtitle: 'chat.deepseek.com',
    mode: 'web',
    url: 'https://chat.deepseek.com',
    shortMark: 'DS',
  },
];

interface AiSidePanelProps {
  selectedProviderId: string;
  customProviders: CustomAiProvider[];
  activeTabTitle: string;
  activeTabUrl: string;
  activeWebData: WebPageData | null;
  framed?: boolean;
  onSelectProvider: (id: string) => void;
  onAddCustomProvider: (provider: CustomAiProvider) => void;
  onRemoveCustomProvider: (id: string) => void;
  onOpenUrlInTab: (url: string) => void;
  onSaveToWord: (title: string, content: string) => void;
  onNotify: (message: string) => void;
  onClose: () => void;
}

function buildPageExcerpt(webData: WebPageData | null): string {
  if (!webData) return '';
  const parts: string[] = [];
  if (webData.description) parts.push(webData.description);
  for (const blk of webData.blocks) {
    if (parts.join('\n').length > 10_500) break;
    if (blk.text) {
      parts.push(blk.text);
    } else if (blk.items && blk.items.length > 0) {
      parts.push(blk.items.map((item) => `- ${item}`).join('\n'));
    }
  }
  return parts.join('\n\n').slice(0, 11_500);
}

function renderInlineFormatting(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((segment, idx) => {
    if (segment.startsWith('**') && segment.endsWith('**') && segment.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-neutral-900 dark:text-neutral-50">
          {segment.slice(2, -2)}
        </strong>
      );
    }
    if (segment.startsWith('`') && segment.endsWith('`') && segment.length > 2) {
      return (
        <code
          key={idx}
          style={{ backgroundColor: 'var(--omara-omnibox)' }}
          className="px-1 py-0.5 rounded font-mono text-[11px]"
        >
          {segment.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{segment}</React.Fragment>;
  });
}

function FormattedAssistantText({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let listBuffer: string[] = [];

  const flushList = (keyBase: number) => {
    if (listBuffer.length === 0) return;
    elements.push(
      <ul key={`ul-${keyBase}`} className="list-disc pl-4 space-y-1 my-1.5">
        {listBuffer.map((item, i) => (
          <li key={i} className="leading-relaxed">
            {renderInlineFormatting(item)}
          </li>
        ))}
      </ul>
    );
    listBuffer = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(idx);
      return;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      listBuffer.push(trimmed.replace(/^[-*•]\s+/, ''));
      return;
    }
    flushList(idx);
    if (/^#{1,3}\s+/.test(trimmed)) {
      elements.push(
        <div
          key={`h-${idx}`}
          className="font-semibold text-neutral-900 dark:text-neutral-50 mt-2 mb-1 text-[13px]"
        >
          {renderInlineFormatting(trimmed.replace(/^#{1,3}\s+/, ''))}
        </div>
      );
    } else {
      elements.push(
        <p key={`p-${idx}`} className="leading-relaxed my-1">
          {renderInlineFormatting(trimmed)}
        </p>
      );
    }
  });

  flushList(lines.length);
  return <div className="space-y-0.5">{elements}</div>;
}

export default function AiSidePanel({
  selectedProviderId,
  customProviders,
  activeTabTitle,
  activeTabUrl,
  activeWebData,
  framed = true,
  onSelectProvider,
  onAddCustomProvider,
  onRemoveCustomProvider,
  onOpenUrlInTab,
  onSaveToWord,
  onNotify,
  onClose,
}: AiSidePanelProps) {
  const [showProviderMenu, setShowProviderMenu] = useState(false);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customFormError, setCustomFormError] = useState<string | null>(null);

  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [usePageContext, setUsePageContext] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [iframeKey, setIframeKey] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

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
        mode: 'web',
        url: cp.url,
        shortMark: cp.name.slice(0, 2).toUpperCase(),
      };
    });
    return [...BUILT_IN_AI_PROVIDERS, ...customMapped];
  }, [customProviders]);

  const activeProvider = useMemo(
    () => allProviders.find((p) => p.id === selectedProviderId) || BUILT_IN_AI_PROVIDERS[0],
    [allProviders, selectedProviderId]
  );

  const hasWebPage = Boolean(activeWebData && activeTabUrl.startsWith('http'));

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const stopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const handleSendMessage = async (promptOverride?: string) => {
    const text = (promptOverride ?? draft).trim();
    if (!text || streaming) return;

    const userMsg: AiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: Date.now(),
    };
    const assistantId = `a-${Date.now() + 1}`;
    const assistantPlaceholder: AiChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: Date.now() + 1,
    };

    const conversationToSend = [...messages.filter((m) => !m.error), userMsg].map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
    if (!promptOverride) setDraft('');
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const pageContext =
        usePageContext && hasWebPage && activeWebData
          ? {
              title: activeWebData.title || activeTabTitle,
              url: activeWebData.finalUrl || activeTabUrl,
              excerpt: buildPageExcerpt(activeWebData),
            }
          : null;

      const resp = await fetch('/api/ai/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: conversationToSend,
          pageContext,
        }),
      });

      if (!resp.ok) {
        let errText = 'Could not reach Gemini right now. Please try again.';
        try {
          const payload = (await resp.json()) as { error?: string };
          if (payload?.error) errText = payload.error;
        } catch {
          // keep generic
        }
        throw new Error(errText);
      }

      const reader = resp.body?.getReader();
      if (!reader) {
        throw new Error('Streaming response unavailable.');
      }

      const decoder = new TextDecoder();
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (controller.signal.aborted) {
          reader.cancel().catch(() => undefined);
          break;
        }
        if (value) {
          accumulated += decoder.decode(value, { stream: true });
          const errorMarker = '[OMARA_AI_ERROR]';
          const errIdx = accumulated.indexOf(errorMarker);
          if (errIdx !== -1) {
            const errMessage = accumulated.slice(errIdx + errorMarker.length).trim();
            throw new Error(errMessage || 'Gemini could not complete this response.');
          }
          const latest = accumulated;
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: latest } : m))
          );
        }
      }

      accumulated += decoder.decode();
      if (!accumulated.trim() && !controller.signal.aborted) {
        throw new Error('Gemini returned an empty reply. Please try again.');
      }
      if (accumulated.trim()) {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: accumulated.trim() } : m))
        );
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      const errMsg =
        err instanceof Error ? err.message : 'Something went wrong reaching Gemini.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, content: errMsg, error: true } : m
        )
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setStreaming(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      onNotify('Could not copy to clipboard.');
    }
  };

  const handleAddCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = customName.trim().slice(0, 32);
    const rawUrl = customUrl.trim();
    if (!cleanName) {
      setCustomFormError('Enter a name for this AI (e.g., Mistral, Poe, Kimi).');
      return;
    }
    const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    let parsed: URL;
    try {
      parsed = new URL(normalized);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Invalid protocol');
      }
    } catch {
      setCustomFormError('Enter a valid web address (e.g., chat.mistral.ai).');
      return;
    }

    const newProvider: CustomAiProvider = {
      id: `custom-ai-${Date.now()}`,
      name: cleanName,
      url: parsed.toString(),
    };
    onAddCustomProvider(newProvider);
    onSelectProvider(newProvider.id);
    setCustomName('');
    setCustomUrl('');
    setCustomFormError(null);
    setShowAddCustom(false);
    setShowProviderMenu(false);
    onNotify(`Added ${cleanName} to AI Side Panel`);
  };

  const quickPrompts = hasWebPage
    ? [
        'Summarize this page clearly',
        'List the key takeaways',
        'Explain this in simple terms',
        'Draft clean study notes',
      ]
    : [
        'Help me research a topic',
        'Draft a clear, polite email',
        'Explain a complex concept simply',
        'Compare two options side by side',
      ];

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 bg-black/30 z-30 lg:hidden"
      />

      <aside
        aria-label="AI Assistant Side Panel"
        style={{
          backgroundColor: 'var(--omara-toolbar)',
          color: 'var(--omara-toolbar-text)',
          borderColor: 'var(--omara-border)',
        }}
        className={`fixed inset-y-0 right-0 z-40 lg:static w-[368px] max-w-[94vw] h-full flex flex-col shrink-0 shadow-2xl lg:shadow-none select-none overflow-hidden transition-colors ${
          framed
            ? 'border-l lg:rounded-[10px] lg:border lg:border-black/12 dark:lg:border-white/12 lg:shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
            : 'border-l'
        }`}
      >
        {/* Top Header matching Omara's Warm Sand Chrome */}
        <div
          style={{
            backgroundColor: 'var(--omara-frame)',
            color: 'var(--omara-frame-text)',
            borderColor: 'var(--omara-border)',
          }}
          className="relative px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0"
        >
          <button
            type="button"
            onClick={() => {
              setShowProviderMenu((v) => !v);
              setShowAddCustom(false);
            }}
            aria-expanded={showProviderMenu}
            className="flex items-center gap-2 min-w-0 px-2 py-1 rounded-lg omara-tab-inactive transition-colors cursor-pointer"
          >
            <span
              className="w-6 h-6 rounded-md text-[10px] font-bold flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--omara-accent-soft)',
                color: 'var(--omara-accent-text)',
              }}
            >
              {activeProvider.id === 'gemini' ? (
                <Sparkles className="w-3.5 h-3.5" />
              ) : (
                activeProvider.shortMark
              )}
            </span>
            <div className="min-w-0 text-left">
              <div className="flex items-center gap-1">
                <span className="text-xs font-semibold truncate">{activeProvider.name}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-60 shrink-0" />
              </div>
              <div
                className="text-[10px] truncate"
                style={{ color: 'var(--omara-frame-muted)' }}
              >
                {activeProvider.mode === 'native-gemini' ? 'Built-in AI' : activeProvider.subtitle}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-0.5 shrink-0">
            {activeProvider.mode === 'native-gemini' && messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  stopStreaming();
                  setMessages([]);
                }}
                title="New chat"
                aria-label="Start a new chat"
                className="p-1.5 rounded-lg omara-tab-inactive opacity-75 hover:opacity-100 transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="w-4 h-4" />
              </button>
            )}

            {activeProvider.mode === 'web' && activeProvider.url && (
              <>
                <button
                  type="button"
                  onClick={() => setIframeKey((k) => k + 1)}
                  title="Reload AI panel"
                  aria-label="Reload AI panel"
                  className="p-1.5 rounded-lg omara-tab-inactive opacity-75 hover:opacity-100 transition-colors cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenUrlInTab(activeProvider.url!)}
                  title={`Open ${activeProvider.name} in a full tab`}
                  aria-label={`Open ${activeProvider.name} in a full tab`}
                  className="p-1.5 rounded-lg omara-tab-inactive opacity-75 hover:opacity-100 transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              title="Close AI Side Panel"
              aria-label="Close AI Side Panel"
              className="p-1.5 rounded-lg omara-tab-inactive opacity-75 hover:opacity-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Dropdown Menu to Choose Any AI */}
          {showProviderMenu && (
            <div
              style={{
                backgroundColor: 'var(--omara-toolbar)',
                color: 'var(--omara-toolbar-text)',
                borderColor: 'var(--omara-border)',
              }}
              className="absolute left-3 right-3 top-full mt-1.5 z-50 rounded-xl border shadow-xl overflow-hidden"
            >
              <div
                style={{ borderColor: 'var(--omara-border)' }}
                className="px-3 py-2 border-b flex items-center justify-between"
              >
                <span
                  className="text-[11px] font-semibold"
                  style={{ color: 'var(--omara-toolbar-muted)' }}
                >
                  Choose any AI
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddCustom((v) => !v);
                    setCustomFormError(null);
                  }}
                  style={{ color: 'var(--omara-accent-text)' }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold hover:underline cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Custom AI</span>
                </button>
              </div>

              {showAddCustom && (
                <form
                  onSubmit={handleAddCustomSubmit}
                  style={{
                    backgroundColor: 'var(--omara-omnibox)',
                    borderColor: 'var(--omara-border)',
                  }}
                  className="p-3 border-b space-y-2"
                >
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="AI Name (e.g., Mistral, Poe, Kimi)"
                    style={{
                      backgroundColor: 'var(--omara-toolbar)',
                      borderColor: 'var(--omara-border)',
                    }}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border focus:outline-none"
                  />
                  <input
                    type="text"
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="URL (e.g., chat.mistral.ai)"
                    style={{
                      backgroundColor: 'var(--omara-toolbar)',
                      borderColor: 'var(--omara-border)',
                    }}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border focus:outline-none"
                  />
                  {customFormError && (
                    <p className="text-[11px] text-red-600 dark:text-red-400">{customFormError}</p>
                  )}
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddCustom(false);
                        setCustomFormError(null);
                      }}
                      className="px-2.5 py-1 text-[11px] rounded-md omara-chrome-btn cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      style={{
                        backgroundColor: 'var(--omara-accent)',
                        color: 'var(--omara-accent-fg)',
                      }}
                      className="px-3 py-1 text-[11px] font-semibold rounded-md hover:opacity-95 cursor-pointer"
                    >
                      Add AI
                    </button>
                  </div>
                </form>
              )}

              <div className="max-h-72 overflow-y-auto p-1.5 space-y-0.5">
                {allProviders.map((provider) => {
                  const isSelected = provider.id === activeProvider.id;
                  const isCustom = customProviders.some((c) => c.id === provider.id);
                  return (
                    <div
                      key={provider.id}
                      style={
                        isSelected
                          ? { backgroundColor: 'var(--omara-accent-soft)' }
                          : undefined
                      }
                      className="group flex items-center justify-between gap-2 rounded-lg omara-chrome-btn transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectProvider(provider.id);
                          setShowProviderMenu(false);
                        }}
                        className="flex-1 min-w-0 flex items-center gap-2.5 px-2.5 py-2 text-left cursor-pointer"
                      >
                        <span
                          className="w-6 h-6 rounded-md text-[10px] font-bold flex items-center justify-center shrink-0"
                          style={
                            isSelected
                              ? {
                                  backgroundColor: 'var(--omara-accent)',
                                  color: 'var(--omara-accent-fg)',
                                }
                              : {
                                  backgroundColor: 'var(--omara-omnibox)',
                                  color: 'var(--omara-toolbar-text)',
                                }
                          }
                        >
                          {provider.id === 'gemini' ? (
                            <Sparkles className="w-3.5 h-3.5" />
                          ) : (
                            provider.shortMark
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium truncate">{provider.name}</div>
                          <div
                            className="text-[10px] truncate"
                            style={{ color: 'var(--omara-toolbar-muted)' }}
                          >
                            {provider.subtitle}
                          </div>
                        </div>
                        {isSelected && (
                          <Check
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: 'var(--omara-accent)' }}
                          />
                        )}
                      </button>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveCustomProvider(provider.id);
                            if (isSelected) onSelectProvider('gemini');
                          }}
                          title={`Remove ${provider.name}`}
                          aria-label={`Remove ${provider.name}`}
                          className="p-1.5 mr-1 opacity-55 hover:opacity-100 hover:text-red-600 dark:hover:text-red-400 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Clean Omara-Style Tab-Like AI Switcher Strip */}
        <div
          style={{
            backgroundColor: 'var(--omara-toolbar)',
            borderColor: 'var(--omara-border)',
          }}
          className="px-2.5 py-1.5 border-b flex items-center gap-1 overflow-x-auto shrink-0"
        >
          {allProviders.slice(0, 5).map((p) => {
            const active = p.id === activeProvider.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectProvider(p.id)}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--omara-accent-soft)',
                        color: 'var(--omara-accent-text)',
                      }
                    : { color: 'var(--omara-toolbar-muted)' }
                }
                className={`px-2 py-1 rounded-md text-[11px] whitespace-nowrap transition-colors cursor-pointer ${
                  active ? 'font-semibold' : 'font-medium omara-chrome-btn'
                }`}
              >
                {p.name}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setShowProviderMenu(true);
              setShowAddCustom(true);
            }}
            title="Add another AI"
            style={{ color: 'var(--omara-toolbar-muted)' }}
            className="px-1.5 py-1 rounded-md text-[11px] omara-chrome-btn transition-colors cursor-pointer shrink-0 inline-flex items-center gap-0.5"
          >
            <Plus className="w-3 h-3" />
            <span>More</span>
          </button>
        </div>

        {/* BODY: Native Built-in Gemini OR Embedded Web AI */}
        {activeProvider.mode === 'native-gemini' ? (
          <div className="flex-1 min-h-0 flex flex-col select-text">
            {hasWebPage && activeWebData && (
              <div
                style={{
                  backgroundColor: 'var(--omara-omnibox)',
                  borderColor: 'var(--omara-border)',
                }}
                className="px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Globe className="w-3.5 h-3.5 shrink-0 opacity-60" />
                  <span className="text-[11px] truncate opacity-85">
                    {activeWebData.title || activeTabTitle}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setUsePageContext((v) => !v)}
                  style={
                    usePageContext
                      ? {
                          backgroundColor: 'var(--omara-accent)',
                          color: 'var(--omara-accent-fg)',
                        }
                      : {
                          backgroundColor: 'var(--omara-toolbar)',
                          color: 'var(--omara-toolbar-muted)',
                        }
                  }
                  className="px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 transition-colors cursor-pointer"
                >
                  {usePageContext ? 'Page Context On' : 'Page Context Off'}
                </button>
              </div>
            )}

            {/* Chat Messages Scroll Area */}
            <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
              {messages.length === 0 ? (
                <div className="pt-3 space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: 'var(--omara-accent-soft)',
                          color: 'var(--omara-accent-text)',
                        }}
                      >
                        <Sparkles className="w-4 h-4" />
                      </span>
                      <h2 className="font-display text-sm font-semibold">
                        Ask Gemini
                      </h2>
                    </div>
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: 'var(--omara-toolbar-muted)' }}
                    >
                      {hasWebPage
                        ? 'Summarize the open page, ask questions, or switch to Copilot, Claude, ChatGPT, or any custom AI above.'
                        : 'Chat right beside your browsing, or switch to Copilot, Claude, ChatGPT, or any AI from the bar above.'}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    {quickPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => handleSendMessage(prompt)}
                        style={{
                          backgroundColor: 'var(--omara-omnibox)',
                          borderColor: 'var(--omara-border)',
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg text-xs border hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <div
                        style={{
                          backgroundColor: 'var(--omara-accent)',
                          color: 'var(--omara-accent-fg)',
                        }}
                        className="max-w-[88%] px-3 py-2 rounded-2xl rounded-br-sm text-xs leading-relaxed whitespace-pre-wrap"
                      >
                        {msg.content}
                      </div>
                    ) : (
                      <div
                        style={
                          msg.error
                            ? undefined
                            : {
                                backgroundColor: 'var(--omara-omnibox)',
                                borderColor: 'var(--omara-border)',
                              }
                        }
                        className={`w-full rounded-xl px-3 py-2.5 text-xs border ${
                          msg.error
                            ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                            : ''
                        }`}
                      >
                        {msg.content ? (
                          <FormattedAssistantText content={msg.content} />
                        ) : (
                          <div className="flex items-center gap-1.5 py-1 opacity-50">
                            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse [animation-delay:150ms]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse [animation-delay:300ms]" />
                          </div>
                        )}

                        {msg.content && !msg.error && !streaming && (
                          <div
                            style={{ borderColor: 'var(--omara-border)' }}
                            className="mt-2 pt-1.5 border-t flex items-center gap-2.5"
                          >
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.content)}
                              style={{ color: 'var(--omara-toolbar-muted)' }}
                              className="inline-flex items-center gap-1 text-[11px] hover:opacity-100 opacity-80 cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onSaveToWord(
                                  hasWebPage && activeWebData?.title
                                    ? `Notes - ${activeWebData.title}`
                                    : 'AI Assistant Notes',
                                  msg.content
                                )
                              }
                              style={{ color: 'var(--omara-accent-text)' }}
                              className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline cursor-pointer"
                            >
                              <FileText className="w-3 h-3" />
                              <span>Save to Word</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
              <div ref={scrollEndRef} />
            </div>

            {/* Composer styled identically to Omara's Omnibox */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendMessage();
              }}
              style={{
                backgroundColor: 'var(--omara-toolbar)',
                borderColor: 'var(--omara-border)',
              }}
              className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t shrink-0"
            >
              <div className="flex items-end gap-2 rounded-lg omara-omnibox px-2.5 py-2 transition-all">
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendMessage();
                    }
                  }}
                  placeholder={
                    hasWebPage && usePageContext
                      ? 'Ask about this page...'
                      : 'Ask Gemini anything...'
                  }
                  style={{ color: 'var(--omara-toolbar-text)' }}
                  className="flex-1 min-w-0 max-h-28 resize-none bg-transparent text-xs placeholder:opacity-55 focus:outline-none leading-relaxed"
                />
                {streaming ? (
                  <button
                    type="button"
                    onClick={stopStreaming}
                    title="Stop generating"
                    aria-label="Stop generating"
                    className="p-1.5 rounded-md bg-neutral-800 dark:bg-neutral-200 text-white dark:text-neutral-900 hover:opacity-90 cursor-pointer shrink-0"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!draft.trim()}
                    title="Send message"
                    aria-label="Send message"
                    style={{
                      backgroundColor: 'var(--omara-accent)',
                      color: 'var(--omara-accent-fg)',
                    }}
                    className="p-1.5 rounded-md disabled:opacity-35 hover:opacity-95 transition-opacity cursor-pointer disabled:cursor-default shrink-0"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </form>
          </div>
        ) : (
          /* External Web AI Mode (Copilot, Claude, ChatGPT, Perplexity, Duck.ai, Custom URL) */
          <div className="flex-1 min-h-0 flex flex-col">
            <div
              style={{
                backgroundColor: 'var(--omara-omnibox)',
                borderColor: 'var(--omara-border)',
              }}
              className="px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0"
            >
              <span
                className="text-[11px] truncate"
                style={{ color: 'var(--omara-toolbar-muted)' }}
              >
                {activeProvider.subtitle}
              </span>
              {activeProvider.url && (
                <button
                  type="button"
                  onClick={() => onOpenUrlInTab(activeProvider.url!)}
                  style={{
                    backgroundColor: 'var(--omara-accent)',
                    color: 'var(--omara-accent-fg)',
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold hover:opacity-95 transition-opacity cursor-pointer shrink-0"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open in Tab</span>
                </button>
              )}
            </div>

            <div className="relative flex-1 min-h-0 bg-white dark:bg-[#1a1a1a]">
              {activeProvider.url && (
                <iframe
                  key={`${activeProvider.id}-${iframeKey}`}
                  src={activeProvider.url}
                  title={`${activeProvider.name} AI Side Panel`}
                  referrerPolicy="no-referrer"
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                  className="w-full h-full border-0 bg-white"
                />
              )}
            </div>

            <div
              style={{
                backgroundColor: 'var(--omara-toolbar)',
                borderColor: 'var(--omara-border)',
              }}
              className="px-3 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] border-t flex items-center justify-between gap-2 shrink-0"
            >
              <p
                className="text-[11px] leading-snug"
                style={{ color: 'var(--omara-toolbar-muted)' }}
              >
                If {activeProvider.name} restricts embedding, open it in a tab or chat live with Gemini here.
              </p>
              <button
                type="button"
                onClick={() => onSelectProvider('gemini')}
                style={{ color: 'var(--omara-accent-text)' }}
                className="text-[11px] font-semibold whitespace-nowrap hover:underline cursor-pointer shrink-0"
              >
                Use Gemini
              </button>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
