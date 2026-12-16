import React, { useEffect } from 'react';
import {
  Copy,
  Moon,
  Pin,
  RotateCw,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import type { BrowserTab } from '../types/browser';

interface TabContextMenuProps {
  x: number;
  y: number;
  tab: BrowserTab;
  isActive: boolean;
  canCloseOthers: boolean;
  canCloseToRight: boolean;
  onReload: () => void;
  onDuplicate: () => void;
  onTogglePin: () => void;
  onToggleMute: () => void;
  onSleepTab: () => void;
  onCloseOthers: () => void;
  onCloseToRight: () => void;
  onCloseTab: () => void;
  onCloseMenu: () => void;
}

export default function TabContextMenu({
  x,
  y,
  tab,
  isActive,
  canCloseOthers,
  canCloseToRight,
  onReload,
  onDuplicate,
  onTogglePin,
  onToggleMute,
  onSleepTab,
  onCloseOthers,
  onCloseToRight,
  onCloseTab,
  onCloseMenu,
}: TabContextMenuProps) {
  useEffect(() => {
    const dismiss = () => onCloseMenu();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMenu();
    };
    window.addEventListener('click', dismiss);
    window.addEventListener('contextmenu', dismiss);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', dismiss);
      window.removeEventListener('contextmenu', dismiss);
      window.removeEventListener('keydown', onKey);
    };
  }, [onCloseMenu]);

  // Keep menu cleanly inside viewport bounds
  const safeX = Math.min(x, Math.max(8, window.innerWidth - 224));
  const safeY = Math.min(y, Math.max(8, window.innerHeight - 290));

  const itemClass =
    'w-full px-3 py-1.5 text-left text-xs text-neutral-800 dark:text-neutral-100 hover:bg-black/6 dark:hover:bg-white/8 flex items-center gap-2.5 cursor-pointer disabled:opacity-40 disabled:cursor-default';

  return (
    <div
      role="menu"
      aria-label="Tab actions"
      onClick={(e) => e.stopPropagation()}
      style={{
        left: `${safeX}px`,
        top: `${safeY}px`,
        backgroundColor: 'var(--omara-ntp-surface)',
        borderColor: 'var(--omara-border)',
      }}
      className="omara-popover-enter fixed z-[95] w-52 rounded-xl border shadow-2xl py-1.5"
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onReload();
          onCloseMenu();
        }}
        className={itemClass}
      >
        <RotateCw className="w-3.5 h-3.5 opacity-75" />
        <span>Reload tab</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onDuplicate();
          onCloseMenu();
        }}
        className={itemClass}
      >
        <Copy className="w-3.5 h-3.5 opacity-75" />
        <span>Duplicate tab</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onTogglePin();
          onCloseMenu();
        }}
        className={itemClass}
      >
        <Pin className="w-3.5 h-3.5 opacity-75" />
        <span>{tab.pinned ? 'Unpin tab' : 'Pin tab'}</span>
      </button>

      {tab.kind === 'web' && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onToggleMute();
            onCloseMenu();
          }}
          className={itemClass}
        >
          {tab.isMuted ? (
            <Volume2 className="w-3.5 h-3.5 opacity-75" />
          ) : (
            <VolumeX className="w-3.5 h-3.5 opacity-75" />
          )}
          <span>{tab.isMuted ? 'Unmute site' : 'Mute site'}</span>
        </button>
      )}

      {tab.kind === 'web' && !isActive && !tab.sleeping && (
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onSleepTab();
            onCloseMenu();
          }}
          className={itemClass}
        >
          <Moon className="w-3.5 h-3.5 opacity-75" />
          <span>Sleep tab (Save RAM)</span>
        </button>
      )}

      <div
        className="my-1 border-t"
        style={{ borderColor: 'var(--omara-border)' }}
      />

      <button
        type="button"
        role="menuitem"
        disabled={!canCloseOthers}
        onClick={() => {
          onCloseOthers();
          onCloseMenu();
        }}
        className={itemClass}
      >
        <XCircle className="w-3.5 h-3.5 opacity-75" />
        <span>Close other tabs</span>
      </button>

      <button
        type="button"
        role="menuitem"
        disabled={!canCloseToRight}
        onClick={() => {
          onCloseToRight();
          onCloseMenu();
        }}
        className={itemClass}
      >
        <XCircle className="w-3.5 h-3.5 opacity-75" />
        <span>Close tabs to the right</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onCloseTab();
          onCloseMenu();
        }}
        className={`${itemClass} text-red-600 dark:text-red-400`}
      >
        <X className="w-3.5 h-3.5" />
        <span>Close tab</span>
      </button>
    </div>
  );
}
