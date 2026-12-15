import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Clock,
  ExternalLink,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  History,
  KeyRound,
  Pause,
  Play,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { BookmarkItem, ClosedTabRecord, HistoryEntry } from '../types/browser';

function formatClockTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function getDayGroupKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDayGroupLabel(ts: number): string {
  const target = new Date(ts);
  const now = new Date();
  const todayKey = getDayGroupKey(now.getTime());
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = getDayGroupKey(yesterday.getTime());
  const targetKey = getDayGroupKey(ts);

  const formattedDate = target.toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: target.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });

  if (targetKey === todayKey) return `Today · ${formattedDate}`;
  if (targetKey === yesterdayKey) return `Yesterday · ${formattedDate}`;
  return formattedDate;
}

function renderEntryIcon(entry: HistoryEntry) {
  if (entry.kind === 'search') {
    return <Search className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
  }
  if (entry.kind === 'internal') {
    if (entry.url.startsWith('omara://sheets')) {
      return <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    }
    if (entry.url.startsWith('omara://docs')) {
      return <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
    }
    if (entry.url.startsWith('omara://vault') || entry.url.startsWith('omara://pdf')) {
      return <FolderOpen className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
    }
    if (entry.url.startsWith('omara://passwords')) {
      return <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    }
    if (entry.url.startsWith('omara://shields')) {
      return <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    }
    return <Settings className="w-4 h-4 text-neutral-500 dark:text-neutral-400 shrink-0" />;
  }
  return <Globe className="w-4 h-4 text-neutral-500 dark:text-neutral-400 shrink-0" />;
}

interface HistoryViewProps {
  entries: HistoryEntry[];
  closedTabs: ClosedTabRecord[];
  bookmarks: BookmarkItem[];
  ephemeral: boolean;
  historyPaused: boolean;
  onToggleHistoryPaused: () => void;
  onOpenUrl: (url: string) => void;
  onOpenInNewTab: (url: string) => void;
  onReopenClosedTab: (record: ClosedTabRecord) => void;
  onToggleBookmark: (title: string, url: string) => void;
  onDeleteEntry: (id: string) => void;
  onDeleteDay: (dayKey: string) => void;
  onClearRange: (range: 'hour' | 'today' | 'all') => void;
}

type HistoryFilter = 'all' | 'web' | 'search' | 'internal' | 'frequent';

export default function HistoryView({
  entries,
  closedTabs,
  bookmarks,
  ephemeral,
  historyPaused,
  onToggleHistoryPaused,
  onOpenUrl,
  onOpenInNewTab,
  onReopenClosedTab,
  onToggleBookmark,
  onDeleteEntry,
  onDeleteDay,
  onClearRange,
}: HistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const bookmarkedUrls = useMemo(() => new Set(bookmarks.map((b) => b.url)), [bookmarks]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = entries.filter((item) => {
      if (filter === 'web' && item.kind !== 'web') return false;
      if (filter === 'search' && item.kind !== 'search') return false;
      if (filter === 'internal' && item.kind !== 'internal') return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        item.host.toLowerCase().includes(q)
      );
    });

    if (filter === 'frequent') {
      const byUrl = new Map<string, HistoryEntry>();
      base.forEach((item) => {
        const existing = byUrl.get(item.url);
        if (!existing) {
          byUrl.set(item.url, { ...item });
        } else {
          existing.visitCount += item.visitCount;
          if (item.visitedAt > existing.visitedAt) {
            existing.visitedAt = item.visitedAt;
            existing.title = item.title;
          }
        }
      });
      return Array.from(byUrl.values()).sort(
        (a, b) => b.visitCount - a.visitCount || b.visitedAt - a.visitedAt
      );
    }

    return [...base].sort((a, b) => b.visitedAt - a.visitedAt);
  }, [entries, filter, searchQuery]);

  const groupedByDay = useMemo(() => {
    const groups: { dayKey: string; label: string; items: HistoryEntry[] }[] = [];
    const map = new Map<string, { dayKey: string; label: string; items: HistoryEntry[] }>();
    filteredEntries.forEach((entry) => {
      const key = getDayGroupKey(entry.visitedAt);
      let group = map.get(key);
      if (!group) {
        group = { dayKey: key, label: formatDayGroupLabel(entry.visitedAt), items: [] };
        map.set(key, group);
        groups.push(group);
      }
      group.items.push(entry);
    });
    return groups;
  }, [filteredEntries]);

  const uniqueSitesCount = useMemo(() => {
    const hosts = new Set(entries.filter((e) => e.kind === 'web').map((e) => e.host));
    return hosts.size;
  }, [entries]);

  const todayCount = useMemo(() => {
    const todayKey = getDayGroupKey(Date.now());
    return entries.filter((e) => getDayGroupKey(e.visitedAt) === todayKey).length;
  }, [entries]);

  return (
    <div className="h-full overflow-y-auto bg-[#f7f7f7] dark:bg-[#1e1e1e] transition-colors">
      <div className="max-w-5xl mx-auto px-6 py-8 md:py-10">
        {/* Top Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
              Browsing History
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <span className="font-mono tabular-nums">{entries.length}</span>
              <span>saved visits</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{uniqueSitesCount}</span>
              <span>websites</span>
              <span aria-hidden="true">·</span>
              <span>Stored only on this device</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleHistoryPaused}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                historyPaused
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                  : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#262626] text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              {historyPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{historyPaused ? 'Resume History' : 'Pause History'}</span>
            </button>

            {entries.length > 0 && !confirmClearAll && (
              <div className="flex items-center gap-1 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-lg p-1">
                <button
                  type="button"
                  onClick={() => onClearRange('hour')}
                  className="px-2.5 py-1 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  Clear Last Hour
                </button>
                <button
                  type="button"
                  onClick={() => onClearRange('today')}
                  className="px-2.5 py-1 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  Clear Today
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear All</span>
                </button>
              </div>
            )}

            {confirmClearAll && (
              <div className="flex items-center gap-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-1.5">
                <span className="text-xs font-medium text-red-800 dark:text-red-300 whitespace-nowrap">
                  Erase all history?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClearRange('all');
                    setConfirmClearAll(false);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold bg-red-600 text-white hover:bg-red-500 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="px-2 py-1 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-white dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Private Mode / Paused Notice */}
        {(ephemeral || historyPaused) && (
          <div className="mt-5 px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <EyeOff className="w-4 h-4 shrink-0" />
              <span>
                {ephemeral
                  ? 'Private Mode is on — pages you visit right now are not saved to history.'
                  : 'History recording is paused — new websites will not be logged until you resume.'}
              </span>
            </div>
            {historyPaused && !ephemeral && (
              <button
                type="button"
                onClick={onToggleHistoryPaused}
                className="font-semibold underline underline-offset-4 hover:opacity-80 cursor-pointer whitespace-nowrap"
              >
                Resume recording
              </button>
            )}
          </div>
        )}

        {/* Quiet Summary Row */}
        <div className="mt-6 grid grid-cols-3 border-y border-neutral-200 dark:border-neutral-800 divide-x divide-neutral-200 dark:divide-neutral-800">
          <div className="py-4 px-4">
            <div className="text-xs text-neutral-500 dark:text-neutral-400">Visited Today</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-neutral-900 dark:text-neutral-50">
              {todayCount}
            </div>
          </div>
          <div className="py-4 px-4">
            <div className="text-xs text-neutral-500 dark:text-neutral-400">Total Logged</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-neutral-900 dark:text-neutral-50">
              {entries.length}
            </div>
          </div>
          <div className="py-4 px-4">
            <div className="text-xs text-neutral-500 dark:text-neutral-400">Recently Closed Tabs</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-neutral-900 dark:text-neutral-50">
              {closedTabs.length}
            </div>
          </div>
        </div>

        {/* Recently Closed Tabs */}
        {closedTabs.length > 0 && (
          <section className="mt-6">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Recently Closed Tabs
              </h2>
              <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Press Ctrl+Shift+T anytime to reopen the last closed tab
              </span>
            </div>
            <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl divide-y divide-neutral-200 dark:divide-neutral-800">
              {closedTabs.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[#f7f7f7] dark:hover:bg-neutral-800/50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <RotateCcw className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 truncate">
                        {item.url}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-[11px] font-mono tabular-nums text-neutral-400">
                      {formatClockTime(item.closedAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onReopenClosedTab(item)}
                      className="px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Reopen
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Search & Filter Controls */}
        <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex-1 flex items-center gap-2 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-2 focus-within:border-sky-600 dark:focus-within:border-sky-400 transition-colors">
            <Search className="w-4 h-4 text-neutral-400 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search previously opened websites, titles, or searches..."
              aria-label="Search browsing history"
              className="flex-1 bg-transparent text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="p-0.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div
            className="flex items-center gap-1 p-1 bg-neutral-200/70 dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-x-auto shrink-0"
            role="tablist"
            aria-label="Filter history"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'web', label: 'Websites' },
                { id: 'search', label: 'Searches' },
                { id: 'internal', label: 'Tools' },
                { id: 'frequent', label: 'Most Visited' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  filter === tab.id
                    ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 shadow-2xs'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* History Timeline / Most Visited List */}
        {filteredEntries.length === 0 ? (
          <div className="mt-8 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl px-6 py-12 text-center">
            <History className="w-8 h-8 text-neutral-400 dark:text-neutral-500 mx-auto" />
            <h2 className="mt-3 text-base font-semibold text-neutral-900 dark:text-neutral-100">
              {entries.length === 0
                ? 'No browsing history recorded yet'
                : 'No matching pages found'}
            </h2>
            <p className="mt-1.5 text-xs text-neutral-600 dark:text-neutral-400 max-w-md mx-auto leading-relaxed">
              {entries.length === 0
                ? 'Every website you open and every private search you run in Omara will appear right here chronologically—stored privately on your own device.'
                : 'Try clearing your search box or switching back to the All filter.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {entries.length === 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenUrl('https://en.wikipedia.org/wiki/Internet_privacy')}
                    className="px-4 py-2 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Visit Wikipedia
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenUrl('https://text.npr.org')}
                    className="px-4 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Open Daily News
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenUrl('omara://newtab')}
                    className="px-4 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Back to Home
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setFilter('all');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        ) : filter === 'frequent' ? (
          <section className="mt-6">
            <h2 className="text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-2.5">
              Most Visited Pages
            </h2>
            <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl divide-y divide-neutral-200 dark:divide-neutral-800">
              {filteredEntries.map((entry) => {
                const isSaved = bookmarkedUrls.has(entry.url);
                return (
                  <div
                    key={entry.id}
                    className="group flex items-center justify-between gap-4 px-4 py-3 hover:bg-[#f7f7f7] dark:hover:bg-neutral-800/50 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenUrl(entry.url)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {renderEntryIcon(entry)}
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100 group-hover:text-sky-700 dark:group-hover:text-sky-400 truncate transition-colors">
                          {entry.title}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                          <span className="font-mono truncate max-w-[340px]">{entry.host}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {entry.visitCount} {entry.visitCount === 1 ? 'visit' : 'visits'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            Last opened {formatClockTime(entry.visitedAt)}
                          </span>
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenInNewTab(entry.url)}
                        title="Open in new tab"
                        className="p-1.5 text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleBookmark(entry.title, entry.url)}
                        title={isSaved ? 'Remove from favorites' : 'Save to favorites'}
                        className="p-1.5 text-neutral-400 hover:text-amber-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
                      >
                        <Bookmark
                          className={`w-3.5 h-3.5 ${isSaved ? 'fill-amber-500 text-amber-500' : ''}`}
                        />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : (
          <div className="mt-6 space-y-6">
            {groupedByDay.map((group) => (
              <section key={group.dayKey}>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h2 className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    {group.label}
                    <span className="ml-2 font-mono tabular-nums font-normal text-neutral-400">
                      ({group.items.length})
                    </span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => onDeleteDay(group.dayKey)}
                    className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Remove day
                  </button>
                </div>

                <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl divide-y divide-neutral-200 dark:divide-neutral-800">
                  {group.items.map((entry) => {
                    const isSaved = bookmarkedUrls.has(entry.url);
                    return (
                      <div
                        key={entry.id}
                        className="group flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#f7f7f7] dark:hover:bg-neutral-800/50 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenUrl(entry.url)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <span className="w-16 text-xs font-mono tabular-nums text-neutral-400 dark:text-neutral-500 shrink-0">
                            {formatClockTime(entry.visitedAt)}
                          </span>
                          {renderEntryIcon(entry)}
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium text-neutral-900 dark:text-neutral-100 group-hover:text-sky-700 dark:group-hover:text-sky-400 truncate transition-colors">
                              {entry.title}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                              <span className="font-mono truncate max-w-[360px]">
                                {entry.kind === 'search' ? entry.host : entry.url}
                              </span>
                              {typeof entry.adsBlocked === 'number' && entry.adsBlocked > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                                    {entry.adsBlocked} blocked
                                  </span>
                                </>
                              )}
                              {entry.visitCount > 1 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">
                                    {entry.visitCount} visits
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenInNewTab(entry.url)}
                            title="Open in new tab"
                            aria-label={`Open ${entry.title} in new tab`}
                            className="p-1.5 text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleBookmark(entry.title, entry.url)}
                            title={isSaved ? 'Remove from favorites' : 'Save to favorites'}
                            aria-label={isSaved ? 'Remove from favorites' : 'Save to favorites'}
                            className="p-1.5 text-neutral-400 hover:text-amber-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
                          >
                            <Bookmark
                              className={`w-3.5 h-3.5 ${isSaved ? 'fill-amber-500 text-amber-500' : ''}`}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteEntry(entry.id)}
                            title="Remove from history"
                            aria-label={`Remove ${entry.title} from history`}
                            className="p-1.5 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface HistoryPopoverProps {
  entries: HistoryEntry[];
  closedTabs: ClosedTabRecord[];
  ephemeral: boolean;
  historyPaused: boolean;
  anchorBottom?: boolean;
  onOpenUrl: (url: string) => void;
  onOpenInNewTab: (url: string) => void;
  onReopenClosedTab: (record: ClosedTabRecord) => void;
  onToggleHistoryPaused: () => void;
  onOpenFullHistory: () => void;
  onClose: () => void;
}

export function HistoryPopover({
  entries,
  closedTabs,
  ephemeral,
  historyPaused,
  anchorBottom = false,
  onOpenUrl,
  onOpenInNewTab,
  onReopenClosedTab,
  onToggleHistoryPaused,
  onOpenFullHistory,
  onClose,
}: HistoryPopoverProps) {
  const [quickQuery, setQuickQuery] = useState('');

  const recentEntries = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    const list = q
      ? entries.filter(
          (e) =>
            e.title.toLowerCase().includes(q) ||
            e.url.toLowerCase().includes(q) ||
            e.host.toLowerCase().includes(q)
        )
      : entries;
    return list.slice(0, 8);
  }, [entries, quickQuery]);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`absolute right-0 ${
        anchorBottom ? 'bottom-11' : 'top-11'
      } z-50 w-88 max-w-[calc(100vw-16px)] max-h-[74dvh] overflow-y-auto bg-white dark:bg-[#2b2b2b] border border-neutral-200 dark:border-[#3d3d3d] rounded-xl shadow-xl p-4`}
    >
      <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            Recent History
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close history panel"
          className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {(ephemeral || historyPaused) && (
        <div className="mt-2.5 px-2.5 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-800 dark:text-amber-300">
          {ephemeral
            ? 'Private Mode is on — visits are not saved.'
            : 'History is paused — new pages are not logged.'}
        </div>
      )}

      {entries.length > 3 && (
        <div className="mt-3 flex items-center gap-2 bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg px-2.5 py-1.5">
          <Search className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
          <input
            type="text"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="Filter recent pages..."
            aria-label="Filter recent history"
            className="flex-1 bg-transparent text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none"
          />
        </div>
      )}

      {closedTabs.length > 0 && !quickQuery && (
        <div className="mt-3 pb-2.5 border-b border-neutral-200 dark:border-neutral-800">
          <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1.5">
            Recently Closed
          </div>
          <div className="space-y-1">
            {closedTabs.slice(0, 2).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  onReopenClosedTab(tab);
                  onClose();
                }}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <RotateCcw className="w-3 h-3 text-neutral-400 shrink-0" />
                  <span className="text-xs text-neutral-800 dark:text-neutral-200 truncate">
                    {tab.title}
                  </span>
                </div>
                <span className="text-[10px] font-medium text-sky-700 dark:text-sky-400 shrink-0">
                  Reopen
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 max-h-64 overflow-y-auto space-y-0.5">
        {recentEntries.length === 0 ? (
          <div className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
            <Clock className="w-5 h-5 mx-auto mb-1.5 text-neutral-400" />
            {entries.length === 0
              ? 'Pages you open will show up here.'
              : 'No recent pages match that filter.'}
          </div>
        ) : (
          recentEntries.map((entry) => (
            <div
              key={entry.id}
              className="group flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            >
              <button
                type="button"
                onClick={() => {
                  onOpenUrl(entry.url);
                  onClose();
                }}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
              >
                {renderEntryIcon(entry)}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                    {entry.title}
                  </div>
                  <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 truncate">
                    {entry.host}
                  </div>
                </div>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <span className="text-[10px] font-mono tabular-nums text-neutral-400">
                  {formatClockTime(entry.visitedAt)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onOpenInNewTab(entry.url);
                    onClose();
                  }}
                  title="Open in new tab"
                  className="p-1 text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-100 rounded cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggleHistoryPaused}
          className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer whitespace-nowrap"
        >
          {historyPaused ? 'Resume Logging' : 'Pause Logging'}
        </button>
        <button
          type="button"
          onClick={() => {
            onOpenFullHistory();
            onClose();
          }}
          className="px-3 py-1.5 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          Full History
        </button>
      </div>
    </div>
  );
}
