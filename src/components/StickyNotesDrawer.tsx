import React, { useState } from 'react';
import {
  FilePlus2,
  Link2,
  Plus,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { StickyNoteItem } from '../types/browser';

interface StickyNotesDrawerProps {
  notes: StickyNoteItem[];
  currentTabTitle: string;
  currentTabUrl: string;
  side?: 'left' | 'right';
  framed?: boolean;
  onUpdateNotes: (next: StickyNoteItem[]) => void;
  onExportNoteToWord: (note: StickyNoteItem) => void;
  onClose: () => void;
}

export default function StickyNotesDrawer({
  notes,
  currentTabTitle,
  currentTabUrl,
  side = 'right',
  framed = true,
  onUpdateNotes,
  onExportNoteToWord,
  onClose,
}: StickyNotesDrawerProps) {
  const [activeId, setActiveId] = useState<string>(notes[0]?.id || '');
  const activeNote = notes.find((n) => n.id === activeId) || notes[0] || null;

  const createNote = () => {
    const fresh: StickyNoteItem = {
      id: `note-${Date.now()}`,
      title: `Note ${notes.length + 1}`,
      body: '',
      updatedAt: Date.now(),
    };
    onUpdateNotes([fresh, ...notes]);
    setActiveId(fresh.id);
  };

  const updateActive = (patch: Partial<StickyNoteItem>) => {
    if (!activeNote) return;
    onUpdateNotes(
      notes.map((n) =>
        n.id === activeNote.id ? { ...n, ...patch, updatedAt: Date.now() } : n
      )
    );
  };

  const deleteNote = (id: string) => {
    const remaining = notes.filter((n) => n.id !== id);
    if (remaining.length === 0) {
      const fallback: StickyNoteItem = {
        id: `note-${Date.now()}`,
        title: 'Quick Scratchpad',
        body: '',
        updatedAt: Date.now(),
      };
      onUpdateNotes([fallback]);
      setActiveId(fallback.id);
      return;
    }
    onUpdateNotes(remaining);
    if (activeId === id) {
      setActiveId(remaining[0].id);
    }
  };

  const insertCurrentPageLink = () => {
    if (!activeNote || !currentTabUrl || currentTabUrl.startsWith('omara://')) return;
    const line = `${currentTabTitle} — ${currentTabUrl}`;
    const nextBody = activeNote.body.trim()
      ? `${activeNote.body.trimEnd()}\n\n${line}`
      : line;
    updateActive({ body: nextBody });
  };

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 z-30 bg-black/35 md:hidden"
      />
      <aside
        style={{
          backgroundColor: 'var(--omara-toolbar)',
          color: 'var(--omara-toolbar-text)',
          borderColor: 'var(--omara-border)',
        }}
        className={`${
          side === 'left'
            ? 'omara-drawer-enter-left left-0 border-r'
            : 'omara-drawer-enter-right right-0 border-l'
        } fixed inset-y-0 z-40 md:static w-80 max-w-[92vw] flex flex-col shrink-0 shadow-2xl md:shadow-none overflow-hidden ${
          framed
            ? 'md:rounded-[10px] md:border md:border-black/12 dark:md:border-white/12 md:shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
            : ''
        }`}
      >
      {/* Header */}
      <div
        style={{
          backgroundColor: 'var(--omara-frame)',
          color: 'var(--omara-frame-text)',
          borderColor: 'var(--omara-border)',
        }}
        className="flex items-center justify-between px-4 py-3 border-b"
      >
        <div className="flex items-center gap-2">
          <StickyNote className="w-4 h-4" style={{ color: 'var(--omara-accent)' }} />
          <span className="text-xs font-semibold">
            Quick Sticky Notes
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={createNote}
            title="New note"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 rounded-md cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sticky notes"
            className="p-1 text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-100 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Note Switcher Strip */}
      <div className="flex items-center gap-1 px-3 py-2 border-b border-neutral-200 dark:border-neutral-800 overflow-x-auto bg-[#f7f7f7]/50 dark:bg-[#1e1e1e]/40">
        {notes.map((n) => {
          const selected = activeNote?.id === n.id;
          return (
            <button
              key={n.id}
              type="button"
              onClick={() => setActiveId(n.id)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer truncate max-w-[130px] shrink-0 ${
                selected
                  ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-900'
                  : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              {n.title || 'Untitled'}
            </button>
          );
        })}
      </div>

      {/* Active Note Editor */}
      {activeNote && (
        <div className="flex-1 flex flex-col min-h-0 p-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-neutral-200 dark:border-neutral-800">
            <input
              type="text"
              value={activeNote.title}
              onChange={(e) => updateActive({ title: e.target.value })}
              placeholder="Note title..."
              aria-label="Note title"
              className="flex-1 bg-transparent text-sm font-semibold text-neutral-900 dark:text-neutral-100 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => deleteNote(activeNote.id)}
              title="Delete note"
              aria-label="Delete note"
              className="p-1 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <textarea
            value={activeNote.body}
            onChange={(e) => updateActive({ body: e.target.value })}
            placeholder="Write anything here—links, phone numbers, reminders, or study notes..."
            aria-label="Note body"
            className="flex-1 mt-3 w-full bg-transparent resize-none text-xs leading-relaxed text-neutral-800 dark:text-neutral-200 placeholder:text-neutral-400 focus:outline-none"
          />

          <div className="pt-3 mt-2 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={!currentTabUrl || currentTabUrl.startsWith('omara://')}
              onClick={insertCurrentPageLink}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40 rounded-lg transition-colors cursor-pointer disabled:cursor-default"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Add Page Link</span>
            </button>

            <button
              type="button"
              onClick={() => onExportNoteToWord(activeNote)}
              style={{ color: 'var(--omara-accent-text)' }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold hover:underline cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Open in Word</span>
            </button>
          </div>
        </div>
      )}
      </aside>
    </>
  );
}
