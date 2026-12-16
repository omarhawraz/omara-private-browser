import React, { useState } from 'react';
import {
  Bookmark,
  Check,
  Columns2,
  EyeOff,
  Flame,
  Home,
  Languages,
  Layout,
  Lock,
  Moon,
  Palette,
  Pin,
  Pipette,
  Plus,
  Puzzle,
  RotateCcw,
  Rows2,
  Search,
  Settings,
  ShieldCheck,
  StickyNote,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  BookmarkItem,
  BrowserLayoutConfig,
  BrowserThemeId,
  ExtensionId,
  ExtensionMeta,
  FavoritesPosition,
  NewTabStyle,
  SearchEngineConfig,
  ShieldConfig,
  SidebarWidth,
  SplitDirection,
  TabsPosition,
  TextScale,
  ToolbarPosition,
  TranslationConfig,
  UiDensity,
  VpnConfig,
} from '../types/browser';
import {
  ACCENT_THEMES,
  DEFAULT_LAYOUT_CONFIG,
  LAYOUT_PRESETS,
  SEARCH_ENGINE_PRESETS,
  TRANSLATION_LANGUAGES,
  VPN_NODES,
} from '../utils/storage';
import { BROWSER_THEME_PRESETS, normalizeHex } from '../utils/browserTheme';

type SettingsSection =
  | 'search'
  | 'layout'
  | 'appearance'
  | 'home'
  | 'privacy'
  | 'translate'
  | 'extensions';

interface SettingsViewProps {
  layout: BrowserLayoutConfig;
  darkMode: boolean;
  textScale: TextScale;
  ephemeral: boolean;
  shields: ShieldConfig;
  vpn: VpnConfig;
  searchEngineConfig: SearchEngineConfig;
  translationConfig: TranslationConfig;
  extensions: ExtensionMeta[];
  bookmarks: BookmarkItem[];
  splitOpen: boolean;
  notesOpen: boolean;
  initialSection?: SettingsSection;
  onUpdateLayout: (next: BrowserLayoutConfig) => void;
  onToggleDarkMode: (dark: boolean) => void;
  onChangeTextScale: (scale: TextScale) => void;
  onToggleEphemeral: (ephemeral: boolean) => void;
  onUpdateShields: (next: ShieldConfig) => void;
  onUpdateVpn: (next: VpnConfig) => void;
  onUpdateSearchEngine: (next: SearchEngineConfig) => void;
  onUpdateTranslation: (next: TranslationConfig) => void;
  onToggleExtension: (id: ExtensionId) => void;
  onTogglePinExtension: (id: ExtensionId) => void;
  onUpdateBookmarks: (next: BookmarkItem[]) => void;
  onToggleSplitPreview: () => void;
  onToggleNotesPreview: () => void;
  onResetLayout: () => void;
  onClearAllData: () => void;
}

function LayoutMiniWireframe({
  tabsPosition,
  toolbarPosition,
  splitDirection,
  notesSide,
  favoritesPosition,
}: {
  tabsPosition: TabsPosition;
  toolbarPosition: ToolbarPosition;
  splitDirection: SplitDirection;
  notesSide: 'left' | 'right';
  favoritesPosition: FavoritesPosition;
}) {
  const isVerticalTabs = tabsPosition === 'left' || tabsPosition === 'right';

  const toolbarStrip = (
    <div className="h-2.5 w-full bg-neutral-200 dark:bg-neutral-700 rounded-xs flex items-center px-1 gap-0.5 shrink-0">
      <div className="w-1 h-1 rounded-full bg-neutral-400 dark:bg-neutral-500" />
      <div className="w-1 h-1 rounded-full bg-neutral-400 dark:bg-neutral-500" />
      <div className="flex-1 h-1 bg-white dark:bg-[#262626] rounded-xs mx-0.5" />
    </div>
  );

  const horizontalTabs = (
    <div className="h-2 w-full bg-neutral-300/80 dark:bg-neutral-800 rounded-xs flex items-center gap-0.5 px-1 shrink-0">
      <div className="w-5 h-1.5 bg-sky-500/80 rounded-xs" />
      <div className="w-4 h-1 bg-neutral-400/60 dark:bg-neutral-600 rounded-xs" />
    </div>
  );

  const favBar =
    favoritesPosition === 'top' ? (
      <div className="h-1.5 w-full bg-neutral-100 dark:bg-neutral-800/80 rounded-xs shrink-0" />
    ) : null;

  const verticalTabBar = (
    <div className="w-6 h-full bg-neutral-300/80 dark:bg-neutral-800 rounded-xs p-0.5 flex flex-col gap-0.5 shrink-0">
      <div className="h-1.5 w-full bg-sky-500/80 rounded-xs" />
      <div className="h-1 w-4/5 bg-neutral-400/70 dark:bg-neutral-600 rounded-xs" />
      <div className="h-1 w-3/4 bg-neutral-400/50 dark:bg-neutral-600 rounded-xs" />
    </div>
  );

  const contentArea = (
    <div className="flex-1 min-w-0 min-h-0 flex gap-0.5">
      {notesSide === 'left' && (
        <div className="w-2.5 h-full bg-amber-300/70 dark:bg-amber-700/60 rounded-xs shrink-0" />
      )}
      <div
        className={`flex-1 min-w-0 min-h-0 flex gap-0.5 ${
          splitDirection === 'vertical' ? 'flex-col' : 'flex-row'
        }`}
      >
        <div className="flex-1 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-700 rounded-xs" />
        <div className="flex-1 bg-neutral-100 dark:bg-neutral-800/70 border border-neutral-200 dark:border-neutral-700 rounded-xs" />
      </div>
      {notesSide === 'right' && (
        <div className="w-2.5 h-full bg-amber-300/70 dark:bg-amber-700/60 rounded-xs shrink-0" />
      )}
    </div>
  );

  return (
    <div className="w-full h-16 p-1.5 rounded-lg bg-neutral-100 dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 flex flex-col gap-0.5 overflow-hidden">
      {tabsPosition === 'top' && horizontalTabs}
      {toolbarPosition === 'top' && toolbarStrip}
      {toolbarPosition === 'top' && favBar}
      <div className="flex-1 min-h-0 flex gap-0.5">
        {tabsPosition === 'left' && verticalTabBar}
        {contentArea}
        {tabsPosition === 'right' && verticalTabBar}
      </div>
      {toolbarPosition === 'bottom' && favBar}
      {toolbarPosition === 'bottom' && toolbarStrip}
      {tabsPosition === 'bottom' && horizontalTabs}
      {!isVerticalTabs && null}
    </div>
  );
}

function ToggleSwitch({
  checked,
  onChange,
  accentSwitchBg,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  accentSwitchBg: string;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
        checked ? accentSwitchBg : 'bg-neutral-300 dark:bg-neutral-700'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export default function SettingsView({
  layout,
  darkMode,
  textScale,
  ephemeral,
  shields,
  vpn,
  searchEngineConfig,
  translationConfig,
  extensions,
  bookmarks,
  splitOpen,
  notesOpen,
  initialSection,
  onUpdateLayout,
  onToggleDarkMode,
  onChangeTextScale,
  onToggleEphemeral,
  onUpdateShields,
  onUpdateVpn,
  onUpdateSearchEngine,
  onUpdateTranslation,
  onToggleExtension,
  onTogglePinExtension,
  onUpdateBookmarks,
  onToggleSplitPreview,
  onToggleNotesPreview,
  onResetLayout,
  onClearAllData,
}: SettingsViewProps) {
  const [section, setSection] = useState<SettingsSection>(initialSection || 'search');
  const [newBmTitle, setNewBmTitle] = useState('');
  const [newBmUrl, setNewBmUrl] = useState('');
  const [domainDraft, setDomainDraft] = useState('');

  const accent = ACCENT_THEMES[layout.accentColor] || ACCENT_THEMES.sky;

  const setLayoutPart = <K extends keyof BrowserLayoutConfig>(
    key: K,
    value: BrowserLayoutConfig[K]
  ) => {
    onUpdateLayout({ ...layout, [key]: value });
  };

  const applyPreset = (partial: Partial<BrowserLayoutConfig>) => {
    onUpdateLayout({ ...layout, ...partial });
  };

  const handleAddBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newBmTitle.trim();
    const rawUrl = newBmUrl.trim();
    if (!title || !rawUrl) return;
    const url =
      rawUrl.startsWith('omara://') || /^https?:\/\//i.test(rawUrl)
        ? rawUrl
        : `https://${rawUrl}`;
    onUpdateBookmarks([
      ...bookmarks,
      { id: `bm-${Date.now()}`, title: title.slice(0, 28), url },
    ]);
    setNewBmTitle('');
    setNewBmUrl('');
  };

  const handleAddBlockedDomain = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = domainDraft.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!cleaned || shields.customBlockedDomains.includes(cleaned)) return;
    onUpdateShields({
      ...shields,
      customBlockedDomains: [cleaned, ...shields.customBlockedDomains],
    });
    setDomainDraft('');
  };

  const navItems: { id: SettingsSection; label: string; icon: React.ReactNode }[] = [
    { id: 'search', label: 'Search Engine', icon: <Search className="w-4 h-4" /> },
    { id: 'privacy', label: 'Privacy, Ad Block & VPN', icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'layout', label: 'Layout & Workspace', icon: <Layout className="w-4 h-4" /> },
    { id: 'appearance', label: 'Appearance & Reading', icon: <Palette className="w-4 h-4" /> },
    { id: 'home', label: 'Home & Favorites', icon: <Home className="w-4 h-4" /> },
    { id: 'translate', label: 'Page Translator', icon: <Languages className="w-4 h-4" /> },
    { id: 'extensions', label: 'Extensions & Reset', icon: <Puzzle className="w-4 h-4" /> },
  ];

  const isVerticalTabs = layout.tabsPosition === 'left' || layout.tabsPosition === 'right';

  return (
    <div className="h-full flex flex-col md:flex-row bg-[#f7f7f7] dark:bg-[#1e1e1e] overflow-hidden">
      {/* Settings Category Navigation: horizontal scrollable strip on mobile, left sidebar on tablet/desktop */}
      <aside className="w-full md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-black/10 dark:border-white/10 bg-white dark:bg-[#262626] p-3 md:p-4 flex flex-col justify-between overflow-x-auto md:overflow-y-auto">
        <div>
          <div className="hidden md:flex items-center gap-2 px-2 pb-4 border-b border-black/10 dark:border-white/10">
            <Settings className="w-4 h-4 text-neutral-700 dark:text-neutral-200" />
            <div>
              <h1 className="text-sm font-bold text-neutral-900 dark:text-neutral-50">
                Omara Settings
              </h1>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Customize every part live
              </p>
            </div>
          </div>

          <nav className="flex md:flex-col gap-1 md:mt-3 md:space-y-1 overflow-x-auto">
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`shrink-0 md:w-full flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer text-left whitespace-nowrap ${
                    active
                      ? accent.activeBorder + ' border font-semibold'
                      : 'text-neutral-600 dark:text-neutral-400 hover:bg-black/5 dark:hover:bg-white/8 hover:text-neutral-900 dark:hover:text-neutral-100 border border-transparent'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden md:block pt-4 mt-4 border-t border-black/10 dark:border-white/10 space-y-1.5">
          <button
            type="button"
            onClick={onResetLayout}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/8 rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Layout Defaults</span>
          </button>
        </div>
      </aside>

      {/* Main Settings Content Panel */}
      <div className="flex-1 min-w-0 overflow-y-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="max-w-3xl mx-auto">
          {/* SECTION 1: LAYOUT & WORKSPACE */}
          {section === 'layout' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-neutral-200 dark:border-neutral-800">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
                    Layout & Workspace Customizer
                  </h2>
                  <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                    Arrange Omara horizontally, vertically, top-down, or bottom-docked. Every change updates your browser immediately.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleSplitPreview}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      splitOpen
                        ? accent.activeBorder
                        : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#262626] text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    {layout.splitDirection === 'vertical' ? (
                      <Rows2 className="w-3.5 h-3.5" />
                    ) : (
                      <Columns2 className="w-3.5 h-3.5" />
                    )}
                    <span>{splitOpen ? 'Close Split View' : 'Preview Split View'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleNotesPreview}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      notesOpen
                        ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                        : 'border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#262626] text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    <span>{notesOpen ? 'Hide Notes' : 'Preview Notes'}</span>
                  </button>
                </div>
              </div>

              {/* One-Click Presets */}
              <div>
                <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 mb-3">
                  Quick Layout Presets
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {LAYOUT_PRESETS.map((preset) => {
                    const previewCfg = { ...DEFAULT_LAYOUT_CONFIG, ...preset.config };
                    const isMatch =
                      layout.tabsPosition === previewCfg.tabsPosition &&
                      layout.toolbarPosition === previewCfg.toolbarPosition &&
                      layout.splitDirection === previewCfg.splitDirection &&
                      layout.favoritesPosition === previewCfg.favoritesPosition;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.config)}
                        className={`text-left p-3 rounded-xl border transition-colors cursor-pointer bg-white dark:bg-[#262626] ${
                          isMatch
                            ? accent.activeBorder
                            : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
                        }`}
                      >
                        <LayoutMiniWireframe
                          tabsPosition={previewCfg.tabsPosition}
                          toolbarPosition={previewCfg.toolbarPosition}
                          splitDirection={previewCfg.splitDirection}
                          notesSide={previewCfg.notesSide}
                          favoritesPosition={previewCfg.favoritesPosition}
                        />
                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                            {preset.name}
                          </span>
                          {isMatch && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-neutral-500 dark:text-neutral-400">
                          {preset.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Individual Part Controls */}
              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl divide-y divide-neutral-200 dark:divide-neutral-800">
                {/* Tabs Position */}
                <div className="p-5">
                  <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Tab Bar Layout (Horizontal or Vertical)
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Place your open tabs across the top, stacked vertically on the left or right sidebar, or docked at the bottom.
                  </p>
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'top', label: 'Horizontal Top' },
                        { id: 'left', label: 'Vertical Left' },
                        { id: 'right', label: 'Vertical Right' },
                        { id: 'bottom', label: 'Horizontal Bottom' },
                      ] as { id: TabsPosition; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLayoutPart('tabsPosition', opt.id)}
                        className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          layout.tabsPosition === opt.id
                            ? accent.activeBorder
                            : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-[#f7f7f7] dark:hover:bg-neutral-800/70'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sidebar Width (when vertical tabs active) */}
                {isVerticalTabs && (
                  <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        Vertical Sidebar Width
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                        Choose how wide your vertical tab sidebar should be.
                      </div>
                    </div>
                    <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-800 rounded-lg">
                      {(
                        [
                          { id: 'compact', label: 'Compact' },
                          { id: 'normal', label: 'Standard' },
                          { id: 'wide', label: 'Wide' },
                        ] as { id: SidebarWidth; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setLayoutPart('sidebarWidth', opt.id)}
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                            layout.sidebarWidth === opt.id
                              ? 'bg-white dark:bg-[#1e1e1e] text-neutral-900 dark:text-neutral-100 shadow-xs'
                              : 'text-neutral-600 dark:text-neutral-400'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Address Bar Position */}
                <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Address & Extensions Bar Position
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Keep navigation and extensions at the top, or move them to the bottom for easy thumb and trackpad reach.
                    </div>
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-800 rounded-lg">
                    {(
                      [
                        { id: 'top', label: 'Top Bar' },
                        { id: 'bottom', label: 'Bottom Bar' },
                      ] as { id: ToolbarPosition; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLayoutPart('toolbarPosition', opt.id)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          layout.toolbarPosition === opt.id
                            ? 'bg-white dark:bg-[#1e1e1e] text-neutral-900 dark:text-neutral-100 shadow-xs'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Favorites Bar Placement */}
                <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Favorites Bar Placement
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Show favorites in a horizontal strip, tucked inside your vertical tab sidebar, or hide them completely.
                    </div>
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-800 rounded-lg">
                    {(
                      [
                        { id: 'top', label: 'Horizontal Strip' },
                        { id: 'sidebar', label: 'In Sidebar' },
                        { id: 'hidden', label: 'Hidden' },
                      ] as { id: FavoritesPosition; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLayoutPart('favoritesPosition', opt.id)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          layout.favoritesPosition === opt.id
                            ? 'bg-white dark:bg-[#1e1e1e] text-neutral-900 dark:text-neutral-100 shadow-xs'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Split-Screen Orientation */}
                <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Split-Screen Direction
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Arrange your web page and Word/Excel workspace side-by-side (horizontal) or stacked top-and-bottom (vertical).
                    </div>
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-800 rounded-lg">
                    {(
                      [
                        { id: 'horizontal', label: 'Side by Side' },
                        { id: 'vertical', label: 'Top & Bottom' },
                      ] as { id: SplitDirection; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLayoutPart('splitDirection', opt.id)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          layout.splitDirection === opt.id
                            ? 'bg-white dark:bg-[#1e1e1e] text-neutral-900 dark:text-neutral-100 shadow-xs'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sticky Notes Side */}
                <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Sticky Notes Sidebar Edge
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Choose which side of the screen your Quick Sticky Notes drawer slides open on.
                    </div>
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-800 rounded-lg">
                    {(
                      [
                        { id: 'left', label: 'Left Side' },
                        { id: 'right', label: 'Right Side' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLayoutPart('notesSide', opt.id)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          layout.notesSide === opt.id
                            ? 'bg-white dark:bg-[#1e1e1e] text-neutral-900 dark:text-neutral-100 shadow-xs'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Toolbar Density */}
                <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Interface Spacing
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Pick compact bars to maximize page space, or spacious buttons for effortless clicking.
                    </div>
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-800 rounded-lg">
                    {(
                      [
                        { id: 'compact', label: 'Compact' },
                        { id: 'comfortable', label: 'Comfortable' },
                        { id: 'spacious', label: 'Spacious' },
                      ] as { id: UiDensity; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLayoutPart('density', opt.id)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          layout.density === opt.id
                            ? 'bg-white dark:bg-[#1e1e1e] text-neutral-900 dark:text-neutral-100 shadow-xs'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Show Extension Text Labels */}
                <div className="p-5 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Show Labels on Toolbar Buttons
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Turn off to keep pinned extensions and workspace buttons icon-only for a cleaner bar.
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={layout.showExtensionLabels}
                    onChange={() =>
                      setLayoutPart('showExtensionLabels', !layout.showExtensionLabels)
                    }
                    accentSwitchBg={accent.switchBg}
                    label="Toggle toolbar button labels"
                  />
                </div>
              </div>
            </div>
          )}

          {/* SECTION 2: APPEARANCE & READING */}
          {section === 'appearance' && (
            <div className="space-y-6">
              <div className="pb-5 border-b border-neutral-200 dark:border-neutral-800">
                <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
                  Appearance & Reading Comfort
                </h2>
                <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                  Choose your favorite colors, light or dark look, text size, and default website view.
                </p>
              </div>

              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl divide-y divide-neutral-200 dark:divide-neutral-800">
                {/* Light / Dark Mode */}
                <div className="p-5">
                  <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Theme Mode
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => onToggleDarkMode(false)}
                      className={`flex items-center gap-3 p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        !darkMode
                          ? accent.activeBorder
                          : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
                      }`}
                    >
                      <Sun className="w-5 h-5 shrink-0" />
                      <div>
                        <div className="text-xs font-semibold">Light Paper</div>
                        <div className="text-[11px] opacity-75">Crisp daytime brightness</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleDarkMode(true)}
                      className={`flex items-center gap-3 p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        darkMode
                          ? accent.activeBorder
                          : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
                      }`}
                    >
                      <Moon className="w-5 h-5 shrink-0" />
                      <div>
                        <div className="text-xs font-semibold">Calm Dark</div>
                        <div className="text-[11px] opacity-75">Easy on eyes at night</div>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Browser Color Theme (Presets + Custom Color Picker) */}
                <div className="p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        Browser Color & Theme
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                        Recolor the tab strip, toolbar, address bar, and accents — choose a preset or pick any custom shade.
                      </div>
                    </div>
                    <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300 shrink-0">
                      {layout.themeId === 'custom'
                        ? layout.customThemeColor.toUpperCase()
                        : BROWSER_THEME_PRESETS.find(
                            (p) =>
                              p.id === (layout.themeId === 'amber' ? 'default' : layout.themeId)
                          )?.name || 'Warm Sand'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {BROWSER_THEME_PRESETS.map((preset) => {
                      const activeThemeId =
                        !layout.themeId || layout.themeId === 'amber' ? 'default' : layout.themeId;
                      const selected = activeThemeId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            setLayoutPart('themeId', preset.id as BrowserThemeId)
                          }
                          title={preset.name}
                          className="flex flex-col items-center gap-1.5 group cursor-pointer"
                        >
                          <span
                            className={`w-10 h-10 rounded-xl overflow-hidden flex items-center justify-center transition-transform group-hover:scale-105 ${
                              selected
                                ? 'ring-2 ring-offset-2 ring-neutral-900 dark:ring-white dark:ring-offset-neutral-900'
                                : 'ring-1 ring-neutral-300 dark:ring-neutral-700'
                            }`}
                            style={{
                              background: `linear-gradient(135deg, ${preset.swatchFrame} 48%, ${preset.swatchAccent} 48%)`,
                            }}
                          >
                            {selected && (
                              <span className="w-5 h-5 rounded-md bg-white/95 text-neutral-900 flex items-center justify-center shadow-xs">
                                <Check className="w-3 h-3 stroke-[2.5]" />
                              </span>
                            )}
                          </span>
                          <span className="text-[11px] text-neutral-600 dark:text-neutral-400">
                            {preset.name.split(' ')[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom Color Picker */}
                  <div className="p-3.5 rounded-xl bg-[#f7f7f7] dark:bg-[#1e1e1e]/70 border border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <label
                        className="relative w-10 h-10 rounded-full overflow-hidden border border-neutral-300 dark:border-neutral-700 cursor-pointer shrink-0 flex items-center justify-center"
                        style={{
                          backgroundColor: normalizeHex(layout.customThemeColor),
                        }}
                      >
                        <Pipette className="w-4 h-4 text-white drop-shadow-xs pointer-events-none" />
                        <input
                          type="color"
                          value={normalizeHex(layout.customThemeColor)}
                          onChange={(e) =>
                            onUpdateLayout({
                              ...layout,
                              themeId: 'custom',
                              customThemeColor: normalizeHex(e.target.value),
                            })
                          }
                          aria-label="Pick custom browser color"
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        />
                      </label>
                      <div>
                        <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                          Custom Browser Color
                        </div>
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Click the color circle or enter any hex code to style the entire browser.
                        </div>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={layout.customThemeColor || '#1a73e8'}
                      onChange={(e) => {
                        const raw = e.target.value;
                        onUpdateLayout({
                          ...layout,
                          themeId: 'custom',
                          customThemeColor: raw,
                        });
                      }}
                      maxLength={7}
                      aria-label="Custom theme hex color"
                      className="w-24 px-2.5 py-1.5 text-xs font-mono uppercase bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100 text-center focus:outline-none"
                    />
                  </div>
                </div>

                {/* New Tab Background Style */}
                <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      New Tab Background Style
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Keep New Tab pages minimal white/dark, tinted to your browser color, or with a soft top glow.
                    </div>
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-800 rounded-lg">
                    {(
                      [
                        { id: 'clean', label: 'Minimal' },
                        { id: 'tinted', label: 'Theme Tint' },
                        { id: 'gradient', label: 'Soft Glow' },
                      ] as { id: NewTabStyle; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLayoutPart('newTabStyle', opt.id)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          (layout.newTabStyle || 'clean') === opt.id
                            ? 'bg-white dark:bg-[#1e1e1e] text-neutral-900 dark:text-neutral-100 shadow-xs'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Reading Text Size */}
                <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Reading Text Size
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Make articles larger and easier to read across every website you open.
                    </div>
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-neutral-100 dark:bg-neutral-800 rounded-lg">
                    {(
                      [
                        { id: 'normal', label: 'Standard (Aa)' },
                        { id: 'large', label: 'Large (Aa+)' },
                        { id: 'xlarge', label: 'Extra Large (Aa++)' },
                      ] as { id: TextScale; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeTextScale(opt.id)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          textScale === opt.id
                            ? 'bg-white dark:bg-[#1e1e1e] text-neutral-900 dark:text-neutral-100 shadow-xs'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 3: HOME & FAVORITES */}
          {section === 'home' && (
            <div className="space-y-6">
              <div className="pb-5 border-b border-neutral-200 dark:border-neutral-800">
                <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
                  Home Page & Favorites
                </h2>
                <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                  Decide what appears on every new tab and organize your favorite quick links.
                </p>
              </div>

              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl divide-y divide-neutral-200 dark:divide-neutral-800">
                {[
                  {
                    key: 'homeShowStats' as const,
                    title: 'Show Privacy Counter Strip on Home Page',
                    desc: 'Displays live counts of ads blocked, trackers stopped, cleaned links, and active VPN location.',
                  },
                  {
                    key: 'homeShowTools' as const,
                    title: 'Show Everyday Tools Grid on Home Page',
                    desc: 'Displays quick cards for Excel Studio, Word Studio, My Files, and Ad Blocker.',
                  },
                  {
                    key: 'homeShowDropzone' as const,
                    title: 'Show Local File Dropzone on Home Page',
                    desc: 'Lets you drag and drop .xlsx, .docx, .csv, or .pdf files straight onto a new tab.',
                  },
                ].map((item) => (
                  <div key={item.key} className="p-5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        {item.title}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                        {item.desc}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={layout[item.key]}
                      onChange={() => setLayoutPart(item.key, !layout[item.key])}
                      accentSwitchBg={accent.switchBg}
                      label={item.title}
                    />
                  </div>
                ))}
              </div>

              {/* Favorites Manager */}
              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
                <div className="flex items-center gap-2">
                  <Bookmark className="w-4 h-4 text-amber-500" />
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Manage Favorites
                  </h3>
                </div>
                <form
                  onSubmit={handleAddBookmark}
                  className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-2"
                >
                  <input
                    type="text"
                    value={newBmTitle}
                    onChange={(e) => setNewBmTitle(e.target.value)}
                    placeholder="Label (e.g., BBC News)"
                    className="sm:col-span-4 px-3 py-2 text-xs bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newBmUrl}
                    onChange={(e) => setNewBmUrl(e.target.value)}
                    placeholder="Website (e.g., bbc.com)"
                    className="sm:col-span-6 px-3 py-2 text-xs font-mono bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className={`sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${accent.activeBtn}`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </form>

                <div className="mt-4 divide-y divide-neutral-200 dark:divide-neutral-800 border-t border-neutral-200 dark:border-neutral-800">
                  {bookmarks.map((bm) => (
                    <div
                      key={bm.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-neutral-900 dark:text-neutral-100 truncate">
                          {bm.title}
                        </div>
                        <div className="text-[11px] font-mono text-neutral-500 truncate">
                          {bm.url}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateBookmarks(bookmarks.filter((item) => item.id !== bm.id))
                        }
                        aria-label={`Remove ${bm.title}`}
                        className="p-1 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SECTION 4: PRIVACY, AD BLOCKER & VPN */}
          {section === 'privacy' && (
            <div className="space-y-6">
              <div className="pb-5 border-b border-neutral-200 dark:border-neutral-800">
                <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
                  Privacy, Ad Blocker & VPN
                </h2>
                <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                  Fine-tune ad blocking, Family-Safe Mode, Private Mode, and your built-in VPN connection.
                </p>
              </div>

              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl divide-y divide-neutral-200 dark:divide-neutral-800">
                <div className="p-5 flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <EyeOff className="w-4 h-4 text-neutral-500 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        Private Mode (Zero Device Storage)
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                        When on, Omara does not save changes, notes, or files to this device.
                      </div>
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={ephemeral}
                    onChange={() => onToggleEphemeral(!ephemeral)}
                    accentSwitchBg={accent.switchBg}
                    label="Toggle Private Mode"
                  />
                </div>

                {[
                  {
                    key: 'enabled' as const,
                    title: 'Omara Ad Blocker (Master Switch)',
                    desc: 'Strip ads, trackers, and pop-ups across all open tabs.',
                  },
                  {
                    key: 'blockAds' as const,
                    title: 'Block Ads & Sponsored Boxes',
                    desc: 'Removes banners, ad scripts, and sponsored widgets.',
                  },
                  {
                    key: 'blockTrackers' as const,
                    title: 'Stop Hidden Trackers & Analytics',
                    desc: 'Blocks invisible tracking pixels and behavioral scripts.',
                  },
                  {
                    key: 'blockCookieNags' as const,
                    title: 'Hide Cookie Pop-Up Walls',
                    desc: 'Removes cookie consent overlays automatically.',
                  },
                  {
                    key: 'stripUtm' as const,
                    title: 'Clean Tracking Parameters from Links',
                    desc: 'Strips utm_* and click-tracking codes from web addresses.',
                  },
                  {
                    key: 'httpsOnly' as const,
                    title: 'Always Upgrade to Secure HTTPS',
                    desc: 'Automatically switches plain http:// addresses to https://.',
                  },
                  {
                    key: 'familySafe' as const,
                    title: 'Family-Safe Mode (Kids & Home)',
                    desc: 'Turns on SafeSearch and blocks adult or gambling websites.',
                  },
                ].map((rule) => (
                  <div key={rule.key} className="p-5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        {rule.title}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                        {rule.desc}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={shields[rule.key]}
                      onChange={() =>
                        onUpdateShields({ ...shields, [rule.key]: !shields[rule.key] })
                      }
                      accentSwitchBg="bg-emerald-600"
                      label={rule.title}
                    />
                  </div>
                ))}
              </div>

              {/* VPN Settings Card */}
              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Omara VPN Controls
                    </h3>
                  </div>
                  <ToggleSwitch
                    checked={vpn.connected}
                    onChange={() => onUpdateVpn({ ...vpn, connected: !vpn.connected })}
                    accentSwitchBg={accent.switchBg}
                    label="Toggle VPN"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
                      VPN Location
                    </label>
                    <select
                      aria-label="VPN location"
                      value={vpn.selectedNodeId}
                      onChange={(e) =>
                        onUpdateVpn({ ...vpn, selectedNodeId: e.target.value, connected: true })
                      }
                      className="w-full px-3 py-2 bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100"
                    >
                      {VPN_NODES.map((node) => (
                        <option key={node.id} value={node.id}>
                          {node.city}, {node.country} ({node.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
                      Safe DNS Provider
                    </label>
                    <select
                      aria-label="Safe DNS provider"
                      value={vpn.dnsProvider}
                      onChange={(e) =>
                        onUpdateVpn({
                          ...vpn,
                          dnsProvider: e.target.value as VpnConfig['dnsProvider'],
                        })
                      }
                      className="w-full px-3 py-2 bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100"
                    >
                      <option value="Automatic (Cloudflare + System DNS)">
                        Automatic (Cloudflare + System Fallback)
                      </option>
                      <option value="System DNS (Fastest)">System DNS (Fastest)</option>
                      <option value="Cloudflare 1.1.1.1">Cloudflare 1.1.1.1</option>
                      <option value="Quad9 (No-Log)">Quad9 (No-Log)</option>
                      <option value="Mullvad DNS (Ad-Block)">Mullvad DNS (Ad-Block)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Custom Blocked Websites */}
              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  Custom Blocked Websites
                </h3>
                <form onSubmit={handleAddBlockedDomain} className="mt-3 flex items-center gap-2">
                  <input
                    type="text"
                    value={domainDraft}
                    onChange={(e) => setDomainDraft(e.target.value)}
                    placeholder="e.g., ads.example.com"
                    className="flex-1 px-3 py-2 text-xs font-mono bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer ${accent.activeBtn}`}
                  >
                    Block Site
                  </button>
                </form>
                <div className="mt-3 flex flex-wrap gap-2">
                  {shields.customBlockedDomains.map((domain) => (
                    <button
                      key={domain}
                      type="button"
                      onClick={() =>
                        onUpdateShields({
                          ...shields,
                          customBlockedDomains: shields.customBlockedDomains.filter(
                            (d) => d !== domain
                          ),
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono text-neutral-700 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 hover:text-red-600 rounded-md cursor-pointer"
                    >
                      <span>{domain}</span>
                      <span>×</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SECTION 5: TRANSLATOR */}
          {section === 'translate' && (
            <div className="space-y-6">
              <div className="pb-5 border-b border-neutral-200 dark:border-neutral-800">
                <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
                  Page Translator Settings
                </h2>
                <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                  Omara only translates a page when you specifically click a language button—never automatically. Choose which quick-click language buttons appear on every webpage toolbar.
                </p>
              </div>

              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 space-y-4">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    One-Click Languages on Page Toolbar (pick up to 5)
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    For example, keep English and Turkish pinned so clicking English on a Turkish page translates it immediately.
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {TRANSLATION_LANGUAGES.map((lang) => {
                    const selected = translationConfig.quickLanguages.includes(lang.name);
                    return (
                      <button
                        key={lang.name}
                        type="button"
                        onClick={() => {
                          const current = translationConfig.quickLanguages;
                          let next: string[];
                          if (selected) {
                            if (current.length <= 1) return;
                            next = current.filter((l) => l !== lang.name);
                          } else {
                            next = [...current.slice(-4), lang.name];
                          }
                          onUpdateTranslation({
                            ...translationConfig,
                            autoTranslate: false,
                            quickLanguages: next,
                          });
                        }}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          selected
                            ? accent.activeBorder
                            : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-[#f7f7f7] dark:hover:bg-neutral-800'
                        }`}
                      >
                        {lang.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* SECTION 6: EXTENSIONS & RESET */}
          {section === 'extensions' && (
            <div className="space-y-6">
              <div className="pb-5 border-b border-neutral-200 dark:border-neutral-800">
                <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
                  Built-In Extensions & Reset
                </h2>
                <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
                  Choose which extensions stay enabled and pinned on your toolbar, or reset Omara cleanly.
                </p>
              </div>

              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl divide-y divide-neutral-200 dark:divide-neutral-800">
                {extensions.map((ext) => (
                  <div
                    key={ext.id}
                    className="p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        {ext.name}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                        {ext.description}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onTogglePinExtension(ext.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          ext.pinned
                            ? accent.activeBorder
                            : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        <Pin className="w-3 h-3" />
                        <span>{ext.pinned ? 'Pinned' : 'Pin'}</span>
                      </button>
                      <ToggleSwitch
                        checked={ext.enabled}
                        onChange={() => onToggleExtension(ext.id)}
                        accentSwitchBg="bg-emerald-600"
                        label={`Enable ${ext.name}`}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    Clear All Local Browser Data
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Closes all open tabs, resets notes and preferences, and wipes local browser storage.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClearAllData}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950 rounded-lg transition-colors cursor-pointer"
                >
                  <Flame className="w-3.5 h-3.5" />
                  <span>Clear All Data</span>
                </button>
              </div>
            </div>
          )}

          {/* SECTION: SEARCH ENGINE */}
          {section === 'search' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-50">
                  Search Engine
                </h2>
                <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
                  Pick the default search engine used when you type in Omara’s address bar or home screen.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SEARCH_ENGINE_PRESETS.map((engine) => {
                  const selected = searchEngineConfig.engineId === engine.id;
                  return (
                    <button
                      key={engine.id}
                      type="button"
                      onClick={() =>
                        onUpdateSearchEngine({
                          ...searchEngineConfig,
                          engineId: engine.id,
                        })
                      }
                      className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                        selected
                          ? `${accent.activeBorder} ring-1 ring-amber-500/30`
                          : 'bg-white dark:bg-[#262626] border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                            {engine.name}
                          </span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                            {engine.badge}
                          </span>
                        </div>
                        {selected && (
                          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5 leading-relaxed">
                        {engine.tagline}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Custom Search Engine Option */}
              <div
                className={`bg-white dark:bg-[#262626] border rounded-xl p-5 space-y-3 ${
                  searchEngineConfig.engineId === 'custom'
                    ? 'border-amber-500 dark:border-amber-400'
                    : 'border-neutral-200 dark:border-neutral-800'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      Custom Search Engine
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      Use any search engine (like Kagi, SearXNG, Mojeek, or YouTube). Put <code>%s</code> where your search text goes.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSearchEngine({
                        ...searchEngineConfig,
                        engineId: 'custom',
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 ${
                      searchEngineConfig.engineId === 'custom'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200'
                    }`}
                  >
                    {searchEngineConfig.engineId === 'custom' ? 'Active' : 'Use Custom'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={searchEngineConfig.customName}
                    onChange={(e) =>
                      onUpdateSearchEngine({
                        ...searchEngineConfig,
                        engineId: 'custom',
                        customName: e.target.value,
                      })
                    }
                    placeholder="Engine name (e.g. Kagi)"
                    className="px-3 py-2 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#f7f7f7] dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 outline-none"
                  />
                  <input
                    type="text"
                    value={searchEngineConfig.customUrlTemplate}
                    onChange={(e) =>
                      onUpdateSearchEngine({
                        ...searchEngineConfig,
                        engineId: 'custom',
                        customUrlTemplate: e.target.value,
                      })
                    }
                    placeholder="https://kagi.com/search?q=%s"
                    className="sm:col-span-2 px-3 py-2 text-xs font-mono rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#f7f7f7] dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 outline-none"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
