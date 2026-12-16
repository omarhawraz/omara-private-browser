import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ExternalLink,
  Search,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import { SearchPageData } from '../types/browser';
import OmaraLogo from './OmaraLogo';
import SearchSuggestionsDropdown, {
  type SuggestionRow,
  useSearchSuggestions,
} from './SearchSuggestionsDropdown';

interface SearchResultsViewProps {
  loading: boolean;
  error: string | null;
  data: SearchPageData | null;
  onNavigate: (input: string) => void;
  onOpenSearchSettings?: () => void;
  onAskAi?: (prompt: string) => void;
}

export default function SearchResultsView({
  loading,
  error,
  data,
  onNavigate,
  onOpenSearchSettings,
  onAskAi,
}: SearchResultsViewProps) {
  const [draft, setDraft] = useState(data?.query || '');
  const [focused, setFocused] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(-1);

  const suggestions = useSearchSuggestions(draft, focused);

  useEffect(() => {
    if (data?.query) setDraft(data.query);
  }, [data?.query]);

  useEffect(() => {
    setSelectedIdx(-1);
  }, [draft]);

  const handleSelectRow = (row: SuggestionRow) => {
    setFocused(false);
    setSelectedIdx(-1);
    if (row.kind === 'ai') {
      onAskAi?.(row.value);
      return;
    }
    setDraft(row.value);
    onNavigate(row.value);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIdx >= 0 && suggestions[selectedIdx]) {
      handleSelectRow(suggestions[selectedIdx]);
      return;
    }
    if (!draft.trim()) return;
    setFocused(false);
    onNavigate(draft.trim());
  };

  const quickQuery = (data?.query || draft).trim();

  return (
    <div className="h-full overflow-y-auto bg-[#faf8f5] dark:bg-[#191715]">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-7">
        {/* Omara Search Branded Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-2.5">
            <OmaraLogo size={28} />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
                  Omara Search
                </span>
                <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  Private · Zero Ads
                </span>
              </div>
            </div>
          </div>

          {onOpenSearchSettings && (
            <button
              type="button"
              onClick={onOpenSearchSettings}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#24201c] text-stone-600 dark:text-stone-300 hover:border-amber-500/50 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Change search engine</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="relative flex items-center gap-2">
          <div className="relative flex-1 flex items-center gap-2.5 bg-white dark:bg-[#24201c] border border-stone-200 dark:border-stone-800 rounded-2xl px-4 py-2.5 shadow-xs focus-within:border-amber-600 dark:focus-within:border-amber-500">
            <Search className="w-4 h-4 text-stone-400 shrink-0" />
            <input
              type="text"
              value={draft}
              onFocus={() => setFocused(true)}
              onBlur={() => setTimeout(() => setFocused(false), 120)}
              onChange={(e) => {
                setDraft(e.target.value);
                setFocused(true);
              }}
              onKeyDown={(e) => {
                if (e.altKey && e.key === 'Enter' && draft.trim()) {
                  e.preventDefault();
                  setFocused(false);
                  onAskAi?.(draft.trim());
                } else if (e.key === 'ArrowDown' && suggestions.length > 0) {
                  e.preventDefault();
                  setSelectedIdx((i) => (i + 1) % suggestions.length);
                } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
                  e.preventDefault();
                  setSelectedIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
                } else if (e.key === 'Escape') {
                  setFocused(false);
                }
              }}
              placeholder="Search privately with Omara Search..."
              className="flex-1 bg-transparent text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none"
            />
            {draft && (
              <button
                type="button"
                onClick={() => setDraft('')}
                aria-label="Clear search"
                className="p-1 rounded-md text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            {focused && (
              <SearchSuggestionsDropdown
                query={draft}
                rows={suggestions}
                selectedIndex={selectedIdx}
                onHoverIndex={setSelectedIdx}
                onSelectRow={handleSelectRow}
              />
            )}
          </div>
          <button
            type="submit"
            style={{
              backgroundColor: 'var(--omara-accent)',
              color: 'var(--omara-accent-fg)',
            }}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold rounded-2xl cursor-pointer whitespace-nowrap shadow-xs"
          >
            <span>Search</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        {loading && (
          <div className="mt-8 space-y-5 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="p-5 rounded-2xl bg-white dark:bg-[#24201c] border border-stone-200/70 dark:border-stone-800 space-y-2.5"
              >
                <div className="h-3 w-48 bg-stone-200 dark:bg-stone-800 rounded" />
                <div className="h-5 w-2/3 bg-stone-200 dark:bg-stone-800 rounded" />
                <div className="h-4 w-full bg-stone-200 dark:bg-stone-800 rounded" />
              </div>
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="mt-8 p-5 rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300 space-y-3">
            <p>{error}</p>
            {quickQuery && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(`https://duckduckgo.com/?q=${encodeURIComponent(quickQuery)}`)
                  }
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-stone-900 text-xs font-semibold text-stone-800 dark:text-stone-100 border border-stone-200 dark:border-stone-700 cursor-pointer"
                >
                  Open on DuckDuckGo
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(`https://search.brave.com/search?q=${encodeURIComponent(quickQuery)}`)
                  }
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-stone-900 text-xs font-semibold text-stone-800 dark:text-stone-100 border border-stone-200 dark:border-stone-700 cursor-pointer"
                >
                  Open on Brave Search
                </button>
              </div>
            )}
          </div>
        )}

        {!loading && data && (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500 dark:text-stone-400">
              <span>
                Showing <span className="font-mono tabular-nums font-semibold">{data.results.length}</span> clean results for &ldquo;{data.query}&rdquo;
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {data.adsRemoved > 0
                    ? `${data.adsRemoved} sponsored ads stripped · zero tracking`
                    : 'Zero sponsored ads · direct links only'}
                </span>
              </span>
            </div>

            {/* Instant Wikipedia Knowledge Card */}
            {data.instantAnswer && (
              <div className="omara-popover-enter p-5 rounded-2xl bg-white dark:bg-[#24201c] border border-stone-200 dark:border-stone-800 shadow-xs flex flex-col sm:flex-row gap-4">
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Instant Answer · {data.instantAnswer.source}</span>
                  </div>
                  <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-50">
                    {data.instantAnswer.title}
                  </h2>
                  {data.instantAnswer.description && (
                    <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
                      {data.instantAnswer.description}
                    </p>
                  )}
                  <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                    {data.instantAnswer.extract}
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate(data.instantAnswer!.url)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer pt-1"
                  >
                    <span>Read full article</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
                {data.instantAnswer.thumbnail && (
                  <img
                    src={data.instantAnswer.thumbnail}
                    alt={data.instantAnswer.title}
                    className="w-28 h-28 sm:w-32 sm:h-32 object-cover rounded-xl shrink-0 border border-stone-200 dark:border-stone-800"
                  />
                )}
              </div>
            )}

            {data.results.length === 0 ? (
              <div className="py-10 text-center text-sm text-stone-500 dark:text-stone-400 space-y-3">
                <p>No direct results found for that query.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {data.results.map((item, idx) => (
                  <article
                    key={idx}
                    className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#24201c] border border-stone-200/80 dark:border-stone-800 hover:border-amber-500/50 transition-colors"
                  >
                    <div className="text-[11.5px] font-mono text-stone-500 dark:text-stone-400 truncate">
                      {item.displayUrl}
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(item.url)}
                      className="mt-1 text-left text-[15.5px] font-semibold text-[#8c5517] dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      {item.title}
                    </button>
                    {item.snippet && (
                      <p className="mt-1.5 text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                        {item.snippet}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}

            {/* Quick Compare on Other Search Engines */}
            {quickQuery && (
              <div className="pt-4 border-t border-stone-200 dark:border-stone-800 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-stone-500 dark:text-stone-400 mr-1">
                  Also search on:
                </span>
                {[
                  {
                    label: 'YouTube',
                    url: `https://www.youtube.com/results?search_query=${encodeURIComponent(quickQuery)}`,
                  },
                  {
                    label: 'DuckDuckGo',
                    url: `https://duckduckgo.com/?q=${encodeURIComponent(quickQuery)}`,
                  },
                  {
                    label: 'Brave Search',
                    url: `https://search.brave.com/search?q=${encodeURIComponent(quickQuery)}`,
                  },
                  {
                    label: 'Startpage',
                    url: `https://www.startpage.com/sp/search?query=${encodeURIComponent(quickQuery)}`,
                  },
                  {
                    label: 'Google',
                    url: `https://www.google.com/search?q=${encodeURIComponent(quickQuery)}`,
                  },
                ].map((alt) => (
                  <button
                    key={alt.label}
                    type="button"
                    onClick={() => onNavigate(alt.url)}
                    className="px-3 py-1.5 rounded-full bg-white dark:bg-[#24201c] border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-200 font-medium hover:border-amber-500/50 cursor-pointer"
                  >
                    {alt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
