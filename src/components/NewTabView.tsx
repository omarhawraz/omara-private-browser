import React, { useRef, useState } from 'react';
import {
  Code2,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Gamepad2,
  GraduationCap,
  History,
  KeyRound,
  Lock,
  Palette,
  Plus,
  Search,
  ShieldCheck,
  Tv,
  Upload,
  X,
} from 'lucide-react';
import {
  BookmarkItem,
  BrowserFocusMode,
  BrowserLayoutConfig,
  HistoryEntry,
  SessionShieldStats,
  VpnConfig,
  VpnNode,
} from '../types/browser';
import { BROWSER_FOCUS_PROFILES } from '../utils/storage';
import OmaraLogo from './OmaraLogo';
import SearchSuggestionsDropdown, {
  type SuggestionRow,
  useSearchSuggestions,
} from './SearchSuggestionsDropdown';

interface NewTabViewProps {
  stats: SessionShieldStats;
  vpn: VpnConfig;
  activeNode: VpnNode;
  bookmarks: BookmarkItem[];
  recentHistory?: HistoryEntry[];
  ephemeral: boolean;
  layout: BrowserLayoutConfig;
  onNavigate: (input: string) => void;
  onAskAi?: (prompt: string) => void;
  onOpenFiles: (files: FileList) => void;
  onUpdateBookmarks: (next: BookmarkItem[]) => void;
  onOpenCustomize: () => void;
}

const TILE_ACCENTS = [
  '#b87424',
  '#8c5517',
  '#a6632a',
  '#7c5a3c',
  '#9c6b3b',
  '#6e5138',
];

function getFavoriteGlyph(url: string, title: string, idx: number) {
  if (url.startsWith('omara://sheets')) {
    return <FileSpreadsheet className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />;
  }
  if (url.startsWith('omara://docs')) {
    return <FileText className="w-5 h-5" style={{ color: 'var(--omara-accent)' }} />;
  }
  if (url.startsWith('omara://vault')) {
    return <FolderOpen className="w-5 h-5 text-amber-700 dark:text-amber-400" />;
  }
  if (url.startsWith('omara://passwords')) {
    return <KeyRound className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />;
  }
  if (url.startsWith('omara://shields')) {
    return <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />;
  }
  const initial = (title.trim()[0] || 'O').toUpperCase();
  const color = TILE_ACCENTS[idx % TILE_ACCENTS.length];
  return (
    <span className="font-display text-lg font-bold" style={{ color }}>
      {initial}
    </span>
  );
}

const FOCUS_BADGE_ICONS: Partial<
  Record<BrowserFocusMode, React.ComponentType<{ className?: string; style?: React.CSSProperties }>>
> = {
  developer: Code2,
  entertainment: Tv,
  gamer: Gamepad2,
  student: GraduationCap,
};

export default function NewTabView({
  stats,
  vpn,
  activeNode,
  bookmarks,
  recentHistory = [],
  ephemeral,
  layout,
  onNavigate,
  onAskAi,
  onOpenFiles,
  onUpdateBookmarks,
  onOpenCustomize,
}: NewTabViewProps) {
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [selectedSuggestionIdx, setSelectedSuggestionIdx] = useState(-1);
  const [dragOver, setDragOver] = useState(false);
  const [addingFavorite, setAddingFavorite] = useState(false);
  const [favTitle, setFavTitle] = useState('');
  const [favUrl, setFavUrl] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const suggestions = useSearchSuggestions(query, searchFocused, bookmarks, recentHistory);

  const totalBlocked = stats.adsBlocked + stats.trackersBlocked + stats.cookieNagsRemoved;
  const hasCustomBg = Boolean(layout.customBackgroundImage?.trim());
  const bgDimOpacity = Math.min(0.75, Math.max(0, (layout.backgroundDim ?? 28) / 100));
  const activeFocusProfile = BROWSER_FOCUS_PROFILES.find(
    (p) => p.id === (layout.focusMode || 'everyday')
  );
  const FocusIcon = activeFocusProfile ? FOCUS_BADGE_ICONS[activeFocusProfile.id] : undefined;

  const handleSelectSuggestion = (row: SuggestionRow) => {
    setSearchFocused(false);
    setSelectedSuggestionIdx(-1);
    if (row.kind === 'ai') {
      if (onAskAi) {
        onAskAi(row.value);
      } else {
        onNavigate(row.value);
      }
      return;
    }
    setQuery(row.value);
    onNavigate(row.value);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedSuggestionIdx >= 0 && selectedSuggestionIdx < suggestions.length) {
      handleSelectSuggestion(suggestions[selectedSuggestionIdx]);
      return;
    }
    if (!query.trim()) return;
    setSearchFocused(false);
    setSelectedSuggestionIdx(-1);
    onNavigate(query.trim());
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) {
      onOpenFiles(e.dataTransfer.files);
    }
  };

  const handleAddFavorite = (e: React.FormEvent) => {
    e.preventDefault();
    const title = favTitle.trim();
    const rawUrl = favUrl.trim();
    if (!title || !rawUrl) return;
    const normalized =
      rawUrl.startsWith('omara://') || /^https?:\/\//i.test(rawUrl)
        ? rawUrl
        : `https://${rawUrl}`;
    onUpdateBookmarks([
      ...bookmarks,
      { id: `bm-${Date.now()}`, title: title.slice(0, 24), url: normalized },
    ]);
    setFavTitle('');
    setFavUrl('');
    setAddingFavorite(false);
  };

  const handleRemoveFavorite = (id: string) => {
    onUpdateBookmarks(bookmarks.filter((b) => b.id !== id));
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      style={
        hasCustomBg
          ? {
              backgroundImage: `url(${layout.customBackgroundImage})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : { background: 'var(--omara-ntp-bg)' }
      }
      className="relative h-full overflow-y-auto transition-colors"
    >
      {/* Subtle readability scrim ONLY when the user has added a custom wallpaper */}
      {hasCustomBg && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 bg-black"
          style={{ opacity: bgDimOpacity }}
        />
      )}

      {/* Subtle full-page file drop hint when dragging a local file */}
      {dragOver && (
        <div
          style={{ borderColor: 'var(--omara-accent)' }}
          className="pointer-events-none fixed inset-4 z-30 rounded-2xl border-2 border-dashed bg-white/85 dark:bg-[#262626]/85 flex items-center justify-center"
        >
          <div className="text-center">
            <Upload className="w-6 h-6 mx-auto" style={{ color: 'var(--omara-accent)' }} />
            <p className="mt-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Drop file to open offline in Omara
            </p>
          </div>
        </div>
      )}

      <div className="relative z-10 min-h-full max-w-2xl mx-auto px-4 sm:px-6 pt-10 sm:pt-16 pb-16 flex flex-col justify-between">
        <div>
          {/* Authentic Browser Wordmark with Omara Pangolin Emblem */}
          <div className="flex flex-col items-center text-center">
            <div className="inline-flex items-center gap-3">
              <OmaraLogo
                size={42}
                mode={ephemeral ? 'private' : 'default'}
                className="shadow-xs"
              />
              <h1
                className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${
                  hasCustomBg
                    ? 'text-white drop-shadow-sm'
                    : 'text-neutral-900 dark:text-neutral-100'
                }`}
              >
                Omara
              </h1>
            </div>
            {ephemeral && (
              <p
                className={`mt-2 text-xs ${
                  hasCustomBg
                    ? 'text-white/85 drop-shadow-xs'
                    : 'text-neutral-500 dark:text-neutral-400'
                }`}
              >
                Private Mode is on — tabs and history are not saved to this device.
              </p>
            )}
          </div>

          {/* Crisp Native Search Box styled with Omara Warm Sand focus */}
          <form onSubmit={handleSubmit} className="relative mt-6 sm:mt-7">
            <div
              style={{
                backgroundColor: hasCustomBg
                  ? 'rgba(255, 255, 255, 0.94)'
                  : 'var(--omara-ntp-surface)',
              }}
              className="flex items-center gap-1.5 rounded-xl pl-4 pr-1.5 py-1.5 border border-black/12 dark:border-white/12 shadow-xs focus-within:border-[var(--omara-accent)] focus-within:ring-2 focus-within:ring-[var(--omara-accent-soft)] transition-all"
            >
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 120)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedSuggestionIdx(-1);
                }}
                onKeyDown={(e) => {
                  if (e.altKey && e.key === 'Enter' && query.trim()) {
                    e.preventDefault();
                    setSearchFocused(false);
                    setSelectedSuggestionIdx(-1);
                    if (onAskAi) {
                      onAskAi(query.trim());
                    } else {
                      onNavigate(query.trim());
                    }
                    return;
                  }
                  if (!suggestions.length) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSelectedSuggestionIdx((prev) =>
                      prev < suggestions.length - 1 ? prev + 1 : 0
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSelectedSuggestionIdx((prev) =>
                      prev > 0 ? prev - 1 : suggestions.length - 1
                    );
                  } else if (e.key === 'Escape') {
                    setSearchFocused(false);
                    setSelectedSuggestionIdx(-1);
                  }
                }}
                placeholder="Search privately or enter address"
                aria-label="Search privately or enter address"
                autoComplete="off"
                className={`flex-1 min-w-0 bg-transparent text-sm sm:text-[15px] py-1.5 focus:outline-none ${
                  hasCustomBg
                    ? 'text-neutral-900 placeholder:text-neutral-500'
                    : 'text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500'
                }`}
              />
              {query.length > 0 && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setQuery('');
                    setSelectedSuggestionIdx(-1);
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="submit"
                aria-label="Search"
                className="p-2.5 rounded-lg text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <Search className="w-4 h-4" />
              </button>
            </div>

            {searchFocused && suggestions.length > 0 && (
              <SearchSuggestionsDropdown
                query={query}
                rows={suggestions}
                selectedIndex={selectedSuggestionIdx}
                onHoverIndex={setSelectedSuggestionIdx}
                onSelectRow={handleSelectSuggestion}
              />
            )}
          </form>

          {/* Compact Square Favorites Grid */}
          <div className="mt-8">
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-x-2 gap-y-4 justify-items-center">
              {bookmarks.slice(0, 11).map((bm, idx) => (
                <div
                  key={bm.id}
                  className="group relative w-full max-w-[84px] flex flex-col items-center"
                >
                  <button
                    type="button"
                    onClick={() => handleRemoveFavorite(bm.id)}
                    title={`Remove ${bm.title}`}
                    aria-label={`Remove ${bm.title}`}
                    className="absolute -top-1 right-1 z-10 p-0.5 rounded-full bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-200 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate(bm.url)}
                    className="flex flex-col items-center w-full cursor-pointer"
                  >
                    <span
                      style={{
                        backgroundColor: hasCustomBg
                          ? 'rgba(255, 255, 255, 0.92)'
                          : 'var(--omara-ntp-surface)',
                      }}
                      className="w-13 h-13 sm:w-14 sm:h-14 rounded-xl border border-black/8 dark:border-white/10 shadow-2xs group-hover:shadow-sm transition-shadow flex items-center justify-center"
                    >
                      {getFavoriteGlyph(bm.url, bm.title, idx)}
                    </span>
                    <span
                      className={`mt-2 text-[11px] sm:text-xs max-w-full truncate px-0.5 ${
                        hasCustomBg
                          ? 'text-white font-medium drop-shadow-xs'
                          : 'text-neutral-700 dark:text-neutral-300'
                      }`}
                    >
                      {bm.title}
                    </span>
                  </button>
                </div>
              ))}

              {/* Add Favorite Tile */}
              <button
                type="button"
                onClick={() => setAddingFavorite(true)}
                className="w-full max-w-[84px] flex flex-col items-center cursor-pointer group"
              >
                <span
                  className={`w-13 h-13 sm:w-14 sm:h-14 rounded-xl border border-dashed flex items-center justify-center transition-colors ${
                    hasCustomBg
                      ? 'border-white/55 bg-black/20 group-hover:border-white text-white'
                      : 'border-black/15 dark:border-white/15 group-hover:border-black/30 dark:group-hover:border-white/30 text-neutral-500 dark:text-neutral-400'
                  }`}
                >
                  <Plus className="w-4 h-4" />
                </span>
                <span
                  className={`mt-2 text-[11px] sm:text-xs ${
                    hasCustomBg
                      ? 'text-white/90 drop-shadow-xs'
                      : 'text-neutral-500 dark:text-neutral-400'
                  }`}
                >
                  Add
                </span>
              </button>
            </div>

            {addingFavorite && (
              <form
                onSubmit={handleAddFavorite}
                style={{ backgroundColor: 'var(--omara-ntp-surface)' }}
                className="mt-5 p-4 rounded-xl border border-black/10 dark:border-white/10 shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    Add Favorite
                  </span>
                  <button
                    type="button"
                    onClick={() => setAddingFavorite(false)}
                    aria-label="Close"
                    className="p-1 rounded-md text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={favTitle}
                    onChange={(e) => setFavTitle(e.target.value)}
                    placeholder="Title"
                    required
                    className="px-3 py-2 text-xs rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-black/10 dark:border-white/10 text-neutral-900 dark:text-neutral-100 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={favUrl}
                    onChange={(e) => setFavUrl(e.target.value)}
                    placeholder="Address (e.g., youtube.com)"
                    required
                    className="px-3 py-2 text-xs rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-black/10 dark:border-white/10 text-neutral-900 dark:text-neutral-100 focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAddingFavorite(false)}
                    className="px-3 py-1.5 text-xs text-neutral-600 dark:text-neutral-400 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    style={{
                      backgroundColor: 'var(--omara-accent)',
                      color: 'var(--omara-accent-fg)',
                    }}
                    className="px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Curated Focus Mode Discovery Strip (Developer / Entertainment / Gamer / Student) */}
          {activeFocusProfile && activeFocusProfile.quickLinks.length > 0 && (
            <div
              style={{
                backgroundColor: hasCustomBg
                  ? 'rgba(255, 255, 255, 0.92)'
                  : 'var(--omara-ntp-surface)',
              }}
              className="mt-6 px-4 py-3 rounded-xl border border-black/8 dark:border-white/10 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="inline-flex items-center gap-1.5 font-semibold text-neutral-900 dark:text-neutral-100">
                  {FocusIcon && (
                    <FocusIcon
                      className="w-3.5 h-3.5"
                      style={{ color: 'var(--omara-accent)' }}
                    />
                  )}
                  <span>{activeFocusProfile.name} Focus</span>
                </div>
                <button
                  type="button"
                  onClick={onOpenCustomize}
                  style={{ color: 'var(--omara-accent-text)' }}
                  className="text-[11px] font-medium hover:underline cursor-pointer"
                >
                  Change focus
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeFocusProfile.quickLinks.map((lnk) => (
                  <button
                    key={lnk.label}
                    type="button"
                    onClick={() => onNavigate(lnk.url)}
                    style={{
                      backgroundColor: 'var(--omara-omnibox)',
                      color: 'var(--omara-toolbar-text)',
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium hover:opacity-85 transition-opacity cursor-pointer"
                  >
                    {lnk.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Understated Single-Row Privacy Protection Strip */}
          {layout.homeShowStats && (
            <div
              style={{
                backgroundColor: hasCustomBg
                  ? 'rgba(255, 255, 255, 0.92)'
                  : 'var(--omara-ntp-surface)',
              }}
              className="mt-6 px-4 py-3 rounded-xl border border-black/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <span className="font-medium text-neutral-900 dark:text-neutral-100">
                    Privacy Protection is on
                  </span>
                  <span className="mx-1.5 text-neutral-400">·</span>
                  <span className="text-neutral-600 dark:text-neutral-400 tabular-nums">
                    {totalBlocked} ads &amp; trackers blocked
                  </span>
                  <span className="hidden sm:inline mx-1.5 text-neutral-400">·</span>
                  <span className="hidden sm:inline-flex items-center gap-1 text-neutral-600 dark:text-neutral-400">
                    <Lock className="w-3 h-3" />
                    {vpn.connected ? `${activeNode.city}, ${activeNode.code}` : 'VPN off'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('omara://shields')}
                className="text-xs font-medium hover:underline cursor-pointer shrink-0"
                style={{ color: 'var(--omara-accent-text)' }}
              >
                Details
              </button>
            </div>
          )}

          {/* Quiet Recently Visited */}
          {recentHistory.length > 0 && (
            <div
              className={`mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs ${
                hasCustomBg
                  ? 'text-white/90 drop-shadow-xs'
                  : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <History className="w-3.5 h-3.5" />
                <span>Recent:</span>
              </span>
              {recentHistory.slice(0, 3).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.url)}
                  title={item.url}
                  className={`max-w-[140px] truncate hover:underline cursor-pointer ${
                    hasCustomBg ? 'text-white' : 'text-neutral-700 dark:text-neutral-300'
                  }`}
                >
                  {item.title}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onNavigate('omara://history')}
                className="hover:underline cursor-pointer font-medium"
                style={{ color: hasCustomBg ? '#fde6c4' : 'var(--omara-accent-text)' }}
              >
                All history
              </button>
            </div>
          )}
        </div>

        {/* Quiet Bottom Utility Strip (Local Offline Tools + Open File + Discreet Customize) */}
        <div
          className={`mt-10 pt-4 border-t flex flex-wrap items-center justify-between gap-3 text-xs ${
            hasCustomBg
              ? 'border-white/25 text-white/90 drop-shadow-xs'
              : 'border-black/8 dark:border-white/8 text-neutral-500 dark:text-neutral-400'
          }`}
        >
          {layout.homeShowTools ? (
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
              <button
                type="button"
                onClick={() => onNavigate('omara://passwords')}
                className="inline-flex items-center gap-1 hover:opacity-100 opacity-85 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Passwords</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('omara://downloads')}
                className="inline-flex items-center gap-1 hover:opacity-100 opacity-85 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Downloads</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('omara://sheets')}
                className="hover:opacity-100 opacity-85 cursor-pointer"
              >
                Excel
              </button>
              <button
                type="button"
                onClick={() => onNavigate('omara://docs')}
                className="hover:opacity-100 opacity-85 cursor-pointer"
              >
                Word
              </button>
              <button
                type="button"
                onClick={() => onNavigate('omara://vault')}
                className="hover:opacity-100 opacity-85 cursor-pointer"
              >
                Files
              </button>
              {layout.homeShowDropzone && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.csv,.docx,.md,.txt,.pdf"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        onOpenFiles(e.target.files);
                        e.target.value = '';
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 hover:opacity-100 opacity-85 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Open file</span>
                  </button>
                </>
              )}
            </div>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onOpenCustomize}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
              hasCustomBg
                ? 'bg-black/35 hover:bg-black/50 text-white'
                : 'hover:bg-black/6 dark:hover:bg-white/10 text-neutral-600 dark:text-neutral-300'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Customize</span>
          </button>
        </div>
      </div>
    </div>
  );
}
