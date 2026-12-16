import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Globe, Search, Sparkles } from 'lucide-react';
import type { BookmarkItem, HistoryEntry } from '../types/browser';

export interface SuggestionRow {
  id: string;
  kind: 'search' | 'bookmark' | 'history' | 'ai';
  label: string;
  sublabel?: string;
  value: string;
}

/**
 * Fetches live private search suggestions (zero cookies, zero tracking)
 * via Electron IPC in desktop mode or /api/suggest in web preview mode.
 */
export function useSearchSuggestions(
  query: string,
  enabled: boolean,
  bookmarks: BookmarkItem[] = [],
  recentHistory: HistoryEntry[] = []
) {
  const [remoteSuggestions, setRemoteSuggestions] = useState<string[]>([]);
  const reqIdRef = useRef(0);

  useEffect(() => {
    const trimmed = query.trim();
    if (!enabled || !trimmed || trimmed.startsWith('omara://') || /^https?:\/\//i.test(trimmed)) {
      setRemoteSuggestions([]);
      return;
    }

    const currentReqId = ++reqIdRef.current;
    const timer = window.setTimeout(async () => {
      try {
        let list: string[] = [];
        if (window.omaraDesktop?.getSearchSuggestions) {
          list = await window.omaraDesktop.getSearchSuggestions(trimmed);
        } else {
          const resp = await fetch(`/api/suggest?q=${encodeURIComponent(trimmed)}`);
          if (resp.ok) {
            const data = (await resp.json()) as { suggestions?: string[] };
            list = Array.isArray(data.suggestions) ? data.suggestions : [];
          }
        }
        if (reqIdRef.current === currentReqId) {
          setRemoteSuggestions(list);
        }
      } catch {
        if (reqIdRef.current === currentReqId) {
          setRemoteSuggestions([]);
        }
      }
    }, 120);

    return () => window.clearTimeout(timer);
  }, [query, enabled]);

  const rows = useMemo<SuggestionRow[]>(() => {
    const trimmed = query.trim();
    if (!enabled || !trimmed) return [];
    const lower = trimmed.toLowerCase();

    const list: SuggestionRow[] = [];
    const seen = new Set<string>();

    // First item: exact typed query (matches screenshot style)
    if (!trimmed.startsWith('omara://')) {
      list.push({
        id: 'exact',
        kind: 'search',
        label: trimmed,
        value: trimmed,
      });
      seen.add(lower);
    }

    // Matching bookmarks (up to 2)
    bookmarks
      .filter(
        (bm) =>
          bm.title.toLowerCase().includes(lower) || bm.url.toLowerCase().includes(lower)
      )
      .slice(0, 2)
      .forEach((bm) => {
        if (seen.has(bm.url.toLowerCase())) return;
        seen.add(bm.url.toLowerCase());
        list.push({
          id: `bm-${bm.id}`,
          kind: 'bookmark',
          label: bm.title,
          sublabel: bm.url.replace(/^https?:\/\//, ''),
          value: bm.url,
        });
      });

    // Live remote autocomplete completions (up to 7)
    remoteSuggestions.forEach((sug, idx) => {
      const norm = sug.trim().toLowerCase();
      if (!norm || seen.has(norm)) return;
      seen.add(norm);
      list.push({
        id: `sug-${idx}`,
        kind: 'search',
        label: sug.trim(),
        value: sug.trim(),
      });
    });

    // Matching recent history fallback when offline or typing a domain
    if (list.length < 6) {
      recentHistory
        .filter(
          (h) =>
            h.kind === 'web' &&
            (h.title.toLowerCase().includes(lower) || h.url.toLowerCase().includes(lower))
        )
        .slice(0, 2)
        .forEach((h) => {
          if (seen.has(h.url.toLowerCase())) return;
          seen.add(h.url.toLowerCase());
          list.push({
            id: `hist-${h.id}`,
            kind: 'history',
            label: h.title || h.host,
            sublabel: h.url.replace(/^https?:\/\//, ''),
            value: h.url,
          });
        });
    }

    // Final bottom row: Ask Omara AI (Alt+Enter)
    list.push({
      id: 'ask-ai',
      kind: 'ai',
      label: trimmed,
      sublabel: 'Ask Omara AI',
      value: trimmed,
    });

    return list.slice(0, 9);
  }, [query, enabled, bookmarks, recentHistory, remoteSuggestions]);

  return rows;
}

function HighlightedCompletion({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <span>{text}</span>;
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  if (lowerText.startsWith(lowerQ) && text.length > q.length) {
    const prefix = text.slice(0, q.length);
    const suffix = text.slice(q.length);
    return (
      <span>
        <span className="font-normal">{prefix}</span>
        <strong className="font-semibold text-neutral-950 dark:text-white">{suffix}</strong>
      </span>
    );
  }
  return <span className="font-medium">{text}</span>;
}

interface SearchSuggestionsDropdownProps {
  query: string;
  rows: SuggestionRow[];
  selectedIndex: number;
  anchorBottom?: boolean;
  onHoverIndex: (index: number) => void;
  onSelectRow: (row: SuggestionRow) => void;
}

export default function SearchSuggestionsDropdown({
  query,
  rows,
  selectedIndex,
  anchorBottom = false,
  onHoverIndex,
  onSelectRow,
}: SearchSuggestionsDropdownProps) {
  if (rows.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label="Search suggestions"
      style={{
        backgroundColor: 'var(--omara-ntp-surface)',
        borderColor: 'var(--omara-border)',
      }}
      className={`omara-popover-enter absolute left-0 right-0 ${
        anchorBottom ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
      } z-50 rounded-2xl border shadow-xl overflow-hidden py-1.5`}
    >
      {rows.map((row, idx) => {
        const isActive = idx === selectedIndex;
        const isAi = row.kind === 'ai';
        return (
          <button
            key={row.id}
            type="button"
            role="option"
            aria-selected={isActive}
            onMouseEnter={() => onHoverIndex(idx)}
            onMouseDown={(e) => {
              // Prevent input blur before click fires
              e.preventDefault();
              onSelectRow(row);
            }}
            style={
              isActive
                ? { backgroundColor: 'var(--omara-accent-soft)' }
                : undefined
            }
            className={`w-full flex items-center justify-between gap-3 px-3.5 py-2 text-left text-[13.5px] cursor-pointer ${
              isAi
                ? 'mt-1 pt-2.5 border-t border-black/8 dark:border-white/10'
                : ''
            } ${
              !isActive ? 'hover:bg-black/5 dark:hover:bg-white/6' : ''
            }`}
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              {row.kind === 'ai' ? (
                <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              ) : row.kind === 'bookmark' ? (
                <Bookmark className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              ) : row.kind === 'history' ? (
                <Globe className="w-4 h-4 text-neutral-400 shrink-0" />
              ) : (
                <Search className="w-4 h-4 text-neutral-400 shrink-0" />
              )}

              <div className="min-w-0 flex-1 truncate text-neutral-800 dark:text-neutral-100">
                {row.kind === 'ai' ? (
                  <span>
                    <span className="font-medium">{row.label}</span>
                    <span className="text-neutral-400 dark:text-neutral-500">
                      {' '}
                      – {row.sublabel}
                    </span>
                  </span>
                ) : row.kind === 'search' ? (
                  <HighlightedCompletion text={row.label} query={query} />
                ) : (
                  <span className="inline-flex items-center gap-2 max-w-full">
                    <span className="font-medium truncate">{row.label}</span>
                    {row.sublabel && (
                      <span className="text-xs text-neutral-400 truncate">
                        {row.sublabel}
                      </span>
                    )}
                  </span>
                )}
              </div>
            </div>

            {isAi && (
              <kbd className="text-[11px] font-mono text-neutral-400 dark:text-neutral-500 shrink-0">
                Alt+Enter
              </kbd>
            )}
          </button>
        );
      })}
    </div>
  );
}
