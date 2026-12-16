import React, { useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  KeyRound,
  Languages,
  Lock,
  Pin,
  PinOff,
  Plus,
  Puzzle,
  Scissors,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  ExtensionId,
  ExtensionMeta,
  SessionShieldStats,
  ShieldConfig,
} from '../types/browser';

interface ShieldsViewProps {
  shields: ShieldConfig;
  stats: SessionShieldStats;
  onUpdateShields: (next: ShieldConfig) => void;
}

export function ShieldsPageView({ shields, stats, onUpdateShields }: ShieldsViewProps) {
  const [domainDraft, setDomainDraft] = useState('');

  const addDomain = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = domainDraft.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!cleaned || shields.customBlockedDomains.includes(cleaned)) return;
    onUpdateShields({
      ...shields,
      customBlockedDomains: [cleaned, ...shields.customBlockedDomains],
    });
    setDomainDraft('');
  };

  const removeDomain = (domain: string) => {
    onUpdateShields({
      ...shields,
      customBlockedDomains: shields.customBlockedDomains.filter((d) => d !== domain),
    });
  };

  const toggle = (key: keyof Omit<ShieldConfig, 'customBlockedDomains'>) => {
    onUpdateShields({ ...shields, [key]: !shields[key] });
  };

  const rules: { key: keyof Omit<ShieldConfig, 'customBlockedDomains'>; title: string; desc: string }[] = [
    {
      key: 'enabled',
      title: 'Omara Ad Blocker (Master Switch)',
      desc: 'Keep ads, hidden trackers, and intrusive scripts out of every tab automatically.',
    },
    {
      key: 'blockAds',
      title: 'Block Ads & Sponsored Boxes',
      desc: 'Removes ad banners, sponsored recommendation grids, and advertising scripts.',
    },
    {
      key: 'blockTrackers',
      title: 'Stop Analytics & Invisible Tracking Pixels',
      desc: 'Blocks background trackers that follow your clicks from site to site.',
    },
    {
      key: 'blockSocial',
      title: 'Block Social Media Trackers',
      desc: 'Stops social networks from seeing which websites you visit.',
    },
    {
      key: 'blockCookieNags',
      title: 'Hide Cookie Pop-Up Banners',
      desc: 'Clears away annoying cookie consent walls before the page appears.',
    },
    {
      key: 'stripUtm',
      title: 'Clean Tracking Codes from Links',
      desc: 'Automatically removes extra tracking tags from links before you open them.',
    },
    {
      key: 'httpsOnly',
      title: 'Always Use Secure Connections (HTTPS)',
      desc: 'Upgrades older unencrypted links to secure HTTPS whenever available.',
    },
    {
      key: 'familySafe',
      title: 'Family-Safe Mode (SafeSearch & Site Filter)',
      desc: 'Turns on SafeSearch and blocks adult or gambling websites for kids and shared family devices.',
    },
  ];

  return (
    <div className="h-full overflow-y-auto bg-[#f7f7f7] dark:bg-[#1e1e1e]">
      <div className="max-w-4xl mx-auto px-6 py-8">
        <div className="pb-6 border-b border-neutral-200 dark:border-neutral-800">
          <div className="inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
            <ShieldCheck className="w-4 h-4" />
            <span>Compiled Rust Shield Core</span>
            <span className="px-1.5 py-0.5 text-[10px] font-mono rounded-md bg-emerald-600/12 text-emerald-700 dark:text-emerald-300">
              WebAssembly · Zero-Telemetry
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
            Omara Ad Blocker & Privacy
          </h1>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            Powered by Omara&apos;s native Rust EasyList &amp; privacy engine to block ads, pop-ups, and trackers before pages load.
          </p>
        </div>

        {/* Real Session Counters */}
        <div className="mt-6 grid grid-cols-2 sm:grid-cols-5 border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#262626] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-neutral-200 dark:divide-neutral-800">
          {[
            { label: 'Pages Cleaned', value: stats.pagesCleaned },
            { label: 'Ads Blocked', value: stats.adsBlocked },
            { label: 'Trackers Stopped', value: stats.trackersBlocked },
            { label: 'Pop-ups Hidden', value: stats.cookieNagsRemoved },
            { label: 'Links Cleaned', value: stats.utmParamsStripped },
          ].map((stat) => (
            <div key={stat.label} className="p-4">
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">{stat.label}</div>
              <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-neutral-900 dark:text-neutral-100">
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {/* Protection Toggles */}
        <div className="mt-6 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl divide-y divide-neutral-200 dark:divide-neutral-800">
          {rules.map((rule) => {
            const active = shields[rule.key];
            return (
              <div key={rule.key} className="flex items-center justify-between gap-4 px-5 py-4">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    {rule.title}
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {rule.desc}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={active}
                  onClick={() => toggle(rule.key)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    active ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                      active ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>

        {/* Custom Blocked Websites */}
        <div className="mt-6 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
            Blocked Websites List
          </h2>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            Add any website address here to block it completely across Omara.
          </p>

          <form onSubmit={addDomain} className="mt-4 flex items-center gap-2">
            <input
              type="text"
              value={domainDraft}
              onChange={(e) => setDomainDraft(e.target.value)}
              placeholder="e.g., ads.example.com"
              className="flex-1 px-3 py-2 text-xs font-mono bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[var(--omara-accent)]/40"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold omara-btn-primary rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Block Site</span>
            </button>
          </form>

          <div className="mt-4 divide-y divide-neutral-200 dark:divide-neutral-800 border-t border-neutral-200 dark:border-neutral-800">
            {shields.customBlockedDomains.length === 0 ? (
              <div className="py-4 text-xs text-neutral-500 dark:text-neutral-400">
                No custom blocked sites added yet.
              </div>
            ) : (
              shields.customBlockedDomains.map((domain) => (
                <div key={domain} className="flex items-center justify-between py-2.5 text-xs">
                  <span className="font-mono text-neutral-800 dark:text-neutral-200">{domain}</span>
                  <button
                    type="button"
                    onClick={() => removeDomain(domain)}
                    className="p-1 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    aria-label={`Remove ${domain}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface ExtensionsPageProps {
  extensions: ExtensionMeta[];
  pausedHosts?: string[];
  onResumeHost?: (host: string) => void;
  onToggleExtension: (id: ExtensionId) => void;
  onTogglePin: (id: ExtensionId) => void;
  onOpenExtension: (id: ExtensionId) => void;
}

function renderExtensionBadgeIcon(id: ExtensionId) {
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

type ExtFilter = 'All' | 'Privacy' | 'Documents' | 'Productivity' | 'Pinned';

export function ExtensionsPageView({
  extensions,
  pausedHosts = [],
  onResumeHost,
  onToggleExtension,
  onTogglePin,
  onOpenExtension,
}: ExtensionsPageProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ExtFilter>('All');

  const enabledCount = extensions.filter((e) => e.enabled).length;
  const pinnedCount = extensions.filter((e) => e.enabled && e.pinned).length;

  const filteredExtensions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return extensions.filter((ext) => {
      if (filter === 'Pinned' && !ext.pinned) return false;
      if (filter !== 'All' && filter !== 'Pinned' && ext.category !== filter) return false;
      if (!q) return true;
      return (
        ext.name.toLowerCase().includes(q) ||
        ext.description.toLowerCase().includes(q) ||
        ext.category.toLowerCase().includes(q)
      );
    });
  }, [extensions, filter, query]);

  const filterTabs: ExtFilter[] = ['All', 'Privacy', 'Documents', 'Productivity', 'Pinned'];

  return (
    <div className="h-full overflow-y-auto bg-[#f7f7f7] dark:bg-[#1e1e1e]">
      <div className="max-w-5xl mx-auto px-6 py-8">
        <div className="pb-6 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sky-700 dark:text-sky-400 text-xs font-semibold">
              <Puzzle className="w-4 h-4" />
              <span>Extensions Manager</span>
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
              Manage Extensions
            </h1>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Keep your toolbar clean—pin only the extensions you use most and access the rest from the puzzle menu.
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs text-neutral-600 dark:text-neutral-400">
            <div>
              <span className="font-mono font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                {enabledCount}
              </span>{' '}
              active
            </div>
            <span aria-hidden="true">·</span>
            <div>
              <span className="font-mono font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">
                {pinnedCount}
              </span>{' '}
              pinned to bar
            </div>
          </div>
        </div>

        {/* Search & Category Filter Row */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-neutral-200/70 dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-lg">
            {filterTabs.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  filter === tab
                    ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 shadow-2xs'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[220px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search extensions..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-sky-600"
            />
          </div>
        </div>

        {/* Extensions Grid */}
        {filteredExtensions.length === 0 ? (
          <div className="mt-6 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-10 text-center text-xs text-neutral-500 dark:text-neutral-400">
            No extensions match your current filter.
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredExtensions.map((ext) => (
              <div
                key={ext.id}
                className={`p-5 bg-white dark:bg-[#262626] border rounded-xl flex flex-col justify-between gap-4 transition-opacity ${
                  ext.enabled
                    ? 'border-neutral-200 dark:border-neutral-800'
                    : 'border-neutral-200/70 dark:border-neutral-800/70 opacity-75'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-lg bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center shrink-0">
                    {renderExtensionBadgeIcon(ext.id)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                        {ext.name}
                      </div>
                      <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 shrink-0">
                        {ext.category}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                      {ext.description}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onTogglePin(ext.id)}
                      disabled={!ext.enabled}
                      title={ext.pinned ? 'Unpin from toolbar' : 'Pin to toolbar'}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default ${
                        ext.pinned
                          ? 'border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-400 bg-sky-50/70 dark:bg-sky-950/40'
                          : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:bg-[#f7f7f7] dark:hover:bg-neutral-800'
                      }`}
                    >
                      {ext.pinned ? (
                        <PinOff className="w-3.5 h-3.5" />
                      ) : (
                        <Pin className="w-3.5 h-3.5" />
                      )}
                      <span>{ext.pinned ? 'Pinned' : 'Pin to bar'}</span>
                    </button>

                    {ext.enabled && (
                      <button
                        type="button"
                        onClick={() => onOpenExtension(ext.id)}
                        className="px-2.5 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 rounded-lg transition-colors cursor-pointer"
                      >
                        Open
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={ext.enabled}
                    aria-label={`Toggle ${ext.name}`}
                    onClick={() => onToggleExtension(ext.id)}
                    className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      ext.enabled ? 'bg-emerald-500' : 'bg-neutral-300 dark:bg-neutral-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                        ext.enabled ? 'translate-x-5.5' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Sites with Paused Extensions */}
        {pausedHosts.length > 0 && (
          <div className="mt-8 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              <Globe className="w-4 h-4 text-neutral-500" />
              <span>Sites with Paused Extensions</span>
            </div>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Extensions are turned off on these websites from the toolbar menu. Re-enable any site below.
            </p>
            <div className="mt-4 divide-y divide-neutral-200 dark:divide-neutral-800 border-t border-neutral-200 dark:border-neutral-800">
              {pausedHosts.map((host) => (
                <div key={host} className="flex items-center justify-between py-2.5 text-xs">
                  <span className="font-mono text-neutral-800 dark:text-neutral-200">{host}</span>
                  {onResumeHost && (
                    <button
                      type="button"
                      onClick={() => onResumeHost(host)}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Allow extensions again
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
