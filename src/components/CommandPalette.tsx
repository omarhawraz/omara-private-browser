import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Download,
  FileSpreadsheet,
  FileText,
  Flame,
  Globe,
  History,
  Moon,
  Pin,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { BookmarkItem, BrowserTab, HistoryEntry, LocalFileRecord } from '../types/browser';

interface PaletteItem {
  id: string;
  section: 'Open Tabs' | 'Quick Actions' | 'Bookmarks' | 'Files' | 'Recent History';
  label: string;
  sublabel?: string;
  icon: React.ReactNode;
  shortcut?: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  tabs: BrowserTab[];
  activeTab: BrowserTab;
  bookmarks: BookmarkItem[];
  history: HistoryEntry[];
  files: LocalFileRecord[];
  darkMode: boolean;
  familySafe: boolean;
  onClose: () => void;
  onSwitchTab: (tabId: string) => void;
  onNavigate: (urlOrQuery: string) => void;
  onTogglePinActiveTab: () => void;
  onToggleMuteActiveTab: () => void;
  onToggleDarkMode: () => void;
  onToggleAiPanel: () => void;
  onToggleFamilySafe: () => void;
  onBurnSession: () => void;
  onNewSpreadsheet: () => void;
  onNewWordDoc: () => void;
  onImportBookmarks: () => void;
  onCheckForUpdates: () => void;
}

export default function CommandPalette({
  open,
  tabs,
  activeTab,
  bookmarks,
  history,
  files,
  darkMode,
  familySafe,
  onClose,
  onSwitchTab,
  onNavigate,
  onTogglePinActiveTab,
  onToggleMuteActiveTab,
  onToggleDarkMode,
  onToggleAiPanel,
  onToggleFamilySafe,
  onBurnSession,
  onNewSpreadsheet,
  onNewWordDoc,
  onImportBookmarks,
  onCheckForUpdates,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteItem[] = [];

    // Open tabs
    tabs.forEach((t) => {
      list.push({
        id: `tab-${t.id}`,
        section: 'Open Tabs',
        label: t.title || t.url,
        sublabel: t.pinned ? `Pinned · ${t.url}` : t.url,
        icon: t.pinned ? <Pin className="w-4 h-4 text-amber-500" /> : <Globe className="w-4 h-4" />,
        run: () => onSwitchTab(t.id),
      });
    });

    // Quick actions
    const actions: PaletteItem[] = [
      {
        id: 'act-ai',
        section: 'Quick Actions',
        label: 'Toggle Omara AI Side Panel',
        sublabel: 'Open Duck.ai, Gemini, ChatGPT, Claude, Perplexity, or DeepSeek',
        icon: <Sparkles className="w-4 h-4 text-amber-500" />,
        run: onToggleAiPanel,
      },
      {
        id: 'act-pin',
        section: 'Quick Actions',
        label: activeTab.pinned ? 'Unpin Current Tab' : 'Pin Current Tab',
        sublabel: activeTab.title,
        icon: <Pin className="w-4 h-4" />,
        run: onTogglePinActiveTab,
      },
      {
        id: 'act-mute',
        section: 'Quick Actions',
        label: activeTab.isMuted ? 'Unmute Current Tab Audio' : 'Mute Current Tab Audio',
        sublabel: activeTab.title,
        icon: activeTab.isMuted ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />,
        run: onToggleMuteActiveTab,
      },
      {
        id: 'act-theme',
        section: 'Quick Actions',
        label: darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        sublabel: 'Change browser appearance',
        icon: darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />,
        run: onToggleDarkMode,
      },
      {
        id: 'act-family',
        section: 'Quick Actions',
        label: familySafe ? 'Turn Off Family Safe Filter' : 'Turn On Family Safe Filter',
        sublabel: 'Block adult & gambling sites automatically',
        icon: <ShieldCheck className="w-4 h-4 text-emerald-500" />,
        run: onToggleFamilySafe,
      },
      {
        id: 'act-import',
        section: 'Quick Actions',
        label: 'Import Bookmarks (Chrome / Edge / Brave / Firefox)',
        sublabel: 'Load a standard HTML bookmarks file in 1 click',
        icon: <Upload className="w-4 h-4" />,
        run: onImportBookmarks,
      },
      {
        id: 'act-sheet',
        section: 'Quick Actions',
        label: 'New Excel Spreadsheet',
        sublabel: 'Create an offline .xlsx workbook in Excel Studio',
        icon: <FileSpreadsheet className="w-4 h-4 text-emerald-600" />,
        run: onNewSpreadsheet,
      },
      {
        id: 'act-word',
        section: 'Quick Actions',
        label: 'New Word Document',
        sublabel: 'Create an offline .docx file in Word Studio',
        icon: <FileText className="w-4 h-4 text-sky-600" />,
        run: onNewWordDoc,
      },
      {
        id: 'act-update',
        section: 'Quick Actions',
        label: 'Check for Omara Updates',
        sublabel: 'Check GitHub Releases for a newer installer',
        icon: <Download className="w-4 h-4" />,
        run: onCheckForUpdates,
      },
      {
        id: 'act-burn',
        section: 'Quick Actions',
        label: 'Burn Session (Clear All Tabs, Cookies & History)',
        sublabel: 'Instantly shred all browsing traces',
        icon: <Flame className="w-4 h-4 text-red-500" />,
        run: onBurnSession,
      },
    ];
    list.push(...actions);

    // Bookmarks
    bookmarks.forEach((bm) => {
      list.push({
        id: `bm-${bm.id}`,
        section: 'Bookmarks',
        label: bm.title,
        sublabel: bm.url,
        icon: <Bookmark className="w-4 h-4 text-amber-500" />,
        run: () => onNavigate(bm.url),
      });
    });

    // Local Excel / Word / PDF files
    files.slice(0, 8).forEach((f) => {
      const target =
        f.kind === 'spreadsheet'
          ? `omara://sheets/${f.id}`
          : f.kind === 'pdf'
            ? `omara://pdf/${f.id}`
            : `omara://docs/${f.id}`;
      list.push({
        id: `file-${f.id}`,
        section: 'Files',
        label: f.name,
        sublabel: `${f.extension.toUpperCase()} · ${f.sizeLabel}`,
        icon:
          f.kind === 'spreadsheet' ? (
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
          ) : (
            <FileText className="w-4 h-4 text-sky-600" />
          ),
        run: () => onNavigate(target),
      });
    });

    // Recent history
    history.slice(0, 8).forEach((h) => {
      list.push({
        id: `hist-${h.id}`,
        section: 'Recent History',
        label: h.title,
        sublabel: h.url,
        icon: <History className="w-4 h-4 opacity-70" />,
        run: () => onNavigate(h.url),
      });
    });

    if (!q) return list.slice(0, 14);

    const filtered = list.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.sublabel && item.sublabel.toLowerCase().includes(q)) ||
        item.section.toLowerCase().includes(q)
    );

    // Always offer direct private search or URL navigation as top fallback
    filtered.push({
      id: 'direct-search',
      section: 'Quick Actions',
      label: `Search privately or open "${query.trim()}"`,
      sublabel: 'Opens immediately in your current tab',
      icon: <Search className="w-4 h-4 text-amber-500" />,
      run: () => onNavigate(query.trim()),
    });

    return filtered.slice(0, 16);
  }, [
    query,
    tabs,
    activeTab,
    bookmarks,
    history,
    files,
    darkMode,
    familySafe,
    onSwitchTab,
    onNavigate,
    onTogglePinActiveTab,
    onToggleMuteActiveTab,
    onToggleDarkMode,
    onToggleAiPanel,
    onToggleFamilySafe,
    onBurnSession,
    onNewSpreadsheet,
    onNewWordDoc,
    onImportBookmarks,
    onCheckForUpdates,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[selectedIndex]) {
      e.preventDefault();
      const chosen = items[selectedIndex];
      onClose();
      chosen.run();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/35 backdrop-blur-[3px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          backgroundColor: 'var(--omara-ntp-surface)',
          borderColor: 'var(--omara-border)',
        }}
        className="omara-modal-enter w-full max-w-xl rounded-2xl border shadow-2xl overflow-hidden"
      >
        <div
          style={{ borderColor: 'var(--omara-border)' }}
          className="flex items-center gap-3 px-4 py-3 border-b"
        >
          <Search className="w-4 h-4 text-neutral-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Jump to a tab, bookmark, document, action, or search privately…"
            className="flex-1 bg-transparent text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none"
          />
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono rounded bg-stone-100 dark:bg-stone-800 text-stone-500">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Command Palette"
            className="p-1 rounded-lg omara-chrome-btn cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-0.5">
          {items.map((item, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => {
                  onClose();
                  item.run();
                }}
                style={
                  isSelected
                    ? { backgroundColor: 'var(--omara-accent-soft)' }
                    : undefined
                }
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left cursor-pointer"
              >
                <span className="shrink-0 text-neutral-600 dark:text-neutral-300">{item.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] font-medium text-neutral-900 dark:text-neutral-100 truncate">
                    {item.label}
                  </div>
                  {item.sublabel && (
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                      {item.sublabel}
                    </div>
                  )}
                </div>
                <span className="text-[10px] font-medium uppercase tracking-wider text-neutral-400 shrink-0">
                  {item.section}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
