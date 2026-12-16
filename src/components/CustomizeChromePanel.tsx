import React, { useRef, useState } from 'react';
import {
  Check,
  Code2,
  Compass,
  EyeOff,
  Gamepad2,
  GraduationCap,
  Image as ImageIcon,
  Layout,
  Moon,
  Palette,
  Pipette,
  RotateCcw,
  Settings,
  Sun,
  Trash2,
  Tv,
  Upload,
  X,
} from 'lucide-react';
import {
  BrowserFocusMode,
  BrowserLayoutConfig,
  BrowserThemeId,
  NewTabStyle,
  TabsPosition,
  TextScale,
} from '../types/browser';
import { BROWSER_THEME_PRESETS, normalizeHex } from '../utils/browserTheme';
import { BROWSER_FOCUS_PROFILES } from '../utils/storage';

interface CustomizeChromePanelProps {
  layout: BrowserLayoutConfig;
  darkMode: boolean;
  ephemeral: boolean;
  textScale: TextScale;
  framed?: boolean;
  onUpdateLayout: (next: BrowserLayoutConfig) => void;
  onSelectFocusMode: (mode: BrowserFocusMode) => void;
  onToggleDarkMode: (dark: boolean) => void;
  onChangeTextScale: (scale: TextScale) => void;
  onResetDefaults: () => void;
  onOpenFullSettings: () => void;
  onClose: () => void;
}

const FOCUS_ICONS: Record<BrowserFocusMode, React.ComponentType<{ className?: string }>> = {
  everyday: Compass,
  developer: Code2,
  entertainment: Tv,
  gamer: Gamepad2,
  student: GraduationCap,
};

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function CustomizeChromePanel({
  layout,
  darkMode,
  ephemeral,
  textScale,
  framed = true,
  onUpdateLayout,
  onSelectFocusMode,
  onToggleDarkMode,
  onChangeTextScale,
  onResetDefaults,
  onOpenFullSettings,
  onClose,
}: CustomizeChromePanelProps) {
  const [hexDraft, setHexDraft] = useState(layout.customThemeColor || '#b87424');
  const [bgUrlDraft, setBgUrlDraft] = useState('');
  const [bgError, setBgError] = useState<string | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement>(null);

  const setPart = <K extends keyof BrowserLayoutConfig>(
    key: K,
    value: BrowserLayoutConfig[K]
  ) => {
    onUpdateLayout({ ...layout, [key]: value });
  };

  const handleSelectPreset = (id: Exclude<BrowserThemeId, 'custom'>) => {
    onUpdateLayout({ ...layout, themeId: id });
  };

  const handlePickCustomColor = (hex: string) => {
    setHexDraft(hex);
    if (/^#[0-9a-fA-F]{6}$/.test(hex.trim())) {
      onUpdateLayout({
        ...layout,
        themeId: 'custom',
        customThemeColor: normalizeHex(hex),
      });
    }
  };

  const handleUploadBackground = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBgError(null);
    if (!file.type.startsWith('image/')) {
      setBgError('Please pick an image file (JPG, PNG, or WebP).');
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPart('customBackgroundImage', dataUrl);
    } catch {
      setBgError('Could not load that image. Try a smaller JPG or PNG.');
    }
  };

  const handleApplyBgUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = bgUrlDraft.trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Invalid URL');
      }
      setPart('customBackgroundImage', parsed.toString());
      setBgUrlDraft('');
      setBgError(null);
    } catch {
      setBgError('Enter a valid image link (https://...).');
    }
  };

  const bookmarksVisible = layout.favoritesPosition !== 'hidden';
  const activeFocusMode: BrowserFocusMode = layout.focusMode || 'everyday';
  const hasCustomBg = Boolean(layout.customBackgroundImage?.trim());

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 z-30 bg-black/25 lg:hidden"
      />
      <aside
        aria-label="Customize Omara"
        style={{
          backgroundColor: 'var(--omara-toolbar)',
          color: 'var(--omara-toolbar-text)',
          borderColor: 'var(--omara-border)',
        }}
        className={`omara-drawer-enter-right fixed inset-y-0 right-0 z-40 lg:static lg:z-auto w-80 max-w-[92vw] shrink-0 h-full shadow-2xl lg:shadow-none flex flex-col select-none overflow-hidden transition-colors ${
          framed
            ? 'border-l lg:rounded-[10px] lg:border lg:border-black/12 dark:lg:border-white/12 lg:shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
            : 'border-l'
        }`}
      >
        {/* Panel Header */}
        <div
          style={{
            backgroundColor: 'var(--omara-frame)',
            color: 'var(--omara-frame-text)',
            borderColor: 'var(--omara-border)',
          }}
          className="flex items-center justify-between px-4 py-3 border-b shrink-0"
        >
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4" style={{ color: 'var(--omara-accent)' }} />
            <h2 className="text-sm font-semibold">Customize Omara</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Customize panel"
            className="p-1.5 rounded-lg omara-tab-inactive opacity-75 hover:opacity-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-6">
          {ephemeral && (
            <div
              style={{
                backgroundColor: 'var(--omara-omnibox)',
                borderColor: 'var(--omara-border)',
              }}
              className="p-3 rounded-xl border flex items-start gap-2.5 text-xs"
            >
              <EyeOff className="w-4 h-4 shrink-0 mt-0.5 opacity-60" />
              <div>
                <div className="font-semibold">Private Mode Active</div>
                <p
                  className="text-[11px] mt-0.5"
                  style={{ color: 'var(--omara-toolbar-muted)' }}
                >
                  Private Mode uses a dark private frame. Turn off Private Mode to see your custom color theme.
                </p>
              </div>
            </div>
          )}

          {/* 1. Focused Browser Profile (Everyday / Developer / Entertainment / Gamer / Student) */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold">Browser Focus</span>
              <span
                className="text-[11px]"
                style={{ color: 'var(--omara-toolbar-muted)' }}
              >
                {BROWSER_FOCUS_PROFILES.find((f) => f.id === activeFocusMode)?.name || 'Everyday'}
              </span>
            </div>
            <p
              className="text-[11px] leading-relaxed mb-2.5"
              style={{ color: 'var(--omara-toolbar-muted)' }}
            >
              Tailors your New Tab shortcuts &amp; discovery links to what you use most.
            </p>
            <div className="space-y-1.5">
              {BROWSER_FOCUS_PROFILES.map((profile) => {
                const Icon = FOCUS_ICONS[profile.id];
                const selected = activeFocusMode === profile.id;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => onSelectFocusMode(profile.id)}
                    style={
                      selected
                        ? {
                            backgroundColor: 'var(--omara-accent-soft)',
                            borderColor: 'var(--omara-accent)',
                          }
                        : {
                            backgroundColor: 'var(--omara-omnibox)',
                            borderColor: 'var(--omara-border)',
                          }
                    }
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer"
                  >
                    <span
                      className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                      style={
                        selected
                          ? {
                              backgroundColor: 'var(--omara-accent)',
                              color: 'var(--omara-accent-fg)',
                            }
                          : {
                              backgroundColor: 'var(--omara-toolbar)',
                              color: 'var(--omara-toolbar-muted)',
                            }
                      }
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold leading-tight">{profile.name}</div>
                      <div
                        className="text-[10px] truncate mt-0.5"
                        style={{ color: 'var(--omara-toolbar-muted)' }}
                      >
                        {profile.tagline}
                      </div>
                    </div>
                    {selected && (
                      <Check
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: 'var(--omara-accent)' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Light / Dark Mode */}
          <section>
            <div className="text-xs font-semibold mb-2">Appearance</div>
            <div
              style={{ backgroundColor: 'var(--omara-omnibox)' }}
              className="grid grid-cols-2 gap-1.5 p-1 rounded-xl"
            >
              <button
                type="button"
                onClick={() => onToggleDarkMode(false)}
                className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  !darkMode
                    ? 'bg-white text-neutral-900 shadow-xs'
                    : 'opacity-65 hover:opacity-100'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleDarkMode(true)}
                className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  darkMode
                    ? 'bg-neutral-950 text-neutral-50 shadow-xs'
                    : 'opacity-65 hover:opacity-100'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Dark</span>
              </button>
            </div>
          </section>

          {/* 3. Browser Color Swatches + Custom Color Picker */}
          <section>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold">Browser Color</span>
              <span
                className="text-[11px]"
                style={{ color: 'var(--omara-toolbar-muted)' }}
              >
                {layout.themeId === 'custom'
                  ? layout.customThemeColor.toUpperCase()
                  : BROWSER_THEME_PRESETS.find(
                      (p) => p.id === (layout.themeId === 'amber' ? 'default' : layout.themeId)
                    )?.name || 'Warm Sand'}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {BROWSER_THEME_PRESETS.map((preset) => {
                const activeThemeId = layout.themeId === 'amber' ? 'default' : layout.themeId;
                const selected = activeThemeId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    title={preset.name}
                    aria-label={`Select ${preset.name} color theme`}
                    className={`relative w-11 h-11 rounded-xl overflow-hidden transition-transform hover:scale-105 cursor-pointer flex items-center justify-center ${
                      selected
                        ? 'ring-2 ring-offset-2 ring-neutral-900 dark:ring-white dark:ring-offset-neutral-900'
                        : 'ring-1 ring-black/15 dark:ring-white/15'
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
                  </button>
                );
              })}
            </div>

            {/* Custom Color Wheel Picker */}
            <div
              style={{
                backgroundColor: 'var(--omara-omnibox)',
                borderColor: 'var(--omara-border)',
              }}
              className="mt-3 p-3 rounded-xl border flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <label
                  className="relative w-9 h-9 rounded-full overflow-hidden border border-black/15 dark:border-white/15 cursor-pointer shrink-0 flex items-center justify-center"
                  title="Pick any custom browser color"
                  style={{
                    backgroundColor:
                      layout.themeId === 'custom' ? layout.customThemeColor : '#b87424',
                  }}
                >
                  <Pipette className="w-4 h-4 text-white drop-shadow-xs pointer-events-none" />
                  <input
                    type="color"
                    value={normalizeHex(layout.customThemeColor)}
                    onChange={(e) => handlePickCustomColor(e.target.value)}
                    aria-label="Pick custom browser color"
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                </label>
                <div className="min-w-0">
                  <div className="text-xs font-medium">Custom Color</div>
                  <div
                    className="text-[11px]"
                    style={{ color: 'var(--omara-toolbar-muted)' }}
                  >
                    Pick any shade
                  </div>
                </div>
              </div>
              <input
                type="text"
                value={hexDraft}
                onChange={(e) => handlePickCustomColor(e.target.value)}
                maxLength={7}
                aria-label="Custom color hex code"
                style={{
                  backgroundColor: 'var(--omara-toolbar)',
                  borderColor: 'var(--omara-border)',
                }}
                className="w-20 px-2 py-1 text-xs font-mono uppercase border rounded-lg text-center focus:outline-none"
              />
            </div>
          </section>

          {/* 4. New Tab Background & Optional Custom Wallpaper (Blank by Default) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">New Tab Background</span>
              {hasCustomBg && (
                <button
                  type="button"
                  onClick={() => setPart('customBackgroundImage', '')}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Reset to blank</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'clean', label: 'Blank' },
                  { id: 'tinted', label: 'Tinted' },
                  { id: 'gradient', label: 'Soft Glow' },
                ] as { id: NewTabStyle; label: string }[]
              ).map((opt) => {
                const active = !hasCustomBg && (layout.newTabStyle || 'clean') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onUpdateLayout({
                        ...layout,
                        newTabStyle: opt.id,
                        customBackgroundImage: '',
                      })
                    }
                    className="py-2 px-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--omara-accent-soft)',
                            color: 'var(--omara-accent-text)',
                            borderColor: 'var(--omara-accent)',
                          }
                        : {
                            borderColor: 'var(--omara-border)',
                            color: 'var(--omara-toolbar-muted)',
                          }
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Optional Custom Background Photo Card */}
            <div
              style={{
                backgroundColor: 'var(--omara-omnibox)',
                borderColor: 'var(--omara-border)',
              }}
              className="p-3 rounded-xl border space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--omara-accent)' }} />
                  <span className="text-xs font-medium truncate">Custom Background</span>
                </div>
                <input
                  ref={bgFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadBackground}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => bgFileInputRef.current?.click()}
                  style={{
                    backgroundColor: 'var(--omara-accent)',
                    color: 'var(--omara-accent-fg)',
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold hover:opacity-95 cursor-pointer shrink-0"
                >
                  <Upload className="w-3 h-3" />
                  <span>Upload</span>
                </button>
              </div>

              {hasCustomBg ? (
                <div className="space-y-2">
                  <div className="relative h-20 rounded-lg overflow-hidden border border-black/15 dark:border-white/15">
                    <img
                      src={layout.customBackgroundImage}
                      alt="Selected custom background preview"
                      className="w-full h-full object-cover"
                    />
                    <div
                      className="absolute inset-0 bg-black"
                      style={{ opacity: (layout.backgroundDim ?? 28) / 100 }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span style={{ color: 'var(--omara-toolbar-muted)' }}>Overlay dim</span>
                    <input
                      type="range"
                      min={0}
                      max={70}
                      value={layout.backgroundDim ?? 28}
                      onChange={(e) => setPart('backgroundDim', Number(e.target.value))}
                      className="w-32 accent-[var(--omara-accent)] cursor-pointer"
                    />
                  </div>
                </div>
              ) : (
                <p className="text-[11px]" style={{ color: 'var(--omara-toolbar-muted)' }}>
                  Blank by default. Upload a photo or paste an image link if you want a custom wallpaper.
                </p>
              )}

              <form onSubmit={handleApplyBgUrl} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={bgUrlDraft}
                  onChange={(e) => setBgUrlDraft(e.target.value)}
                  placeholder="Or paste image URL..."
                  style={{
                    backgroundColor: 'var(--omara-toolbar)',
                    borderColor: 'var(--omara-border)',
                  }}
                  className="flex-1 min-w-0 px-2 py-1 text-[11px] rounded-md border focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!bgUrlDraft.trim()}
                  style={{
                    backgroundColor: 'var(--omara-accent-soft)',
                    color: 'var(--omara-accent-text)',
                  }}
                  className="px-2 py-1 text-[11px] font-semibold rounded-md disabled:opacity-40 cursor-pointer shrink-0"
                >
                  Set
                </button>
              </form>
              {bgError && (
                <p className="text-[11px] text-red-600 dark:text-red-400">{bgError}</p>
              )}
            </div>
          </section>

          {/* 5. Quick Tab Position */}
          <section>
            <div className="flex items-center gap-1.5 text-xs font-semibold mb-2">
              <Layout className="w-3.5 h-3.5 opacity-60" />
              <span>Tab Layout</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'top', label: 'Top Strip' },
                  { id: 'left', label: 'Left Sidebar' },
                  { id: 'right', label: 'Right Sidebar' },
                  { id: 'bottom', label: 'Bottom Dock' },
                ] as { id: TabsPosition; label: string }[]
              ).map((opt) => {
                const active = layout.tabsPosition === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPart('tabsPosition', opt.id)}
                    className="py-2 px-2.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--omara-accent-soft)',
                            color: 'var(--omara-accent-text)',
                            borderColor: 'var(--omara-accent)',
                          }
                        : {
                            borderColor: 'var(--omara-border)',
                            color: 'var(--omara-toolbar-muted)',
                          }
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 6. Toolbar & New Tab Visibility */}
          <section
            style={{ borderColor: 'var(--omara-border)' }}
            className="space-y-3 pt-1 border-t"
          >
            <div className="text-xs font-semibold pt-2">Toolbar &amp; Home</div>

            {[
              {
                label: 'Outer browser frame border',
                checked: layout.edgeFrame !== false,
                onToggle: () => setPart('edgeFrame', !(layout.edgeFrame !== false)),
              },
              {
                label: 'Show bookmarks bar',
                checked: bookmarksVisible,
                onToggle: () =>
                  setPart(
                    'favoritesPosition',
                    bookmarksVisible
                      ? 'hidden'
                      : layout.tabsPosition === 'left' || layout.tabsPosition === 'right'
                        ? 'sidebar'
                        : 'top'
                  ),
              },
              {
                label: 'Privacy summary on New Tab',
                checked: layout.homeShowStats,
                onToggle: () => setPart('homeShowStats', !layout.homeShowStats),
              },
              {
                label: 'Local tools on New Tab',
                checked: layout.homeShowTools,
                onToggle: () => setPart('homeShowTools', !layout.homeShowTools),
              },
              {
                label: 'File dropzone on New Tab',
                checked: layout.homeShowDropzone,
                onToggle: () => setPart('homeShowDropzone', !layout.homeShowDropzone),
              },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-3">
                <span className="text-xs opacity-85">{item.label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={item.checked}
                  aria-label={item.label}
                  onClick={item.onToggle}
                  className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer"
                  style={{
                    backgroundColor: item.checked ? 'var(--omara-accent)' : undefined,
                  }}
                >
                  <span
                    className={`absolute inset-0 rounded-full transition-colors ${
                      item.checked ? '' : 'bg-neutral-300 dark:bg-neutral-700'
                    }`}
                  />
                  <span
                    className={`relative inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                      item.checked ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            ))}

            {/* Reading Text Scale */}
            <div className="pt-1">
              <div className="text-xs opacity-85 mb-1.5">Page Text Size</div>
              <div
                style={{ backgroundColor: 'var(--omara-omnibox)' }}
                className="grid grid-cols-3 gap-1 p-1 rounded-lg"
              >
                {(
                  [
                    { id: 'normal', label: '100%' },
                    { id: 'large', label: '115%' },
                    { id: 'xlarge', label: '130%' },
                  ] as { id: TextScale; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeTextScale(opt.id)}
                    style={
                      textScale === opt.id
                        ? { backgroundColor: 'var(--omara-toolbar)' }
                        : undefined
                    }
                    className={`py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      textScale === opt.id ? 'shadow-xs font-semibold' : 'opacity-65'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Panel Footer */}
        <div
          style={{
            backgroundColor: 'var(--omara-frame)',
            borderColor: 'var(--omara-border)',
          }}
          className="p-3.5 border-t flex items-center justify-between gap-2 shrink-0"
        >
          <button
            type="button"
            onClick={onResetDefaults}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium opacity-75 hover:opacity-100 omara-tab-inactive rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullSettings();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--omara-accent-soft)',
              color: 'var(--omara-accent-text)',
            }}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>All Settings</span>
          </button>
        </div>
      </aside>
    </>
  );
}
