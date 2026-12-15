import React, { useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  KeyRound,
  Languages,
  Lock,
  MoreHorizontal,
  PanelRight,
  Pin,
  PinOff,
  Puzzle,
  Scissors,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { ExtensionId, ExtensionMeta } from '../types/browser';

interface ExtensionsPopoverProps {
  extensions: ExtensionMeta[];
  currentHost: string | null;
  siteExtensionsAllowed: boolean;
  anchorBottom?: boolean;
  onToggleSiteAllowed: () => void;
  onOpenExtension: (id: ExtensionId) => void;
  onOpenInSidePanel: (pane: 'docs' | 'sheets' | 'vault') => void;
  onTogglePin: (id: ExtensionId) => void;
  onToggleExtension: (id: ExtensionId) => void;
  onOpenManageExtensions: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

const OFFLINE_ONLY_EXTENSIONS = new Set<ExtensionId>(['sheets', 'docs', 'vault']);

function getExtensionIcon(id: ExtensionId) {
  switch (id) {
    case 'shields':
      return <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    case 'vpn':
      return <Lock className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
    case 'translate':
      return <Languages className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
    case 'passwords':
      return <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    case 'downloads':
      return <Download className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
    case 'sheets':
      return <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    case 'docs':
      return <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
    case 'vault':
      return <FolderOpen className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
    case 'clipper':
      return <Scissors className="w-4 h-4 text-neutral-600 dark:text-neutral-300 shrink-0" />;
  }
}

export default function ExtensionsPopover({
  extensions,
  currentHost,
  siteExtensionsAllowed,
  anchorBottom = false,
  onToggleSiteAllowed,
  onOpenExtension,
  onOpenInSidePanel,
  onTogglePin,
  onToggleExtension,
  onOpenManageExtensions,
  onOpenSettings,
  onClose,
}: ExtensionsPopoverProps) {
  const [menuOpenFor, setMenuOpenFor] = useState<ExtensionId | null>(null);

  const enabledExtensions = extensions.filter((e) => e.enabled);
  const disabledCount = extensions.length - enabledExtensions.length;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`absolute right-0 ${
        anchorBottom ? 'bottom-11' : 'top-11'
      } z-50 w-80 max-w-[calc(100vw-16px)] max-h-[74dvh] flex flex-col bg-white dark:bg-[#2b2b2b] border border-neutral-200 dark:border-[#3d3d3d] rounded-xl shadow-xl overflow-hidden`}
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
        <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
          Extensions
        </span>
        {disabledCount > 0 && (
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
            {enabledExtensions.length}/{extensions.length} on
          </span>
        )}
      </div>

      {/* Per-site Permission Row */}
      <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-neutral-800 dark:text-neutral-200 truncate">
          {currentHost ? `Allow extensions on ${currentHost}` : 'Extensions active on all sites'}
        </span>
        {currentHost ? (
          <button
            type="button"
            role="switch"
            aria-checked={siteExtensionsAllowed}
            aria-label={`Allow extensions on ${currentHost}`}
            onClick={onToggleSiteAllowed}
            className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
              siteExtensionsAllowed ? 'bg-emerald-500' : 'bg-neutral-300 dark:bg-neutral-700'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                siteExtensionsAllowed ? 'translate-x-5.5' : 'translate-x-1'
              }`}
            />
          </button>
        ) : (
          <span className="text-[11px] text-neutral-400 dark:text-neutral-500 shrink-0">
            Local tab
          </span>
        )}
      </div>

      {/* Extension Rows */}
      <div className="max-h-[340px] overflow-y-auto py-1.5">
        {enabledExtensions.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
            All extensions are turned off. Open Manage extensions to turn them back on.
          </div>
        ) : (
          enabledExtensions.map((ext) => {
            const isOfflineOnly = OFFLINE_ONLY_EXTENSIONS.has(ext.id);
            const accessLabel = isOfflineOnly
              ? 'No access needed'
              : currentHost && !siteExtensionsAllowed
                ? 'Paused on this site'
                : 'Allowed on all sites';
            const sidePanelKind: 'docs' | 'sheets' | 'vault' | null =
              ext.id === 'docs' || ext.id === 'sheets' || ext.id === 'vault' ? ext.id : null;
            const isMenuOpen = menuOpenFor === ext.id;

            return (
              <div key={ext.id} className="relative">
                <div className="group flex items-center justify-between gap-2 px-3 py-2 hover:bg-neutral-100/80 dark:hover:bg-neutral-800/70 transition-colors">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpenFor(null);
                      onOpenExtension(ext.id);
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center shrink-0">
                      {getExtensionIcon(ext.id)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                        {ext.name}
                      </div>
                      <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                        {accessLabel}
                      </div>
                    </div>
                  </button>

                  {/* Right Compact Action Icons (Side panel, Pin, More) */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    {sidePanelKind && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenInSidePanel(sidePanelKind);
                          onClose();
                        }}
                        title={`Open ${ext.shortName} in side panel`}
                        aria-label={`Open ${ext.name} in side panel`}
                        className="p-1.5 rounded-md text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-200/70 dark:hover:bg-neutral-700/70 transition-colors cursor-pointer"
                      >
                        <PanelRight className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onTogglePin(ext.id)}
                      title={ext.pinned ? 'Unpin from toolbar' : 'Pin to toolbar'}
                      aria-label={ext.pinned ? `Unpin ${ext.name}` : `Pin ${ext.name}`}
                      className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                        ext.pinned
                          ? 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60'
                          : 'text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-200/70 dark:hover:bg-neutral-700/70'
                      }`}
                    >
                      {ext.pinned ? (
                        <PinOff className="w-3.5 h-3.5" />
                      ) : (
                        <Pin className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setMenuOpenFor(isMenuOpen ? null : ext.id)}
                      title="More actions"
                      aria-label={`More actions for ${ext.name}`}
                      className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                        isMenuOpen
                          ? 'text-neutral-900 dark:text-neutral-100 bg-neutral-200/80 dark:bg-neutral-700'
                          : 'text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-neutral-200/70 dark:hover:bg-neutral-700/70'
                      }`}
                    >
                      <MoreHorizontal className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Inline More Actions Menu */}
                {isMenuOpen && (
                  <div className="mx-3 mb-2 p-1 rounded-lg bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 flex flex-col text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpenFor(null);
                        onOpenExtension(ext.id);
                      }}
                      className="text-left px-2.5 py-1.5 rounded-md text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
                    >
                      Open {ext.shortName}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onTogglePin(ext.id);
                        setMenuOpenFor(null);
                      }}
                      className="text-left px-2.5 py-1.5 rounded-md text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
                    >
                      {ext.pinned ? 'Unpin from toolbar' : 'Pin to toolbar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onToggleExtension(ext.id);
                        setMenuOpenFor(null);
                      }}
                      className="text-left px-2.5 py-1.5 rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                    >
                      Turn off extension
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer Actions */}
      <div className="border-t border-neutral-200 dark:border-neutral-800 py-1.5 bg-[#f7f7f7]/60 dark:bg-[#1e1e1e]/40">
        <button
          type="button"
          onClick={() => {
            onOpenManageExtensions();
            onClose();
          }}
          className="w-full flex items-center gap-3 px-4 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer text-left"
        >
          <Puzzle className="w-4 h-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
          <span>Manage extensions</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onClose();
          }}
          className="w-full flex items-center gap-3 px-4 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer text-left"
        >
          <SlidersHorizontal className="w-4 h-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
          <span>Customize toolbar & layout</span>
        </button>
      </div>
    </div>
  );
}
