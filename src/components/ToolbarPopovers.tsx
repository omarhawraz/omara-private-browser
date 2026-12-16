import React, { useState } from 'react';
import { Globe, Languages, Loader2, Lock, Plus, ShieldCheck, ShieldOff, X } from 'lucide-react';
import {
  PageShieldSummary,
  SessionShieldStats,
  ShieldConfig,
  TranslatedWebContent,
  TranslationConfig,
  VpnConfig,
  VpnNode,
} from '../types/browser';
import { TRANSLATION_LANGUAGES, VPN_NODES } from '../utils/storage';

interface ShieldPopoverProps {
  shields: ShieldConfig;
  stats: SessionShieldStats;
  currentPageSummary?: PageShieldSummary | null;
  currentHost?: string;
  anchorBottom?: boolean;
  onUpdateShields: (next: ShieldConfig) => void;
  onOpenFullSettings: () => void;
  onClose: () => void;
}

export function ShieldPopover({
  shields,
  stats,
  currentPageSummary,
  currentHost,
  anchorBottom = false,
  onUpdateShields,
  onOpenFullSettings,
  onClose,
}: ShieldPopoverProps) {
  return (
    <div
      className={`omara-popover-enter absolute right-0 ${
        anchorBottom ? 'bottom-11' : 'top-11'
      } z-50 w-80 max-w-[calc(100vw-16px)] max-h-[74dvh] overflow-y-auto border rounded-2xl shadow-lg p-4`}
      style={{
        backgroundColor: 'var(--omara-toolbar)',
        borderColor: 'var(--omara-border)',
      }}
    >
      <div
        className="flex items-center justify-between pb-3 border-b"
        style={{ borderColor: 'var(--omara-border)' }}
      >
        <div className="flex items-center gap-2">
          {shields.enabled ? (
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <ShieldOff className="w-4 h-4 text-neutral-400" />
          )}
          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            Omara Privacy Shield
          </span>
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
            100k+ Rules
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close ad blocker panel"
          className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="mt-3 flex items-center justify-between">
        <div>
          <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            {shields.enabled ? 'Maximum Privacy Is On' : 'Protection Paused'}
          </div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate max-w-[190px]">
            {currentHost || 'EasyList + EasyPrivacy + DoH'}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={shields.enabled}
          onClick={() => onUpdateShields({ ...shields, enabled: !shields.enabled })}
          className={`relative inline-flex h-5 w-10 items-center rounded-full transition-colors cursor-pointer ${
            shields.enabled ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
              shields.enabled ? 'translate-x-5.5' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {currentPageSummary && (
        <div className="mt-3 p-3 rounded-lg bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="text-base font-semibold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
              {currentPageSummary.ads}
            </div>
            <div className="text-[10px] text-neutral-500">Ads</div>
          </div>
          <div>
            <div className="text-base font-semibold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
              {currentPageSummary.trackers + currentPageSummary.social}
            </div>
            <div className="text-[10px] text-neutral-500">Trackers</div>
          </div>
          <div>
            <div className="text-base font-semibold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
              {currentPageSummary.utmStripped}
            </div>
            <div className="text-[10px] text-neutral-500">Clean Links</div>
          </div>
        </div>
      )}

      <div className="mt-3 space-y-1.5 text-xs">
        {[
          { key: 'blockAds' as const, label: 'Block All Ads & Banners (100k+ rules)' },
          { key: 'blockTrackers' as const, label: 'Stop Hidden Trackers & Beacons' },
          { key: 'blockThirdPartyCookies' as const, label: 'Block 3rd-Party Tracking Cookies', defaultVal: true },
          { key: 'antiFingerprint' as const, label: 'Anti-Fingerprinting Protection', defaultVal: true },
          { key: 'blockCookieNags' as const, label: 'Hide Cookie Pop-ups' },
          { key: 'stripUtm' as const, label: 'Clean Tracking Links (UTM / fbclid)' },
          { key: 'autoBurnOnExit' as const, label: 'Auto-Burn Cookies & Cache on Exit', defaultVal: false },
          { key: 'familySafe' as const, label: 'Family-Safe Mode (Kids & Home)' },
        ].map((item) => {
          const checked = Boolean(
            shields[item.key] !== undefined ? shields[item.key] : item.defaultVal
          );
          return (
            <label
              key={item.key}
              className="flex items-center justify-between py-1 cursor-pointer text-neutral-700 dark:text-neutral-300"
            >
              <span>{item.label}</span>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onUpdateShields({ ...shields, [item.key]: !checked })}
                className="accent-emerald-600 rounded cursor-pointer"
              />
            </label>
          );
        })}
      </div>

      <div
        className="mt-3 pt-3 border-t flex items-center justify-between text-[11px]"
        style={{ borderColor: 'var(--omara-border)' }}
      >
        <span className="text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
          Total blocked: {stats.adsBlocked + stats.trackersBlocked}
        </span>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenFullSettings();
          }}
          className="font-semibold hover:underline cursor-pointer"
          style={{ color: 'var(--omara-accent-text)' }}
        >
          All Settings
        </button>
      </div>
    </div>
  );
}

interface VpnPopoverProps {
  vpn: VpnConfig;
  activeNode: VpnNode;
  anchorBottom?: boolean;
  onUpdateVpn: (next: VpnConfig) => void;
  onClose: () => void;
}

export function VpnPopover({
  vpn,
  activeNode,
  anchorBottom = false,
  onUpdateVpn,
  onClose,
}: VpnPopoverProps) {
  const [bypassDraft, setBypassDraft] = useState('');

  const addBypass = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = bypassDraft.trim().toLowerCase();
    if (!cleaned || vpn.splitTunnelBypass.includes(cleaned)) return;
    onUpdateVpn({
      ...vpn,
      splitTunnelBypass: [...vpn.splitTunnelBypass, cleaned],
    });
    setBypassDraft('');
  };

  return (
    <div
      className={`omara-popover-enter absolute right-0 ${
        anchorBottom ? 'bottom-11' : 'top-11'
      } z-50 w-84 max-w-[calc(100vw-16px)] max-h-[74dvh] overflow-y-auto border rounded-2xl shadow-lg p-4`}
      style={{
        backgroundColor: 'var(--omara-toolbar)',
        borderColor: 'var(--omara-border)',
      }}
    >
      <div
        className="flex items-center justify-between pb-3 border-b"
        style={{ borderColor: 'var(--omara-border)' }}
      >
        <div className="flex items-center gap-2">
          <Lock
            className="w-4 h-4"
            style={{ color: vpn.connected ? 'var(--omara-accent-text)' : undefined }}
          />
          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            Omara VPN
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close VPN panel"
          className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Main Connection Toggle */}
      <div
        className="mt-3 p-3 rounded-xl border flex items-center justify-between"
        style={{
          backgroundColor: 'var(--omara-omnibox)',
          borderColor: 'var(--omara-border)',
        }}
      >
        <div>
          <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            {vpn.connected ? `${activeNode.city}, ${activeNode.country}` : 'VPN Is Off'}
          </div>
          <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-400 mt-0.5">
            {vpn.connected ? `${vpn.protocol} · ${activeNode.virtualIp}` : 'Click to turn on private route'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onUpdateVpn({ ...vpn, connected: !vpn.connected })}
          className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            vpn.connected
              ? 'hover:opacity-90'
              : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-300 dark:hover:bg-neutral-700'
          }`}
          style={
            vpn.connected
              ? {
                  backgroundColor: 'var(--omara-accent)',
                  color: 'var(--omara-accent-fg)',
                }
              : undefined
          }
        >
          {vpn.connected ? 'On' : 'Turn On'}
        </button>
      </div>

      {/* Location Selector */}
      <div className="mt-3">
        <label className="block text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mb-1">
          Choose Location
        </label>
        <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
          {VPN_NODES.map((node) => {
            const selected = node.id === vpn.selectedNodeId;
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => onUpdateVpn({ ...vpn, selectedNodeId: node.id, connected: true })}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-xs border transition-colors cursor-pointer ${
                  selected
                    ? 'text-neutral-900 dark:text-neutral-100'
                    : 'border-transparent hover:bg-black/5 dark:hover:bg-white/5 text-neutral-700 dark:text-neutral-300'
                }`}
                style={
                  selected
                    ? {
                        borderColor: 'var(--omara-accent)',
                        backgroundColor: 'var(--omara-accent-soft)',
                      }
                    : undefined
                }
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Globe className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-medium truncate">
                      {node.city}, {node.country}
                    </div>
                    <div className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate">
                      {node.jurisdiction}
                    </div>
                  </div>
                </div>
                <span className="font-mono text-[10px] text-neutral-500 shrink-0 ml-2">
                  {node.code}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Protocol & Safe DNS */}
      <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-neutral-600 dark:text-neutral-400">Connection Mode</span>
          <div className="flex items-center gap-1 p-0.5 bg-neutral-100 dark:bg-neutral-800 rounded-md">
            {(['WireGuard', 'OpenVPN'] as const).map((proto) => (
              <button
                key={proto}
                type="button"
                onClick={() => onUpdateVpn({ ...vpn, protocol: proto })}
                className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                  vpn.protocol === proto
                    ? 'bg-white dark:bg-[#262626] text-neutral-900 dark:text-neutral-100 shadow-xs'
                    : 'text-neutral-500'
                }`}
              >
                {proto}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-neutral-600 dark:text-neutral-400">Encrypted DNS (DoH)</span>
          <select
            aria-label="Safe DNS provider"
            value={vpn.dnsProvider}
            onChange={(e) =>
              onUpdateVpn({ ...vpn, dnsProvider: e.target.value as VpnConfig['dnsProvider'] })
            }
            className="text-[11px] bg-[#f7f7f7] dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded px-2 py-1 text-neutral-800 dark:text-neutral-200"
          >
            <option value="Automatic (Cloudflare + System DNS)">Automatic (Recommended)</option>
            <option value="System DNS (Fastest)">System DNS (Fastest)</option>
            <option value="Cloudflare 1.1.1.1">Cloudflare 1.1.1.1</option>
            <option value="Quad9 (No-Log)">Quad9 (No-Log)</option>
            <option value="Mullvad DNS (Ad-Block)">Mullvad DNS (Ad-Block)</option>
          </select>
        </div>

        <label className="flex items-center justify-between cursor-pointer text-neutral-700 dark:text-neutral-300">
          <span>WebRTC Leak Guard &amp; Kill Switch</span>
          <input
            type="checkbox"
            checked={vpn.killSwitch && vpn.webrtcGuard}
            onChange={() =>
              onUpdateVpn({
                ...vpn,
                killSwitch: !vpn.killSwitch,
                webrtcGuard: !vpn.webrtcGuard,
              })
            }
            className="rounded cursor-pointer"
            style={{ accentColor: 'var(--omara-accent)' }}
          />
        </label>

        {/* Real SOCKS5 / HTTP / Tor Proxy Tunnel */}
        <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
              Custom Proxy / Tor Tunnel
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  onUpdateVpn({
                    ...vpn,
                    connected: true,
                    customProxyUrl: 'socks5h://127.0.0.1:9050',
                  })
                }
                className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 cursor-pointer"
              >
                Use Tor
              </button>
              {vpn.customProxyUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateVpn({ ...vpn, customProxyUrl: '' })}
                  className="px-1.5 py-0.5 text-[10px] rounded bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          <input
            type="text"
            value={vpn.customProxyUrl || ''}
            onChange={(e) => onUpdateVpn({ ...vpn, customProxyUrl: e.target.value })}
            placeholder="socks5h://127.0.0.1:9050 (optional)"
            className="w-full px-2.5 py-1.5 text-[11px] font-mono rounded-lg border border-neutral-200 dark:border-neutral-700 bg-[#f7f7f7] dark:bg-neutral-900 text-neutral-800 dark:text-neutral-100 outline-none"
          />
        </div>

        {/* Direct Site Exceptions */}
        <form onSubmit={addBypass} className="flex items-center gap-1.5 pt-1">
          <input
            type="text"
            value={bypassDraft}
            onChange={(e) => setBypassDraft(e.target.value)}
            placeholder="Skip VPN for a trusted site..."
            className="flex-1 px-2.5 py-1 text-[11px] font-mono bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-md text-neutral-900 dark:text-neutral-100 focus:outline-none"
          />
          <button
            type="submit"
            className="p-1.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-md cursor-pointer"
            aria-label="Add trusted site exception"
          >
            <Plus className="w-3 h-3 text-neutral-700 dark:text-neutral-200" />
          </button>
        </form>
        {vpn.splitTunnelBypass.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-[11px] font-mono text-neutral-500">
            {vpn.splitTunnelBypass.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() =>
                  onUpdateVpn({
                    ...vpn,
                    splitTunnelBypass: vpn.splitTunnelBypass.filter((item) => item !== d),
                  })
                }
                className="hover:text-red-600 cursor-pointer"
              >
                {d} ×
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface TranslatePopoverProps {
  config: TranslationConfig;
  canTranslateCurrent: boolean;
  translating: boolean;
  showingTranslation: boolean;
  translatedData?: TranslatedWebContent | null;
  translationError?: string | null;
  anchorBottom?: boolean;
  onUpdateConfig: (next: TranslationConfig) => void;
  onTranslateNow: (language: string) => void;
  onShowOriginal: () => void;
  onClose: () => void;
}

export function TranslatePopover({
  config,
  canTranslateCurrent,
  translating,
  showingTranslation,
  translatedData,
  translationError,
  anchorBottom = false,
  onUpdateConfig,
  onTranslateNow,
  onShowOriginal,
  onClose,
}: TranslatePopoverProps) {
  const [showLanguagePicker, setShowLanguagePicker] = useState(false);
  const [customLang, setCustomLang] = useState('');

  const activeTarget = translatedData?.targetLanguage || config.targetLanguage || 'English';
  const detectedLabel =
    translatedData?.detectedLanguage && translatedData.detectedLanguage !== 'Detecting...'
      ? translatedData.detectedLanguage
      : 'Original';

  const pickLanguage = (lang: string) => {
    const clean = lang.trim();
    if (!clean) return;
    onUpdateConfig({ ...config, targetLanguage: clean });
    setShowLanguagePicker(false);
    if (canTranslateCurrent) {
      onTranslateNow(clean);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`absolute right-0 ${
        anchorBottom ? 'bottom-11' : 'top-11'
      } z-50 w-80 max-w-[calc(100vw-16px)] max-h-[74dvh] overflow-y-auto border rounded-2xl shadow-xl`}
      style={{
        backgroundColor: 'var(--omara-toolbar)',
        borderColor: 'var(--omara-border)',
      }}
    >
      {/* Header Row */}
      <div className="px-4 pt-3.5 pb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--omara-accent-soft)' }}
          >
            <Languages
              className="w-3.5 h-3.5"
              style={{ color: 'var(--omara-accent-text)' }}
            />
          </div>
          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 truncate">
            Translate this page
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close translate bubble"
          className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded-md cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Two-Tab Switcher: Original | Target Language */}
      <div
        className="px-4 flex items-center border-b"
        style={{ borderColor: 'var(--omara-border)' }}
      >
        <button
          type="button"
          onClick={onShowOriginal}
          className={`flex-1 py-2 text-xs text-center border-b-2 transition-colors cursor-pointer truncate ${
            !showingTranslation
              ? 'font-semibold'
              : 'border-transparent font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
          }`}
          style={
            !showingTranslation
              ? {
                  borderBottomColor: 'var(--omara-accent)',
                  color: 'var(--omara-accent-text)',
                }
              : undefined
          }
        >
          {detectedLabel}
        </button>
        <button
          type="button"
          disabled={!canTranslateCurrent}
          onClick={() => pickLanguage(activeTarget)}
          className={`flex-1 py-2 text-xs text-center border-b-2 transition-colors cursor-pointer disabled:opacity-45 truncate ${
            showingTranslation
              ? 'font-semibold'
              : 'border-transparent font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
          }`}
          style={
            showingTranslation
              ? {
                  borderBottomColor: 'var(--omara-accent)',
                  color: 'var(--omara-accent-text)',
                }
              : undefined
          }
        >
          {activeTarget}
        </button>
      </div>

      {/* Live Status / Error Feedback */}
      {translating && (
        <div
          className="px-4 py-2 border-b flex items-center gap-2 text-[11px] font-medium"
          style={{
            backgroundColor: 'var(--omara-accent-soft)',
            borderColor: 'var(--omara-border)',
            color: 'var(--omara-accent-text)',
          }}
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span>Translating live into {activeTarget}...</span>
        </div>
      )}

      {translationError && !translating && (
        <div className="px-4 py-2 bg-red-50/70 dark:bg-red-950/30 border-b border-neutral-200 dark:border-neutral-800 text-[11px] text-red-700 dark:text-red-400">
          {translationError}
        </div>
      )}

      <div className="p-4 space-y-3">
        {/* Fast One-Click Favorite Languages */}
        <div>
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mb-1.5">
            Translate into
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {['English', 'Turkish', 'Kurdish (Sorani)', 'Arabic'].map((lang) => {
              const selected =
                showingTranslation &&
                activeTarget.toLowerCase() === lang.toLowerCase();
              const label = lang === 'Kurdish (Sorani)' ? 'Kurdish' : lang;
              return (
                <button
                  key={lang}
                  type="button"
                  disabled={!canTranslateCurrent}
                  onClick={() => pickLanguage(lang)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-45 truncate ${
                    selected
                      ? ''
                      : 'text-neutral-700 dark:text-neutral-200 hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                  style={
                    selected
                      ? {
                          borderColor: 'var(--omara-accent)',
                          backgroundColor: 'var(--omara-accent)',
                          color: 'var(--omara-accent-fg)',
                        }
                      : { borderColor: 'var(--omara-border)' }
                  }
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Expandable Searchable All-Languages Picker (80+ Languages) */}
        <div>
          <button
            type="button"
            onClick={() => setShowLanguagePicker((v) => !v)}
            className="text-xs font-medium hover:underline cursor-pointer"
            style={{ color: 'var(--omara-accent-text)' }}
          >
            {showLanguagePicker
              ? 'Hide language list'
              : `Choose from all ${TRANSLATION_LANGUAGES.length} languages...`}
          </button>

          {showLanguagePicker && (
            <div className="omara-popover-enter mt-2 space-y-2">
              <input
                type="text"
                value={customLang}
                onChange={(e) => setCustomLang(e.target.value)}
                placeholder={`Search ${TRANSLATION_LANGUAGES.length} languages (e.g. Kurmanji, Urdu, Japanese)...`}
                className="w-full px-2.5 py-1.5 text-xs border rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none"
                style={{
                  backgroundColor: 'var(--omara-omnibox)',
                  borderColor: 'var(--omara-border)',
                }}
              />

              <div
                className="max-h-44 overflow-y-auto rounded-lg border divide-y divide-black/5 dark:divide-white/5"
                style={{
                  backgroundColor: 'var(--omara-omnibox)',
                  borderColor: 'var(--omara-border)',
                }}
              >
                {TRANSLATION_LANGUAGES.filter((lang) => {
                  const q = customLang.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    lang.name.toLowerCase().includes(q) ||
                    lang.nativeLabel.toLowerCase().includes(q) ||
                    lang.translateCode.toLowerCase().includes(q)
                  );
                }).map((lang) => {
                  const isCurrent =
                    showingTranslation &&
                    activeTarget.toLowerCase() === lang.name.toLowerCase();
                  return (
                    <button
                      key={lang.name}
                      type="button"
                      disabled={!canTranslateCurrent}
                      onClick={() => {
                        pickLanguage(lang.name);
                        setCustomLang('');
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer disabled:opacity-45"
                      style={
                        isCurrent
                          ? {
                              backgroundColor: 'var(--omara-accent-soft)',
                              color: 'var(--omara-accent-text)',
                              fontWeight: 600,
                            }
                          : undefined
                      }
                    >
                      <span className="truncate text-neutral-900 dark:text-neutral-100">
                        {lang.name}
                      </span>
                      <span className="text-[11px] text-neutral-500 dark:text-neutral-400 shrink-0">
                        {lang.nativeLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Auto-Translate Switch */}
        <label
          className="pt-2.5 border-t flex items-center justify-between gap-2 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer"
          style={{ borderColor: 'var(--omara-border)' }}
        >
          <span className="truncate">Always translate pages to {activeTarget}</span>
          <input
            type="checkbox"
            checked={config.autoTranslate}
            onChange={() => onUpdateConfig({ ...config, autoTranslate: !config.autoTranslate })}
            className="rounded cursor-pointer shrink-0"
            style={{ accentColor: 'var(--omara-accent)' }}
          />
        </label>

        {!canTranslateCurrent && (
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            Open any website to translate it live in place.
          </p>
        )}
      </div>
    </div>
  );
}

