import React from 'react';
import {
  Bookmark,
  Columns2,
  Download,
  EyeOff,
  Flame,
  History,
  KeyRound,
  Lock,
  Minus,
  Moon,
  Palette,
  Plus,
  Puzzle,
  Settings,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Sun,
} from 'lucide-react';
import { TextScale } from '../types/browser';

interface BrowserMenuPopoverProps {
  darkMode: boolean;
  ephemeral: boolean;
  bookmarksVisible: boolean;
  textScale: TextScale;
  splitOpen: boolean;
  notesOpen: boolean;
  aiPanelOpen: boolean;
  vpnConnected: boolean;
  vpnCity: string;
  anchorBottom?: boolean;
  onNewTab: () => void;
  onTogglePrivate: () => void;
  onOpenHistory: () => void;
  onOpenDownloads: () => void;
  onToggleBookmarksBar: () => void;
  onOpenPasswords: () => void;
  onOpenExtensions: () => void;
  onOpenShields: () => void;
  onOpenVpn: () => void;
  onChangeTextScale: (scale: TextScale) => void;
  onToggleAiPanel: () => void;
  onToggleSplit: () => void;
  onToggleNotes: () => void;
  onOpenCustomize: () => void;
  onToggleDarkMode: () => void;
  onOpenSettings: () => void;
  onClearAll: () => void;
  onClose: () => void;
}

export default function BrowserMenuPopover({
  darkMode,
  ephemeral,
  bookmarksVisible,
  textScale,
  splitOpen,
  notesOpen,
  aiPanelOpen,
  vpnConnected,
  vpnCity,
  anchorBottom = false,
  onNewTab,
  onTogglePrivate,
  onOpenHistory,
  onOpenDownloads,
  onToggleBookmarksBar,
  onOpenPasswords,
  onOpenExtensions,
  onOpenShields,
  onOpenVpn,
  onChangeTextScale,
  onToggleAiPanel,
  onToggleSplit,
  onToggleNotes,
  onOpenCustomize,
  onToggleDarkMode,
  onOpenSettings,
  onClearAll,
  onClose,
}: BrowserMenuPopoverProps) {
  const zoomPercent = textScale === 'normal' ? '100%' : textScale === 'large' ? '115%' : '130%';

  const stepZoom = (dir: -1 | 1) => {
    const order: TextScale[] = ['normal', 'large', 'xlarge'];
    const idx = order.indexOf(textScale);
    const nextIdx = Math.min(order.length - 1, Math.max(0, idx + dir));
    onChangeTextScale(order[nextIdx]);
  };

  const runAndClose = (fn: () => void) => () => {
    onClose();
    fn();
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      role="menu"
      aria-label="Omara browser menu"
      className={`absolute right-0 ${
        anchorBottom ? 'bottom-full mb-2' : 'top-full mt-2'
      } w-72 max-w-[calc(100vw-16px)] max-h-[74dvh] overflow-y-auto bg-white dark:bg-[#2b2b2b] border border-neutral-200 dark:border-[#3d3d3d] rounded-xl shadow-xl z-50 py-1.5 text-xs text-neutral-800 dark:text-neutral-100 select-none`}
    >
      {/* Tabs & Private */}
      <div className="px-1.5 space-y-0.5">
        <button
          type="button"
          onClick={runAndClose(onNewTab)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Plus className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
            <span>New tab</span>
          </span>
          <span className="text-[11px] text-neutral-400 font-mono">Ctrl+T</span>
        </button>

        <button
          type="button"
          onClick={runAndClose(onTogglePrivate)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <EyeOff className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
            <span>{ephemeral ? 'Exit Private Mode' : 'Private Mode'}</span>
          </span>
          <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            {ephemeral ? 'On' : 'Off'}
          </span>
        </button>
      </div>

      <div className="my-1.5 border-t border-neutral-200/80 dark:border-neutral-800" />

      {/* Core Chrome-familiar navigation items */}
      <div className="px-1.5 space-y-0.5">
        <button
          type="button"
          onClick={runAndClose(onOpenHistory)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <History className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
            <span>History</span>
          </span>
          <span className="text-[11px] text-neutral-400 font-mono">Ctrl+H</span>
        </button>

        <button
          type="button"
          onClick={runAndClose(onOpenDownloads)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Download className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
            <span>Downloads</span>
          </span>
          <span className="text-[11px] text-neutral-400 font-mono">Ctrl+J</span>
        </button>

        <button
          type="button"
          onClick={runAndClose(onToggleBookmarksBar)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Bookmark className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
            <span>Bookmarks bar</span>
          </span>
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {bookmarksVisible ? 'Shown' : 'Hidden'}
          </span>
        </button>

        <button
          type="button"
          onClick={runAndClose(onOpenPasswords)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Password Vault</span>
          </span>
          <span className="text-[11px] text-neutral-400">Offline</span>
        </button>

        <button
          type="button"
          onClick={runAndClose(onOpenExtensions)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Puzzle className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
            <span>Extensions</span>
          </span>
        </button>
      </div>

      <div className="my-1.5 border-t border-neutral-200/80 dark:border-neutral-800" />

      {/* Privacy & Workspace */}
      <div className="px-1.5 space-y-0.5">
        <button
          type="button"
          onClick={runAndClose(onOpenVpn)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Omara VPN</span>
          </span>
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {vpnConnected ? vpnCity : 'Off'}
          </span>
        </button>

        <button
          type="button"
          onClick={runAndClose(onOpenShields)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Ad Blocker & Privacy</span>
          </span>
        </button>

        <button
          type="button"
          onClick={runAndClose(onToggleAiPanel)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Sparkles className="w-4 h-4" style={{ color: 'var(--omara-accent)' }} />
            <span>AI Side Panel</span>
          </span>
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {aiPanelOpen ? 'Open' : 'Off'}
          </span>
        </button>

        <button
          type="button"
          onClick={runAndClose(onToggleSplit)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Columns2 className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
            <span>Split-Screen Docs</span>
          </span>
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {splitOpen ? 'Open' : 'Off'}
          </span>
        </button>

        <button
          type="button"
          onClick={runAndClose(onToggleNotes)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <StickyNote className="w-4 h-4 text-amber-500" />
            <span>Quick Sticky Notes</span>
          </span>
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
            {notesOpen ? 'Open' : 'Off'}
          </span>
        </button>
      </div>

      <div className="my-1.5 border-t border-neutral-200/80 dark:border-neutral-800" />

      {/* Chrome-style inline Zoom Row */}
      <div className="px-4 py-1.5 flex items-center justify-between gap-2">
        <span className="font-medium text-neutral-700 dark:text-neutral-200">Text zoom</span>
        <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 rounded-full px-1 py-0.5">
          <button
            type="button"
            onClick={() => stepZoom(-1)}
            disabled={textScale === 'normal'}
            aria-label="Decrease text size"
            className="p-1 rounded-full hover:bg-white dark:hover:bg-neutral-700 disabled:opacity-35 cursor-pointer disabled:cursor-default"
          >
            <Minus className="w-3 h-3" />
          </button>
          <span className="w-11 text-center font-mono tabular-nums text-[11px] font-medium">
            {zoomPercent}
          </span>
          <button
            type="button"
            onClick={() => stepZoom(1)}
            disabled={textScale === 'xlarge'}
            aria-label="Increase text size"
            className="p-1 rounded-full hover:bg-white dark:hover:bg-neutral-700 disabled:opacity-35 cursor-pointer disabled:cursor-default"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="my-1.5 border-t border-neutral-200/80 dark:border-neutral-800" />

      {/* Theme, Settings & Clear */}
      <div className="px-1.5 space-y-0.5">
        <button
          type="button"
          onClick={runAndClose(onOpenCustomize)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Palette className="w-4 h-4" style={{ color: 'var(--omara-accent)' }} />
            <span>Customize colors & theme</span>
          </span>
        </button>

        <button
          type="button"
          onClick={runAndClose(onToggleDarkMode)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            {darkMode ? (
              <Sun className="w-4 h-4 text-amber-500" />
            ) : (
              <Moon className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
            )}
            <span>{darkMode ? 'Switch to Light mode' : 'Switch to Dark mode'}</span>
          </span>
        </button>

        <button
          type="button"
          onClick={runAndClose(onOpenSettings)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Settings className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
            <span>Settings</span>
          </span>
        </button>

        <button
          type="button"
          onClick={runAndClose(onClearAll)}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Flame className="w-4 h-4" />
            <span>Delete browsing data</span>
          </span>
        </button>
      </div>
    </div>
  );
}
