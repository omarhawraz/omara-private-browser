import React, { useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import { PasswordEntry } from '../types/browser';
import {
  findMatchingCredentials,
  generateStrongPassword,
  normalizeDomain,
} from '../utils/passwordCrypto';

interface PasswordPopoverProps {
  hasVault: boolean;
  unlocked: boolean;
  entries: PasswordEntry[];
  currentUrl: string;
  currentTitle: string;
  anchorBottom?: boolean;
  onCreateVault: (masterPassword: string) => Promise<void>;
  onUnlockVault: (masterPassword: string) => Promise<void>;
  onLockVault: () => void;
  onQuickSaveEntry: (entry: PasswordEntry) => Promise<void>;
  onAutofillCurrentPage: (entry: PasswordEntry) => void;
  onOpenFullVault: () => void;
  onNotify: (message: string) => void;
  onClose: () => void;
}

export default function PasswordPopover({
  hasVault,
  unlocked,
  entries,
  currentUrl,
  currentTitle,
  anchorBottom = false,
  onCreateVault,
  onUnlockVault,
  onLockVault,
  onQuickSaveEntry,
  onAutofillCurrentPage,
  onOpenFullVault,
  onNotify,
  onClose,
}: PasswordPopoverProps) {
  const [masterDraft, setMasterDraft] = useState('');
  const [confirmDraft, setConfirmDraft] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [mode, setMode] = useState<'site' | 'add' | 'generate'>('site');
  const [saveUser, setSaveUser] = useState('');
  const [savePass, setSavePass] = useState(() =>
    generateStrongPassword({
      length: 18,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
    })
  );
  const [saveDomain, setSaveDomain] = useState(() =>
    currentUrl.startsWith('omara://') ? '' : normalizeDomain(currentUrl)
  );
  const [genPw, setGenPw] = useState(() =>
    generateStrongPassword({
      length: 18,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
    })
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const isWebPage = Boolean(currentUrl && !currentUrl.startsWith('omara://'));
  const matching = isWebPage ? findMatchingCredentials(entries, currentUrl) : [];

  const copyText = async (value: string, id: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      onNotify(`${label} copied`);
      setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1600);
    } catch {
      onNotify('Clipboard unavailable');
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!hasVault) {
      if (masterDraft.length < 8) {
        setAuthError('Use at least 8 characters.');
        return;
      }
      if (masterDraft !== confirmDraft) {
        setAuthError('Passphrases do not match.');
        return;
      }
      setBusy(true);
      try {
        await onCreateVault(masterDraft);
        setMasterDraft('');
        setConfirmDraft('');
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Failed to create vault.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!masterDraft) return;
    setBusy(true);
    try {
      await onUnlockVault(masterDraft);
      setMasterDraft('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Wrong passphrase.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDom = normalizeDomain(saveDomain);
    if (!cleanDom || !saveUser.trim() || !savePass) return;
    const entry: PasswordEntry = {
      id: `pw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: isWebPage && currentTitle ? currentTitle.slice(0, 32) : cleanDom,
      domain: cleanDom,
      username: saveUser.trim(),
      password: savePass,
      notes: '',
      category: 'Login',
      updatedAt: Date.now(),
    };
    await onQuickSaveEntry(entry);
    setSaveUser('');
    setSavePass(
      generateStrongPassword({
        length: 18,
        uppercase: true,
        lowercase: true,
        numbers: true,
        symbols: true,
      })
    );
    setMode('site');
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`absolute right-0 ${
        anchorBottom ? 'bottom-11' : 'top-11'
      } z-50 w-84 max-w-[calc(100vw-16px)] max-h-[74dvh] overflow-y-auto bg-white dark:bg-[#2b2b2b] border border-neutral-200 dark:border-[#3d3d3d] rounded-xl shadow-xl p-4`}
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <KeyRound
            className={`w-4 h-4 ${
              unlocked ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-400'
            }`}
          />
          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            Omara Password Vault
          </span>
        </div>
        <div className="flex items-center gap-1">
          {unlocked && (
            <button
              type="button"
              onClick={onLockVault}
              title="Lock vault now"
              className="p-1 text-neutral-400 hover:text-amber-600 dark:hover:text-amber-400 rounded cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close password vault panel"
            className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Locked / Setup State */}
      {!unlocked ? (
        <form onSubmit={handleAuthSubmit} className="mt-3 space-y-2.5">
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
            {hasVault
              ? 'Unlock your offline AES-256-GCM vault to autofill or copy saved passwords.'
              : 'Create a local master passphrase (min 8 chars) to encrypt passwords offline.'}
          </p>
          <input
            type="password"
            value={masterDraft}
            onChange={(e) => setMasterDraft(e.target.value)}
            placeholder="Master passphrase..."
            className="w-full px-2.5 py-2 text-xs bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
          />
          {!hasVault && (
            <input
              type="password"
              value={confirmDraft}
              onChange={(e) => setConfirmDraft(e.target.value)}
              placeholder="Confirm passphrase..."
              className="w-full px-2.5 py-2 text-xs bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
            />
          )}
          {authError && <div className="text-[11px] text-red-600 dark:text-red-400">{authError}</div>}
          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <Unlock className="w-3.5 h-3.5" />
            <span>
              {busy ? 'Working...' : hasVault ? 'Unlock Vault' : 'Create Local Vault'}
            </span>
          </button>
        </form>
      ) : (
        <div className="mt-3 space-y-3">
          {/* Sub-navigation */}
          <div className="grid grid-cols-3 gap-1 p-0.5 bg-neutral-100 dark:bg-neutral-800 rounded-lg text-[11px]">
            {(
              [
                { id: 'site', label: isWebPage ? `Site (${matching.length})` : `Logins (${entries.length})` },
                { id: 'add', label: 'Save Login' },
                { id: 'generate', label: 'Generator' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`py-1 font-medium rounded-md transition-colors cursor-pointer ${
                  mode === tab.id
                    ? 'bg-white dark:bg-[#1e1e1e] text-neutral-900 dark:text-neutral-100 shadow-2xs'
                    : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* MODE: SITE MATCHES / RECENT */}
          {mode === 'site' && (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
              {(isWebPage ? matching : entries.slice(0, 5)).length === 0 ? (
                <div className="p-3 rounded-lg bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 text-center">
                  <div className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    {isWebPage
                      ? `No saved login for ${normalizeDomain(currentUrl)}`
                      : 'Your encrypted vault is empty'}
                  </div>
                  <button
                    type="button"
                    onClick={() => setMode('add')}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Save login for this site</span>
                  </button>
                </div>
              ) : (
                (isWebPage ? matching : entries.slice(0, 5)).map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2.5 rounded-lg bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                          {entry.title}
                        </div>
                        <div className="text-[11px] font-mono text-neutral-500 truncate">
                          {entry.username}
                        </div>
                      </div>
                      {isWebPage && (
                        <button
                          type="button"
                          onClick={() => {
                            onAutofillCurrentPage(entry);
                            onClose();
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-md cursor-pointer shrink-0"
                        >
                          Autofill
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => copyText(entry.username, `pu-${entry.id}`, 'Username')}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1 text-[11px] text-neutral-600 dark:text-neutral-300 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded cursor-pointer"
                      >
                        {copiedId === `pu-${entry.id}` ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>Copy User</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(entry.password, `pp-${entry.id}`, 'Password')}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1 text-[11px] text-neutral-600 dark:text-neutral-300 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded cursor-pointer"
                      >
                        {copiedId === `pp-${entry.id}` ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>Copy Pass</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* MODE: QUICK SAVE */}
          {mode === 'add' && (
            <form onSubmit={handleQuickSave} className="space-y-2">
              <input
                type="text"
                required
                value={saveDomain}
                onChange={(e) => setSaveDomain(e.target.value)}
                placeholder="Website (e.g., github.com)"
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
              />
              <input
                type="text"
                required
                value={saveUser}
                onChange={(e) => setSaveUser(e.target.value)}
                placeholder="Username or email"
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  required
                  value={savePass}
                  onChange={(e) => setSavePass(e.target.value)}
                  placeholder="Password"
                  className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
                />
                <button
                  type="button"
                  title="Generate strong password"
                  onClick={() =>
                    setSavePass(
                      generateStrongPassword({
                        length: 18,
                        uppercase: true,
                        lowercase: true,
                        numbers: true,
                        symbols: true,
                      })
                    )
                  }
                  className="p-1.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-lg cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                </button>
              </div>
              <button
                type="submit"
                className="w-full py-2 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 rounded-lg cursor-pointer"
              >
                Encrypt & Save Login
              </button>
            </form>
          )}

          {/* MODE: QUICK GENERATOR */}
          {mode === 'generate' && (
            <div className="space-y-2.5">
              <div className="p-2.5 rounded-lg bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 font-mono text-xs text-neutral-900 dark:text-neutral-100 break-all select-all">
                {genPw}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setGenPw(
                      generateStrongPassword({
                        length: 18,
                        uppercase: true,
                        lowercase: true,
                        numbers: true,
                        symbols: true,
                      })
                    )
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>New</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyText(genPw, 'pop-gen', 'Strong password')}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg cursor-pointer"
                >
                  {copiedId === 'pop-gen' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>Copy</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-[11px]">
        <span className="text-neutral-500 dark:text-neutral-400">
          {unlocked ? 'AES-256-GCM unlocked' : 'Encrypted locally'}
        </span>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenFullVault();
          }}
          className="font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
        >
          Open Full Vault
        </button>
      </div>
    </div>
  );
}
