import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Bot,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  FileText,
  Globe,
  KeyRound,
  Plus,
  RefreshCw,
  RotateCw,
  Settings2,
  ShieldCheck,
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
  badge: string;
  accentBg: string;
  accentText: string;
  mode: 'assistant' | 'web';
  url?: string;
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
    mode: 'web',
    url: 'https://duck.ai',
    shortMark: 'Du',
  },
  {
    id: 'assistant',
    name: 'Page AI',
    subtitle: 'Reads open tab · Local Ollama or API key',
    badge: 'On-Page',
    accentBg: 'bg-amber-500/15',
    accentText: 'text-amber-700 dark:text-amber-300',
    mode: 'assistant',
    shortMark: 'AI',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    subtitle: 'gemini.google.com',
    badge: 'Web',
    accentBg: 'bg-sky-500/15',
    accentText: 'text-sky-700 dark:text-sky-300',
    mode: 'web',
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
    mode: 'web',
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
    mode: 'web',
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
    mode: 'web',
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
    mode: 'web',
    url: 'https://chat.deepseek.com',
    shortMark: 'DS',
  },
];

type AssistantEngineMode = 'ollama' | 'gemini-key' | 'openai-key' | 'server';

interface LocalAiSettings {
  engine: AssistantEngineMode;
  ollamaUrl: string;
  ollamaModel: string;
  geminiApiKey: string;
  geminiModel: string;
  openaiBaseUrl: string;
  openaiApiKey: string;
  openaiModel: string;
}

const DEFAULT_AI_SETTINGS: LocalAiSettings = {
  engine: 'ollama',
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  openaiBaseUrl: 'https://api.openai.com/v1',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
};

const AI_SETTINGS_STORAGE_KEY = 'omara_local_ai_settings_v2';
const AI_WIDTH_STORAGE_KEY = 'omara_ai_panel_width_v1';

function loadAiSettings(): LocalAiSettings {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_AI_SETTINGS;
    return { ...DEFAULT_AI_SETTINGS, ...(JSON.parse(raw) as Partial<LocalAiSettings>) };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

function saveAiSettings(settings: LocalAiSettings): void {
  try {
    localStorage.setItem(AI_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

interface AiSidePanelProps {
  selectedProviderId: string;
  customProviders: CustomAiProvider[];
  activeTabTitle: string;
  activeTabUrl: string;
  activeWebData: WebPageData | null;
  pendingPrompt?: { text: string; nonce: number } | null;
  framed?: boolean;
  onSelectProvider: (id: string) => void;
  onAddCustomProvider: (provider: CustomAiProvider) => void;
  onRemoveCustomProvider: (id: string) => void;
  onOpenUrlInTab: (url: string) => void;
  onSaveToWord: (title: string, content: string) => void;
  onExtractActivePageText?: () => Promise<{ title: string; url: string; text: string } | null>;
  onNotify: (message: string) => void;
  onClose: () => void;
}

function buildFallbackPageExcerpt(webData: WebPageData | null): string {
  if (!webData) return '';
  const parts: string[] = [];
  if (webData.description) parts.push(webData.description);
  for (const blk of webData.blocks) {
    if (parts.join('\n').length > 9_000) break;
    if (blk.text) parts.push(blk.text);
    else if (blk.items?.length) parts.push(blk.items.map((i) => `- ${i}`).join('\n'));
  }
  return parts.join('\n\n').slice(0, 9_500);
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
          className="px-1.5 py-0.5 rounded font-mono text-[11px]"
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
          className="font-semibold text-neutral-900 dark:text-neutral-50 mt-2.5 mb-1 text-[13px]"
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
  pendingPrompt,
  framed = true,
  onSelectProvider,
  onAddCustomProvider,
  onRemoveCustomProvider,
  onOpenUrlInTab,
  onSaveToWord,
  onExtractActivePageText,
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

  const [aiSettings, setAiSettings] = useState<LocalAiSettings>(() => loadAiSettings());
  const [showEngineSettings, setShowEngineSettings] = useState(false);
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [checkingOllama, setCheckingOllama] = useState(false);

  const [showAddCustom, setShowAddCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customFormError, setCustomFormError] = useState<string | null>(null);

  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [usePageContext, setUsePageContext] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<Record<string, number>>({});
  const [providerUrlOverrides, setProviderUrlOverrides] = useState<Record<string, string>>({});
  const [mountedWebProviders, setMountedWebProviders] = useState<string[]>(() =>
    selectedProviderId && selectedProviderId !== 'assistant' ? [selectedProviderId] : ['duckai']
  );

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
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
        mode: 'web',
        url: cp.url,
        shortMark: cp.name.slice(0, 2).toUpperCase(),
      };
    });
    return [...BUILT_IN_AI_PROVIDERS, ...customMapped];
  }, [customProviders]);

  const activeProvider = useMemo(() => {
    const found = allProviders.find((p) => p.id === selectedProviderId);
    if (found) return found;
    return isDesktopApp ? BUILT_IN_AI_PROVIDERS[0] : BUILT_IN_AI_PROVIDERS[1];
  }, [allProviders, selectedProviderId, isDesktopApp]);

  useEffect(() => {
    if (activeProvider.mode === 'web') {
      setMountedWebProviders((prev) =>
        prev.includes(activeProvider.id) ? prev : [...prev, activeProvider.id]
      );
    }
  }, [activeProvider.id, activeProvider.mode]);

  useEffect(() => {
    if (!pendingPrompt?.text || pendingPrompt.nonce === lastHandledPromptNonceRef.current) return;
    lastHandledPromptNonceRef.current = pendingPrompt.nonce;
    const text = pendingPrompt.text.trim();
    if (!text) return;

    if (activeProvider.mode === 'assistant') {
      setDraft(text);
    } else if (activeProvider.id === 'duckai' && isDesktopApp) {
      setProviderUrlOverrides((prev) => ({
        ...prev,
        duckai: `https://duckduckgo.com/?q=${encodeURIComponent(text)}&ia=chat&duckai=1`,
      }));
      setReloadNonce((prev) => ({
        ...prev,
        duckai: (prev.duckai || 0) + 1,
      }));
    } else {
      navigator.clipboard?.writeText(text).catch(() => {});
      onNotify(`Prompt copied for ${activeProvider.name}: "${text.slice(0, 48)}"`);
    }
  }, [pendingPrompt, activeProvider.id, activeProvider.mode, activeProvider.name, isDesktopApp, onNotify]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  // Drag-to-resize panel width smoothly
  const startResize = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setResizing(true);
      const startX = e.clientX;
      const startWidth = panelWidth;

      const onMove = (moveEvent: MouseEvent) => {
        const delta = startX - moveEvent.clientX;
        const next = Math.min(680, Math.max(340, startWidth + delta));
        setPanelWidth(next);
      };

      const onUp = () => {
        setResizing(false);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        setPanelWidth((curr) => {
          try {
            localStorage.setItem(AI_WIDTH_STORAGE_KEY, String(curr));
          } catch {
            // ignore
          }
          return curr;
        });
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [panelWidth]
  );

  const updateAiSettings = (patch: Partial<LocalAiSettings>) => {
    setAiSettings((prev) => {
      const next = { ...prev, ...patch };
      saveAiSettings(next);
      return next;
    });
  };

  const detectOllamaModels = async () => {
    setCheckingOllama(true);
    try {
      const base = aiSettings.ollamaUrl.replace(/\/+$/, '');
      const resp = await fetch(`${base}/api/tags`);
      if (!resp.ok) throw new Error('Ollama not reachable');
      const data = (await resp.json()) as { models?: { name: string }[] };
      const names = (data.models || []).map((m) => m.name);
      setOllamaModels(names);
      if (names.length > 0 && !names.includes(aiSettings.ollamaModel)) {
        updateAiSettings({ ollamaModel: names[0] });
      }
      onNotify(
        names.length > 0
          ? `Found ${names.length} local Ollama model(s).`
          : 'Ollama is running, but no models are installed yet.'
      );
    } catch {
      setOllamaModels([]);
      onNotify('Could not reach local Ollama at ' + aiSettings.ollamaUrl);
    } finally {
      setCheckingOllama(false);
    }
  };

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
    const placeholder: AiChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
    };

    const historyForModel = [...messages, userMsg].slice(-8);
    setMessages((prev) => [...prev, userMsg, placeholder]);
    if (!promptOverride) setDraft('');
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    // Extract live page text from the open Chromium webview (or fallback webData)
    let pageContextBlock = '';
    if (usePageContext && activeTabUrl.startsWith('http')) {
      try {
        const livePage = onExtractActivePageText ? await onExtractActivePageText() : null;
        if (livePage && livePage.text) {
          pageContextBlock = `Currently open webpage:\nTitle: ${livePage.title}\nURL: ${livePage.url}\n\nContent excerpt:\n${livePage.text.slice(0, 10_000)}`;
        } else if (activeWebData) {
          pageContextBlock = `Currently open webpage:\nTitle: ${activeTabTitle}\nURL: ${activeTabUrl}\n\nContent excerpt:\n${buildFallbackPageExcerpt(activeWebData)}`;
        }
      } catch {
        // Proceed without page context if extraction fails
      }
    }

    const systemPrompt =
      'You are Omara Page AI, a calm, concise, privacy-first browser assistant. Answer clearly in plain language with short headings or bullet points when helpful.' +
      (pageContextBlock ? `\n\n${pageContextBlock}` : '');

    const setAssistantContent = (content: string, error = false) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, content, error } : m))
      );
    };

    try {
      if (aiSettings.engine === 'ollama') {
        const base = aiSettings.ollamaUrl.replace(/\/+$/, '');
        const resp = await fetch(`${base}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model: aiSettings.ollamaModel || 'llama3.2',
            stream: true,
            messages: [
              { role: 'system', content: systemPrompt },
              ...historyForModel.map((m) => ({ role: m.role, content: m.content })),
            ],
          }),
        });

        if (!resp.ok || !resp.body) {
          throw new Error(
            `Local Ollama wasn't found at ${base}. Start Ollama on your computer, switch to Duck.ai (free & zero-login), or add your own Gemini/OpenAI API key in settings.`
          );
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let acc = '';
        let buffer = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const parsed = JSON.parse(line) as { message?: { content?: string } };
              if (parsed.message?.content) {
                acc += parsed.message.content;
                setAssistantContent(acc);
              }
            } catch {
              // ignore partial line
            }
          }
        }
        if (!acc) setAssistantContent('No response received from Ollama.', true);
      } else if (aiSettings.engine === 'gemini-key') {
        const key = aiSettings.geminiApiKey.trim();
        if (!key) {
          throw new Error(
            'Add your Gemini API key in the Page AI settings (gear icon above), or switch to Duck.ai for instant zero-login private chat.'
          );
        }
        const model = aiSettings.geminiModel.trim() || 'gemini-2.5-flash';
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            model
          )}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: historyForModel.map((m) => ({
                role: m.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: m.content }],
              })),
            }),
          }
        );
        const payload = (await resp.json()) as {
          error?: { message?: string };
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        if (!resp.ok || payload.error) {
          throw new Error(payload.error?.message || 'Gemini API request failed.');
        }
        const reply =
          payload.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ||
          'No response returned.';
        setAssistantContent(reply);
      } else if (aiSettings.engine === 'openai-key') {
        const key = aiSettings.openaiApiKey.trim();
        if (!key) {
          throw new Error(
            'Add your OpenAI-compatible API key in Page AI settings, or switch to Duck.ai for instant zero-login chat.'
          );
        }
        const base = aiSettings.openaiBaseUrl.replace(/\/+$/, '');
        const resp = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            model: aiSettings.openaiModel || 'gpt-4o-mini',
            messages: [
              { role: 'system', content: systemPrompt },
              ...historyForModel.map((m) => ({ role: m.role, content: m.content })),
            ],
          }),
        });
        const payload = (await resp.json()) as {
          error?: { message?: string };
          choices?: { message?: { content?: string } }[];
        };
        if (!resp.ok || payload.error) {
          throw new Error(payload.error?.message || 'OpenAI-compatible request failed.');
        }
        const reply = payload.choices?.[0]?.message?.content || 'No response returned.';
        setAssistantContent(reply);
      } else {
        // Fallback for local Express dev mode
        const resp = await fetch('/api/ai/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            messages: historyForModel.map((m) => ({ role: m.role, content: m.content })),
            pageContext: pageContextBlock
              ? { title: activeTabTitle, url: activeTabUrl, content: pageContextBlock }
              : undefined,
          }),
        });
        if (!resp.ok || !resp.body) {
          throw new Error('Local server AI endpoint is unavailable. Use Local Ollama, your own API key, or Duck.ai.');
        }
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let acc = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          acc += decoder.decode(value, { stream: true });
          setAssistantContent(acc);
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setAssistantContent('Stopped.');
      } else {
        setAssistantContent(
          err instanceof Error ? err.message : 'Unable to reach AI engine.',
          true
        );
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  const handleAddCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customName.trim();
    let url = customUrl.trim();
    if (!name) {
      setCustomFormError('Please enter a name for this AI tool.');
      return;
    }
    if (!url) {
      setCustomFormError('Please enter a website address.');
      return;
    }
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    try {
      new URL(url);
    } catch {
      setCustomFormError('That does not look like a valid web address.');
      return;
    }
    const id = `custom-${Date.now()}`;
    onAddCustomProvider({ id, name, url });
    onSelectProvider(id);
    setCustomName('');
    setCustomUrl('');
    setCustomFormError(null);
    setShowAddCustom(false);
  };

  const isWebPageOpen = activeTabUrl.startsWith('http');

  return (
    <aside
      aria-label="Omara AI Studio Side Panel"
      style={{
        width: `${panelWidth}px`,
        backgroundColor: 'var(--omara-ntp-surface)',
        borderColor: 'var(--omara-border)',
      }}
      className={`omara-drawer-enter-right relative shrink-0 flex flex-col min-h-0 max-w-[92vw] overflow-hidden ${
        framed
          ? 'rounded-2xl border shadow-sm'
          : 'border-l'
      }`}
    >
      {/* Smooth Left Drag Resize Handle */}
      <div
        onMouseDown={startResize}
        title="Drag to resize AI panel"
        className={`hidden md:block absolute left-0 top-0 bottom-0 w-1.5 cursor-col-resize z-30 transition-colors ${
          resizing ? 'bg-amber-500/60' : 'hover:bg-amber-500/35'
        }`}
      />

      {/* Sleek Studio Header */}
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
                <span className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                  Omara AI
                </span>
                <span
                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${activeProvider.accentBg} ${activeProvider.accentText}`}
                >
                  {activeProvider.badge}
                </span>
              </div>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                {activeProvider.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            {activeProvider.mode === 'assistant' ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowEngineSettings((v) => !v)}
                  title="AI Engine Settings (Local Ollama / API Key)"
                  aria-label="AI Engine Settings"
                  className={`p-1.5 rounded-lg omara-chrome-btn cursor-pointer ${
                    showEngineSettings ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300' : ''
                  }`}
                >
                  <Settings2 className="w-3.5 h-3.5" />
                </button>
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      stopStreaming();
                      setMessages([]);
                    }}
                    title="Clear conversation"
                    aria-label="Clear conversation"
                    className="p-1.5 rounded-lg omara-chrome-btn cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            ) : (
              <>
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
                {activeProvider.url && (
                  <button
                    type="button"
                    onClick={() => onOpenUrlInTab(activeProvider.url!)}
                    title={`Open ${activeProvider.name} in full tab`}
                    aria-label={`Open ${activeProvider.name} in full tab`}
                    className="p-1.5 rounded-lg omara-chrome-btn cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}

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
                    <ShieldCheck className="w-3 h-3" />
                  ) : provider.id === 'assistant' ? (
                    <Bot className="w-3 h-3" />
                  ) : (
                    <Globe className="w-3 h-3 opacity-75" />
                  )}
                  <span>{provider.name}</span>
                </button>
                {isCustom && (
                  <button
                    type="button"
                    onClick={() => onRemoveCustomProvider(provider.id)}
                    title={`Remove ${provider.name}`}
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
            style={{
              backgroundColor: 'var(--omara-omnibox)',
              color: 'var(--omara-toolbar-muted)',
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium cursor-pointer shrink-0 hover:opacity-90"
            title="Add custom AI website"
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
            className="omara-popover-enter rounded-xl border p-2.5 space-y-2 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-neutral-800 dark:text-neutral-100">
                Add any AI tool
              </span>
              <button
                type="button"
                onClick={() => setShowAddCustom(false)}
                className="text-neutral-400 hover:text-neutral-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Name (e.g. Mistral)"
                className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent text-xs outline-none"
              />
              <input
                type="text"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://chat.mistral.ai"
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
            .filter((p) => p.mode === 'web' && p.url && mountedWebProviders.includes(p.id))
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

        {/* Web Preview Mode Fallback for Web AI Providers */}
        {!isDesktopApp && activeProvider.mode === 'web' && (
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
            {activeProvider.url && (
              <button
                type="button"
                onClick={() => onOpenUrlInTab(activeProvider.url!)}
                style={{
                  backgroundColor: 'var(--omara-accent)',
                  color: 'var(--omara-accent-fg)',
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open {activeProvider.name} in Tab
              </button>
            )}
          </div>
        )}

        {/* Built-in Private Page Assistant Mode (Local Ollama / BYOK / Page Reader) */}
        {activeProvider.mode === 'assistant' && (
          <div className="flex-1 min-h-0 flex flex-col">
            {/* Engine Settings Drawer */}
            {showEngineSettings && (
              <div
                style={{
                  backgroundColor: 'var(--omara-toolbar)',
                  borderColor: 'var(--omara-border)',
                }}
                className="omara-popover-enter p-3 border-b space-y-2.5 text-xs shrink-0"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5" />
                    Private AI Engine
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowEngineSettings(false)}
                    className="text-neutral-400 hover:text-neutral-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'ollama', label: 'Local Ollama' },
                      { id: 'gemini-key', label: 'Gemini Key' },
                      { id: 'openai-key', label: 'OpenAI Key' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateAiSettings({ engine: opt.id })}
                      style={
                        aiSettings.engine === opt.id
                          ? {
                              backgroundColor: 'var(--omara-accent)',
                              color: 'var(--omara-accent-fg)',
                            }
                          : { backgroundColor: 'var(--omara-omnibox)' }
                      }
                      className="py-1.5 px-2 rounded-lg text-[11px] font-medium cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {aiSettings.engine === 'ollama' && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      100% offline on your own computer—zero data ever leaves your device.
                    </p>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={aiSettings.ollamaUrl}
                        onChange={(e) => updateAiSettings({ ollamaUrl: e.target.value })}
                        placeholder="http://localhost:11434"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={detectOllamaModels}
                        disabled={checkingOllama}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-[11px] font-medium cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${checkingOllama ? 'animate-spin' : ''}`} />
                        Scan
                      </button>
                    </div>
                    {ollamaModels.length > 0 ? (
                      <select
                        value={aiSettings.ollamaModel}
                        onChange={(e) => updateAiSettings({ ollamaModel: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs outline-none"
                      >
                        {ollamaModels.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={aiSettings.ollamaModel}
                        onChange={(e) => updateAiSettings({ ollamaModel: e.target.value })}
                        placeholder="Model (e.g. llama3.2, qwen2.5, gemma3)"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent text-xs outline-none"
                      />
                    )}
                  </div>
                )}

                {aiSettings.engine === 'gemini-key' && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
                      <KeyRound className="w-3 h-3" /> Stored locally on this computer only.
                    </p>
                    <input
                      type="password"
                      value={aiSettings.geminiApiKey}
                      onChange={(e) => updateAiSettings({ geminiApiKey: e.target.value })}
                      placeholder="Paste your Gemini API key (AIza...)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent text-xs outline-none"
                    />
                    <input
                      type="text"
                      value={aiSettings.geminiModel}
                      onChange={(e) => updateAiSettings({ geminiModel: e.target.value })}
                      placeholder="gemini-2.5-flash"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent text-xs outline-none"
                    />
                  </div>
                )}

                {aiSettings.engine === 'openai-key' && (
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      value={aiSettings.openaiBaseUrl}
                      onChange={(e) => updateAiSettings({ openaiBaseUrl: e.target.value })}
                      placeholder="https://api.openai.com/v1"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent text-xs outline-none"
                    />
                    <input
                      type="password"
                      value={aiSettings.openaiApiKey}
                      onChange={(e) => updateAiSettings({ openaiApiKey: e.target.value })}
                      placeholder="Paste your API key (sk-...)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent text-xs outline-none"
                    />
                    <input
                      type="text"
                      value={aiSettings.openaiModel}
                      onChange={(e) => updateAiSettings({ openaiModel: e.target.value })}
                      placeholder="gpt-4o-mini"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-transparent text-xs outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Active Page Context Bar */}
            {isWebPageOpen && (
              <div
                style={{ borderColor: 'var(--omara-border)' }}
                className="px-3 py-2 border-b flex items-center justify-between gap-2 text-[11px] bg-amber-500/5 shrink-0"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <Globe className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="truncate font-medium text-neutral-700 dark:text-neutral-200">
                    {activeTabTitle || activeTabUrl}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setUsePageContext((v) => !v)}
                  className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold cursor-pointer shrink-0 ${
                    usePageContext
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-stone-200 dark:bg-stone-800 text-stone-500'
                  }`}
                >
                  {usePageContext ? 'Reading page' : 'Page off'}
                </button>
              </div>
            )}

            {/* Chat Feed */}
            <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
              {messages.length === 0 ? (
                <div className="py-5 space-y-4">
                  <div className="text-center space-y-1.5">
                    <div
                      style={{
                        backgroundColor: 'var(--omara-accent-soft)',
                        color: 'var(--omara-accent-text)',
                      }}
                      className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center"
                    >
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Private Page Assistant
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-[270px] mx-auto leading-relaxed">
                      Runs on your local Ollama model or your own API key—or switch to{' '}
                      <button
                        type="button"
                        onClick={() => onSelectProvider('duckai')}
                        className="underline font-semibold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                      >
                        Duck.ai
                      </button>{' '}
                      for instant free zero-login chat.
                    </p>
                  </div>

                  {/* Quick 1-click actions */}
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      {
                        label: 'Summarize page',
                        prompt: 'Give me a clear, concise summary of this webpage in 5 bullet points.',
                      },
                      {
                        label: 'Explain simply',
                        prompt: 'Explain what this page is about in simple, everyday language.',
                      },
                      {
                        label: 'Key takeaways',
                        prompt: 'What are the most important facts, dates, or takeaways on this page?',
                      },
                      {
                        label: 'Draft notes',
                        prompt: 'Turn this page into clean, structured study notes I can save to Word.',
                      },
                    ].map((action) => (
                      <button
                        key={action.label}
                        type="button"
                        onClick={() => void handleSendMessage(action.prompt)}
                        style={{
                          backgroundColor: 'var(--omara-omnibox)',
                          borderColor: 'var(--omara-border)',
                        }}
                        className="text-left p-2.5 rounded-xl border text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:shadow-xs cursor-pointer"
                      >
                        {action.label}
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
                    <div
                      style={
                        msg.role === 'user'
                          ? {
                              backgroundColor: 'var(--omara-accent)',
                              color: 'var(--omara-accent-fg)',
                            }
                          : {
                              backgroundColor: 'var(--omara-omnibox)',
                            }
                      }
                      className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-[12.5px] ${
                        msg.error
                          ? 'border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300'
                          : msg.role === 'assistant'
                            ? 'text-neutral-800 dark:text-neutral-100'
                            : ''
                      }`}
                    >
                      {msg.role === 'assistant' ? (
                        msg.content ? (
                          <FormattedAssistantText content={msg.content} />
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-neutral-400">
                            <Sparkles className="w-3.5 h-3.5 animate-pulse" /> Thinking…
                          </span>
                        )
                      ) : (
                        <p className="leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                      )}
                    </div>

                    {msg.role === 'assistant' && msg.content && !msg.error && (
                      <div className="flex items-center gap-2 mt-1 px-1">
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(msg.content);
                            setCopiedId(msg.id);
                            setTimeout(() => setCopiedId(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 text-[10.5px] text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSaveToWord(
                              activeTabTitle ? `AI Notes — ${activeTabTitle}` : 'Omara AI Notes',
                              msg.content
                            )
                          }
                          className="inline-flex items-center gap-1 text-[10.5px] text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 cursor-pointer"
                        >
                          <FileText className="w-3 h-3" />
                          <span>Save to Word</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
              <div ref={scrollEndRef} />
            </div>

            {/* Composer */}
            <div
              style={{ borderColor: 'var(--omara-border)' }}
              className="p-2.5 border-t shrink-0"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendMessage();
                }}
                style={{
                  backgroundColor: 'var(--omara-omnibox)',
                  borderColor: 'var(--omara-border)',
                }}
                className="flex items-end gap-1.5 rounded-2xl border px-3 py-2"
              >
                <textarea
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
                    isWebPageOpen && usePageContext
                      ? 'Ask about this page…'
                      : 'Ask Omara AI anything…'
                  }
                  className="flex-1 bg-transparent resize-none text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none max-h-28 py-1"
                />
                {streaming ? (
                  <button
                    type="button"
                    onClick={stopStreaming}
                    aria-label="Stop"
                    className="p-1.5 rounded-xl bg-red-500 text-white cursor-pointer shrink-0"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!draft.trim()}
                    aria-label="Send message"
                    style={{
                      backgroundColor: 'var(--omara-accent)',
                      color: 'var(--omara-accent-fg)',
                    }}
                    className="p-1.5 rounded-xl disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                )}
              </form>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
