import React, { useState } from 'react';
import { ArrowRight, Search, ShieldCheck } from 'lucide-react';
import { SearchPageData } from '../types/browser';

interface SearchResultsViewProps {
  loading: boolean;
  error: string | null;
  data: SearchPageData | null;
  onNavigate: (input: string) => void;
}

export default function SearchResultsView({
  loading,
  error,
  data,
  onNavigate,
}: SearchResultsViewProps) {
  const [draft, setDraft] = useState(data?.query || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onNavigate(draft.trim());
  };

  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-[#1e1e1e]">
      <div className="max-w-3xl mx-auto px-6 py-8">
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 bg-[#f7f7f7] dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl px-3.5 py-2 focus-within:border-sky-600">
            <Search className="w-4 h-4 text-neutral-400 shrink-0" />
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Private ad-free search..."
              className="flex-1 bg-transparent text-sm text-neutral-900 dark:text-neutral-100 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Search</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        {loading && (
          <div className="mt-8 space-y-6 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="space-y-2">
                <div className="h-3 w-48 bg-neutral-200 dark:bg-neutral-800 rounded" />
                <div className="h-5 w-2/3 bg-neutral-200 dark:bg-neutral-800 rounded" />
                <div className="h-4 w-full bg-neutral-200 dark:bg-neutral-800 rounded" />
              </div>
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="mt-8 p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {!loading && data && (
          <div className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 dark:text-neutral-400">
              <span>
                Showing <span className="font-mono tabular-nums">{data.results.length}</span> clean results for &ldquo;{data.query}&rdquo;
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {data.adsRemoved > 0
                    ? `${data.adsRemoved} sponsored ads stripped · direct links`
                    : 'Zero sponsored ads · tracking redirects stripped'}
                </span>
              </span>
            </div>

            {data.results.length === 0 ? (
              <div className="py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
                No results found. Try different keywords or enter a website URL directly in the address bar.
              </div>
            ) : (
              <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {data.results.map((item, idx) => (
                  <div key={idx} className="py-5">
                    <div className="text-xs font-mono text-neutral-500 dark:text-neutral-400 truncate">
                      {item.displayUrl} · {item.source}
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(item.url)}
                      className="mt-1 text-left text-base font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      {item.title}
                    </button>
                    {item.snippet && (
                      <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                        {item.snippet}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
