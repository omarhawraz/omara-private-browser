import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  History,
  KeyRound,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BrowserTab, ClosedTabRecord, HistoryEntry } from '../types/browser';

interface TabSearchPopoverProps {
  tabs: BrowserTab[];
  activeTabId: string;
  closedTabs: ClosedTabRecord[];
  recentHistory: HistoryEntry[];
  anchorBottom?: boolean;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onReopenClosedTab: (record: ClosedTabRecord) => void;
  onOpenUrl: (url: string) => void;
  onNewTab: () => void;
  onClose: () => void;
}

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

function getTabMiniIcon(kind: BrowserTab['kind']) {
  if (kind === 'sheets') {
    return <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />;
  }
  if (kind === 'docs') {
    return <FileText className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />;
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
    return <History className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />;
  }
  if (kind === 'downloads') {
    return <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />;
  }
  if (kind === 'search') {
    return <Search className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 shrink-0" />;
  }
  return <Globe className="w-3.5 h-3.5 text-neutral-400 shrink-0" />;
}

function cleanDisplayUrl(url: string): string {
  if (url === 'omara://newtab') return 'New Tab';
  if (url.startsWith('omara://search?q=')) {
    try {
      return `Search · ${decodeURIComponent(url.replace('omara://search?q=', ''))}`;
    } catch {
      return 'Private Search';
    }
  }
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

export default function TabSearchPopover({
  tabs,
  activeTabId,
  closedTabs,
  recentHistory,
  anchorBottom = false,
  onSelectTab,
  onCloseTab,
  onReopenClosedTab,
  onOpenUrl,
  onNewTab,
  onClose,
}: TabSearchPopoverProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const q = query.trim().toLowerCase();

  const filteredOpenTabs = useMemo(() => {
    if (!q) return tabs;
    return tabs.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.url.toLowerCase().includes(q) ||
        cleanDisplayUrl(t.url).toLowerCase().includes(q)
    );
  }, [tabs, q]);

  const filteredClosedTabs = useMemo(() => {
    if (!q) return closedTabs.slice(0, 6);
    return closedTabs
      .filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.url.toLowerCase().includes(q) ||
          cleanDisplayUrl(c.url).toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [closedTabs, q]);

  const filteredRecent = useMemo(() => {
    const openUrls = new Set(tabs.map((t) => t.url));
    const closedUrls = new Set(closedTabs.map((c) => c.url));
    const uniqueRecent = recentHistory.filter(
      (h) => !openUrls.has(h.url) && !closedUrls.has(h.url)
    );
    if (!q) return uniqueRecent.slice(0, 6);
    return uniqueRecent
      .filter(
        (h) =>
          h.title.toLowerCase().includes(q) ||
          h.url.toLowerCase().includes(q) ||
          h.host.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [recentHistory, tabs, closedTabs, q]);

  const noResults =
    filteredOpenTabs.length === 0 &&
    filteredClosedTabs.length === 0 &&
    filteredRecent.length === 0;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-label="Search open and recent tabs"
      className={`absolute left-2 ${
        anchorBottom ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
      } z-50 w-84 max-w-[calc(100vw-16px)] max-h-[72dvh] flex flex-col bg-white dark:bg-[#2b2b2b] border border-neutral-200 dark:border-[#3d3d3d] rounded-xl shadow-2xl overflow-hidden text-neutral-900 dark:text-neutral-100 select-none`}
    >
      {/* Search Input Bar */}
      <div className="p-2.5 border-b border-neutral-200 dark:border-[#3a3a3a] flex items-center gap-2">
        <Search className="w-4 h-4 text-neutral-400 shrink-0 ml-1" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              onClose();
            } else if (e.key === 'Enter') {
              if (filteredOpenTabs.length > 0) {
                onSelectTab(filteredOpenTabs[0].id);
                onClose();
              } else if (filteredClosedTabs.length > 0) {
                onReopenClosedTab(filteredClosedTabs[0]);
                onClose();
              } else if (filteredRecent.length > 0) {
                onOpenUrl(filteredRecent[0].url);
                onClose();
              } else if (query.trim()) {
                onOpenUrl(query.trim());
                onClose();
              }
            }
          }}
          placeholder="Search open & recent tabs..."
          aria-label="Search open and recent tabs"
          className="flex-1 min-w-0 bg-transparent text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none py-1"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="p-1 rounded-md text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Results List */}
      <div className="flex-1 overflow-y-auto p-1.5 space-y-3">
        {/* Open Tabs */}
        {filteredOpenTabs.length > 0 && (
          <div>
            <div className="px-2.5 py-1 flex items-center justify-between text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
              <span>Open tabs ({filteredOpenTabs.length})</span>
              <button
                type="button"
                onClick={() => {
                  onNewTab();
                  onClose();
                }}
                className="inline-flex items-center gap-1 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>New</span>
              </button>
            </div>
            <div className="space-y-0.5">
              {filteredOpenTabs.map((tab) => {
                const isActive = tab.id === activeTabId;
                return (
                  <div
                    key={tab.id}
                    onClick={() => {
                      onSelectTab(tab.id);
                      onClose();
                    }}
                    className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-lg cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-black/6 dark:bg-white/10 font-medium'
                        : 'hover:bg-black/5 dark:hover:bg-white/6'
                    }`}
                  >
                    {getTabMiniIcon(tab.kind)}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-neutral-900 dark:text-neutral-100 truncate">
                        {tab.title}
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                        {cleanDisplayUrl(tab.url)}
                      </div>
                    </div>
                    {isActive && (
                      <span
                        className="text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0"
                        style={{
                          backgroundColor: 'var(--omara-accent-soft)',
                          color: 'var(--omara-accent-text)',
                        }}
                      >
                        Current
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCloseTab(tab.id);
                      }}
                      aria-label={`Close ${tab.title}`}
                      className="p-1 rounded-md text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-100 hover:bg-black/8 dark:hover:bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Recently Closed Tabs */}
        {filteredClosedTabs.length > 0 && (
          <div>
            <div className="px-2.5 py-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
              Recently closed
            </div>
            <div className="space-y-0.5">
              {filteredClosedTabs.map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => {
                    onReopenClosedTab(rec);
                    onClose();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/6 transition-colors cursor-pointer text-left"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-neutral-900 dark:text-neutral-100 truncate">
                      {rec.title}
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                      {cleanDisplayUrl(rec.url)}
                    </div>
                  </div>
                  <span className="text-[10px] text-neutral-400 shrink-0">
                    {formatRelativeTime(rec.closedAt)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Recent Searches & Visited Pages */}
        {filteredRecent.length > 0 && (
          <div>
            <div className="px-2.5 py-1 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
              Recent searches &amp; visits
            </div>
            <div className="space-y-0.5">
              {filteredRecent.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onOpenUrl(item.url);
                    onClose();
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/6 transition-colors cursor-pointer text-left"
                >
                  {item.kind === 'search' ? (
                    <Search className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-neutral-900 dark:text-neutral-100 truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                      {cleanDisplayUrl(item.url)}
                    </div>
                  </div>
                  <span className="text-[10px] text-neutral-400 shrink-0">
                    {formatRelativeTime(item.visitedAt)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {noResults && (
          <div className="px-3 py-6 text-center">
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              No matching tabs found.
            </p>
            {query.trim() && (
              <button
                type="button"
                onClick={() => {
                  onOpenUrl(query.trim());
                  onClose();
                }}
                style={{
                  backgroundColor: 'var(--omara-accent)',
                  color: 'var(--omara-accent-fg)',
                }}
                className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search web for &ldquo;{query.trim()}&rdquo;</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
