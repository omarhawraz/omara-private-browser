import React, { useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';

interface FindInPageBarProps {
  query: string;
  activeMatch: number;
  totalMatches: number;
  onChangeQuery: (next: string) => void;
  onFindNext: (forward: boolean) => void;
  onClose: () => void;
}

export default function FindInPageBar({
  query,
  activeMatch,
  totalMatches,
  onChangeQuery,
  onFindNext,
  onClose,
}: FindInPageBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  return (
    <div
      role="search"
      aria-label="Find in page"
      style={{
        backgroundColor: 'var(--omara-ntp-surface)',
        borderColor: 'var(--omara-border)',
      }}
      className="omara-popover-enter absolute top-3 right-4 z-40 flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-xl border shadow-2xl w-80 max-w-[calc(100vw-24px)]"
    >
      <Search className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onChangeQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'Enter') {
            e.preventDefault();
            onFindNext(!e.shiftKey);
          }
        }}
        placeholder="Find in page…"
        aria-label="Find text in page"
        className="flex-1 min-w-0 bg-transparent text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 outline-none"
      />

      {query.trim().length > 0 && (
        <span className="text-[11px] font-mono tabular-nums text-neutral-400 dark:text-neutral-500 px-1 shrink-0">
          {totalMatches > 0 ? `${activeMatch}/${totalMatches}` : '0/0'}
        </span>
      )}

      <div className="flex items-center gap-0.5 shrink-0 border-l border-black/10 dark:border-white/10 pl-1">
        <button
          type="button"
          onClick={() => onFindNext(false)}
          disabled={!query.trim()}
          title="Previous match (Shift+Enter)"
          aria-label="Previous match"
          className="p-1 rounded-md text-neutral-600 dark:text-neutral-300 hover:bg-black/6 dark:hover:bg-white/10 disabled:opacity-35 cursor-pointer"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onFindNext(true)}
          disabled={!query.trim()}
          title="Next match (Enter)"
          aria-label="Next match"
          className="p-1 rounded-md text-neutral-600 dark:text-neutral-300 hover:bg-black/6 dark:hover:bg-white/10 disabled:opacity-35 cursor-pointer"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onClose}
          title="Close (Esc)"
          aria-label="Close find bar"
          className="p-1 rounded-md text-neutral-500 dark:text-neutral-400 hover:bg-black/6 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
