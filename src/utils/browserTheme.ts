import { BrowserThemeId, NewTabStyle } from '../types/browser';

export interface BrowserThemePreset {
  id: Exclude<BrowserThemeId, 'custom'>;
  name: string;
  seedHex: string;
  /** Preview swatch top-left (frame) and bottom-right (accent) */
  swatchFrame: string;
  swatchAccent: string;
  neutralChrome?: boolean;
}

export const BROWSER_THEME_PRESETS: BrowserThemePreset[] = [
  {
    id: 'default',
    name: 'Warm Sand',
    seedHex: '#b87424',
    swatchFrame: '#f2e5d3',
    swatchAccent: '#b87424',
  },
  {
    id: 'neutral',
    name: 'Neutral Classic',
    seedHex: '#b87424',
    swatchFrame: '#e9e9e9',
    swatchAccent: '#b87424',
    neutralChrome: true,
  },
  {
    id: 'crimson',
    name: 'Warm Coral',
    seedHex: '#de5833',
    swatchFrame: '#f5dfd8',
    swatchAccent: '#de5833',
  },
  {
    id: 'ocean',
    name: 'Privacy Blue',
    seedHex: '#3969ef',
    swatchFrame: '#dce5fc',
    swatchAccent: '#3969ef',
  },
  {
    id: 'sage',
    name: 'Forest Green',
    seedHex: '#1f7a5a',
    swatchFrame: '#d8ece4',
    swatchAccent: '#1f7a5a',
  },
  {
    id: 'teal',
    name: 'Cool Slate',
    seedHex: '#3b6e78',
    swatchFrame: '#dce7ea',
    swatchAccent: '#3b6e78',
  },
  {
    id: 'midnight',
    name: 'Deep Navy',
    seedHex: '#3b4f9e',
    swatchFrame: '#dde2f4',
    swatchAccent: '#3b4f9e',
  },
  {
    id: 'violet',
    name: 'Muted Plum',
    seedHex: '#6c4996',
    swatchFrame: '#e7dff2',
    swatchAccent: '#6c4996',
  },
  {
    id: 'rose',
    name: 'Dusty Rose',
    seedHex: '#b24865',
    swatchFrame: '#f3dde3',
    swatchAccent: '#b24865',
  },
  {
    id: 'graphite',
    name: 'Pure Charcoal',
    seedHex: '#4a4a4a',
    swatchFrame: '#dedede',
    swatchAccent: '#3a3a3a',
  },
];

export interface ResolvedBrowserPalette {
  frame: string;
  frameText: string;
  frameMuted: string;
  tabHover: string;
  toolbar: string;
  toolbarText: string;
  toolbarMuted: string;
  toolbarHover: string;
  omnibox: string;
  omniboxFocus: string;
  border: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentText: string;
  accentFg: string;
  ntpBackground: string;
  ntpSurface: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function normalizeHex(input: string, fallback = '#b87424'): string {
  const cleaned = (input || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) return cleaned.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = cleaned[1];
    const g = cleaned[2];
    const b = cleaned[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const safe = normalizeHex(hex);
  const n = parseInt(safe.slice(1), 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = clamp(s, 0, 100) / 100;
  const ll = clamp(l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;

  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function perceivedLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function resolveBrowserTheme(
  themeId: BrowserThemeId | undefined,
  customHex: string | undefined,
  darkMode: boolean,
  newTabStyle: NewTabStyle | undefined,
  ephemeral: boolean
): ResolvedBrowserPalette {
  // Private Mode: clean matte charcoal frame with warm coral fire accent
  if (ephemeral) {
    return {
      frame: '#171717',
      frameText: '#f0f0f0',
      frameMuted: '#999999',
      tabHover: 'rgba(255, 255, 255, 0.07)',
      toolbar: '#242424',
      toolbarText: '#f0f0f0',
      toolbarMuted: '#999999',
      toolbarHover: 'rgba(255, 255, 255, 0.09)',
      omnibox: '#181818',
      omniboxFocus: '#121212',
      border: 'rgba(255, 255, 255, 0.1)',
      accent: '#e06b47',
      accentHover: '#ea8160',
      accentSoft: 'rgba(224, 107, 71, 0.16)',
      accentText: '#f3a188',
      accentFg: '#ffffff',
      ntpBackground: '#1c1c1c',
      ntpSurface: '#272727',
    };
  }

  const normalizedThemeId = themeId === 'amber' ? 'default' : themeId;
  const preset =
    normalizedThemeId && normalizedThemeId !== 'custom'
      ? BROWSER_THEME_PRESETS.find((p) => p.id === normalizedThemeId) || BROWSER_THEME_PRESETS[0]
      : null;

  const isNeutralDefault = Boolean(preset?.neutralChrome);
  const isGraphite = preset?.id === 'graphite';
  const seedHex = normalizeHex(preset ? preset.seedHex : customHex || '#b87424');
  const { r, g, b } = hexToRgb(seedHex);
  const { h, s } = rgbToHsl(r, g, b);

  const effectiveSat = isGraphite ? 4 : clamp(s, 18, 80);
  const ntpStyle = newTabStyle || 'clean';

  if (darkMode) {
    const frame = isNeutralDefault
      ? '#1d1d1d'
      : hslToHex(h, clamp(Math.round(effectiveSat * 0.28), 3, 24), 12);
    const toolbar = isNeutralDefault
      ? '#2b2b2b'
      : hslToHex(h, clamp(Math.round(effectiveSat * 0.22), 3, 20), 17);
    const omnibox = isNeutralDefault
      ? '#1f1f1f'
      : hslToHex(h, clamp(Math.round(effectiveSat * 0.25), 3, 22), 12);
    const omniboxFocus = isNeutralDefault
      ? '#161616'
      : hslToHex(h, clamp(Math.round(effectiveSat * 0.22), 3, 20), 9);
    const accent = isNeutralDefault
      ? '#6b93ff'
      : isGraphite
        ? '#a3a3a3'
        : hslToHex(h, clamp(effectiveSat, 48, 82), 64);
    const accentHover = isGraphite
      ? '#d4d4d4'
      : hslToHex(h, clamp(effectiveSat, 48, 82), 72);
    const accentSoft = `hsla(${h}, ${clamp(effectiveSat, 25, 72)}%, 60%, 0.16)`;
    const accentText = isNeutralDefault
      ? '#93b4ff'
      : isGraphite
        ? '#e5e5e5'
        : hslToHex(h, clamp(effectiveSat, 48, 85), 76);

    const ntpClean = '#222222';
    const ntpTinted = isNeutralDefault
      ? '#242424'
      : hslToHex(h, clamp(Math.round(effectiveSat * 0.22), 4, 20), 13);
    const ntpGradient = `radial-gradient(900px 420px at 50% -110px, hsla(${h}, ${clamp(
      Math.round(effectiveSat * 0.45),
      15,
      46
    )}%, 36%, 0.22), transparent 68%), ${ntpTinted}`;

    return {
      frame,
      frameText: '#eeeeee',
      frameMuted: '#9b9b9b',
      tabHover: 'rgba(255, 255, 255, 0.07)',
      toolbar,
      toolbarText: '#eeeeee',
      toolbarMuted: '#9b9b9b',
      toolbarHover: 'rgba(255, 255, 255, 0.08)',
      omnibox,
      omniboxFocus,
      border: 'rgba(255, 255, 255, 0.1)',
      accent,
      accentHover,
      accentSoft,
      accentText,
      accentFg: perceivedLuminance(accent) > 0.45 ? '#171717' : '#ffffff',
      ntpBackground:
        ntpStyle === 'gradient'
          ? ntpGradient
          : ntpStyle === 'tinted'
            ? ntpTinted
            : ntpClean,
      ntpSurface: isNeutralDefault
        ? '#2d2d2d'
        : hslToHex(h, clamp(Math.round(effectiveSat * 0.18), 4, 16), 18),
    };
  }

  // Light mode — authentic warm-neutral native desktop browser look (DuckDuckGo desktop feel)
  const frame = isNeutralDefault
    ? '#e9e9e9'
    : hslToHex(h, clamp(Math.round(effectiveSat * 0.36), 6, 38), 90);
  const toolbar = isNeutralDefault
    ? '#ffffff'
    : hslToHex(h, clamp(Math.round(effectiveSat * 0.16), 4, 18), 99);
  const omnibox = isNeutralDefault
    ? '#f2f2f2'
    : hslToHex(h, clamp(Math.round(effectiveSat * 0.22), 6, 24), 95);
  const accent = isNeutralDefault
    ? '#3969ef'
    : isGraphite
      ? '#3a3a3a'
      : hslToHex(h, clamp(effectiveSat, 42, 80), 46);
  const accentHover = isGraphite
    ? '#222222'
    : hslToHex(h, clamp(effectiveSat, 42, 80), 39);
  const accentSoft = `hsla(${h}, ${clamp(effectiveSat, 24, 72)}%, 50%, 0.11)`;
  const accentText = isNeutralDefault
    ? '#2550cc'
    : isGraphite
      ? '#262626'
      : hslToHex(h, clamp(effectiveSat, 46, 80), 34);

  const ntpClean = '#f7f7f7';
  const ntpTinted = isNeutralDefault
    ? '#f4f4f4'
    : hslToHex(h, clamp(Math.round(effectiveSat * 0.3), 6, 32), 96);
  const ntpGradient = `radial-gradient(900px 400px at 50% -110px, hsla(${h}, ${clamp(
    Math.round(effectiveSat * 0.52),
    18,
    55
  )}%, 84%, 0.38), transparent 68%), ${ntpTinted}`;

  return {
    frame,
    frameText: '#222222',
    frameMuted: '#666666',
    tabHover: 'rgba(0, 0, 0, 0.055)',
    toolbar,
    toolbarText: '#222222',
    toolbarMuted: '#666666',
    toolbarHover: 'rgba(0, 0, 0, 0.06)',
    omnibox,
    omniboxFocus: '#ffffff',
    border: isNeutralDefault
      ? 'rgba(0, 0, 0, 0.1)'
      : `hsla(${h}, ${clamp(Math.round(effectiveSat * 0.24), 6, 24)}%, 35%, 0.14)`,
    accent,
    accentHover,
    accentSoft,
    accentText,
    accentFg: perceivedLuminance(accent) > 0.52 ? '#171717' : '#ffffff',
    ntpBackground:
      ntpStyle === 'gradient'
        ? ntpGradient
        : ntpStyle === 'tinted'
          ? ntpTinted
          : ntpClean,
    ntpSurface: '#ffffff',
  };
}

export function buildThemeCssVars(palette: ResolvedBrowserPalette): Record<string, string> {
  return {
    '--omara-frame': palette.frame,
    '--omara-frame-text': palette.frameText,
    '--omara-frame-muted': palette.frameMuted,
    '--omara-tab-hover': palette.tabHover,
    '--omara-toolbar': palette.toolbar,
    '--omara-toolbar-text': palette.toolbarText,
    '--omara-toolbar-muted': palette.toolbarMuted,
    '--omara-toolbar-hover': palette.toolbarHover,
    '--omara-omnibox': palette.omnibox,
    '--omara-omnibox-focus': palette.omniboxFocus,
    '--omara-border': palette.border,
    '--omara-accent': palette.accent,
    '--omara-accent-hover': palette.accentHover,
    '--omara-accent-soft': palette.accentSoft,
    '--omara-accent-text': palette.accentText,
    '--omara-accent-fg': palette.accentFg,
    '--omara-ntp-bg': palette.ntpBackground,
    '--omara-ntp-surface': palette.ntpSurface,
  };
}
