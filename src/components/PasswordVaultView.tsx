import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  EncryptedVaultBlob,
  PasswordCategory,
  PasswordEntry,
} from '../types/browser';
import {
  evaluatePasswordStrength,
  generateStrongPassword,
  normalizeDomain,
  PasswordGenOptions,
} from '../utils/passwordCrypto';

interface PasswordVaultViewProps {
  hasVault: boolean;
  unlocked: boolean;
  entries: PasswordEntry[];
  encryptedBlob: EncryptedVaultBlob | null;
  autoLockMinutes: number;
  onChangeAutoLockMinutes: (minutes: number) => void;
  onCreateVault: (masterPassword: string) => Promise<void>;
  onUnlockVault: (masterPassword: string) => Promise<void>;
  onChangeMasterPassphrase: (newMasterPassword: string) => Promise<void>;
  onLockVault: () => void;
  onResetVault: () => void;
  onSaveEntry: (entry: PasswordEntry) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onImportEncryptedBlob: (blob: EncryptedVaultBlob) => void;
  onOpenAndAutofill: (entry: PasswordEntry) => void;
  onNotify: (message: string) => void;
}

const CATEGORIES: ('All' | PasswordCategory)[] = ['All', 'Login', 'Work', 'Finance', 'Personal'];

export default function PasswordVaultView({
  hasVault,
  unlocked,
  entries,
  encryptedBlob,
  autoLockMinutes,
  onChangeAutoLockMinutes,
  onCreateVault,
  onUnlockVault,
  onChangeMasterPassphrase,
  onLockVault,
  onResetVault,
  onSaveEntry,
  onDeleteEntry,
  onImportEncryptedBlob,
  onOpenAndAutofill,
  onNotify,
}: PasswordVaultViewProps) {
  const [masterDraft, setMasterDraft] = useState('');
  const [confirmDraft, setConfirmDraft] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | PasswordCategory>('All');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<PasswordEntry | null>(null);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [showGenerator, setShowGenerator] = useState(false);
  const [showChangeKey, setShowChangeKey] = useState(false);
  const [newKeyDraft, setNewKeyDraft] = useState('');
  const [newKeyConfirm, setNewKeyConfirm] = useState('');
  const [keyChangeError, setKeyChangeError] = useState<string | null>(null);
  const [keyChangeBusy, setKeyChangeBusy] = useState(false);
  const [genOpts, setGenOpts] = useState<PasswordGenOptions>({
    length: 18,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
  });
  const [generatedPw, setGeneratedPw] = useState(() =>
    generateStrongPassword({
      length: 18,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
    })
  );

  // Local offline Autofill Test Form state
  const [testEmail, setTestEmail] = useState('');
  const [testPass, setTestPass] = useState('');
  const [testFilledFrom, setTestFilledFrom] = useState<string | null>(null);

  const importRef = useRef<HTMLInputElement>(null);
  const clipboardTimerRef = useRef<number | null>(null);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (categoryFilter !== 'All' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.domain.toLowerCase().includes(q) ||
        e.username.toLowerCase().includes(q)
      );
    });
  }, [entries, searchQuery, categoryFilter]);

  const activeEntry =
    entries.find((e) => e.id === selectedId) || filteredEntries[0] || null;

  const copyToClipboard = async (text: string, key: string, label: string, isSecret = false) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(
        isSecret
          ? `${label} copied (auto-clears in 30s)`
          : `${label} copied to clipboard`
      );
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
      if (isSecret) {
        if (clipboardTimerRef.current) {
          window.clearTimeout(clipboardTimerRef.current);
        }
        clipboardTimerRef.current = window.setTimeout(() => {
          navigator.clipboard.writeText('').catch(() => {
            // Ignore if document is unfocused
          });
        }, 30000);
      }
    } catch {
      onNotify('Clipboard access was blocked by the browser.');
    }
  };

  const handleChangeKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyChangeError(null);
    if (newKeyDraft.length < 8) {
      setKeyChangeError('New passphrase must be at least 8 characters.');
      return;
    }
    if (newKeyDraft !== newKeyConfirm) {
      setKeyChangeError('New passphrases do not match.');
      return;
    }
    setKeyChangeBusy(true);
    try {
      await onChangeMasterPassphrase(newKeyDraft);
      setNewKeyDraft('');
      setNewKeyConfirm('');
      setShowChangeKey(false);
    } catch (err) {
      setKeyChangeError(err instanceof Error ? err.message : 'Could not rotate master key.');
    } finally {
      setKeyChangeBusy(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (masterDraft.length < 8) {
      setAuthError('Please choose a master passphrase with at least 8 characters.');
      return;
    }
    if (masterDraft !== confirmDraft) {
      setAuthError('Passphrases do not match.');
      return;
    }
    setAuthBusy(true);
    try {
      await onCreateVault(masterDraft);
      setMasterDraft('');
      setConfirmDraft('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not create encrypted vault.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!masterDraft) {
      setAuthError('Enter your master passphrase to unlock.');
      return;
    }
    setAuthBusy(true);
    try {
      await onUnlockVault(masterDraft);
      setMasterDraft('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Incorrect master passphrase.');
    } finally {
      setAuthBusy(false);
    }
  };

  const startNewEntry = () => {
    setEditingEntry({
      id: `pw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: '',
      domain: '',
      username: '',
      password: generateStrongPassword(genOpts),
      notes: '',
      category: 'Login',
      updatedAt: Date.now(),
    });
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    const cleanDomain = normalizeDomain(editingEntry.domain);
    const cleaned: PasswordEntry = {
      ...editingEntry,
      title: editingEntry.title.trim() || cleanDomain || 'Untitled Login',
      domain: cleanDomain,
      username: editingEntry.username.trim(),
      updatedAt: Date.now(),
    };
    await onSaveEntry(cleaned);
    setSelectedId(cleaned.id);
    setEditingEntry(null);
  };

  const handleExportEncryptedBackup = () => {
    if (!encryptedBlob) return;
    const blob = new Blob([JSON.stringify(encryptedBlob, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omara_encrypted_vault_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Encrypted vault backup downloaded (AES-256-GCM ciphertext only)');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as EncryptedVaultBlob;
      if (parsed.version !== 1 || !parsed.salt || !parsed.iv || !parsed.ciphertext) {
        throw new Error('Not a valid Omara encrypted vault file.');
      }
      onImportEncryptedBlob(parsed);
      onNotify('Encrypted vault backup imported. Enter its master passphrase to unlock.');
    } catch {
      onNotify('Could not import file—please choose a valid Omara encrypted vault backup.');
    } finally {
      e.target.value = '';
    }
  };

  // LOCKED OR FIRST-TIME SETUP SCREEN
  if (!unlocked) {
    return (
      <div className="h-full overflow-y-auto bg-[#f7f7f7] dark:bg-[#1e1e1e] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-xs">
          <div className="flex items-center gap-2.5 text-sky-700 dark:text-sky-400">
            <KeyRound className="w-5 h-5" />
            <span className="text-xs font-semibold">Offline AES-256-GCM Encrypted Vault</span>
          </div>

          <h1 className="mt-2.5 text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
            {hasVault ? 'Unlock Your Password Vault' : 'Create Your Local Password Vault'}
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
            {hasVault
              ? 'Enter your master passphrase to decrypt your saved logins locally. Nothing ever leaves this device.'
              : 'Set a local master passphrase to encrypt all saved logins with PBKDF2 + AES-256-GCM right inside your browser.'}
          </p>

          {!hasVault ? (
            <form onSubmit={handleCreateSubmit} className="mt-5 space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  Master Passphrase (at least 8 characters)
                </label>
                <input
                  type="password"
                  value={masterDraft}
                  onChange={(e) => setMasterDraft(e.target.value)}
                  placeholder="Choose a strong passphrase..."
                  autoComplete="new-password"
                  className="w-full px-3 py-2 text-sm bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
                />
                {masterDraft && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex-1 h-1.5 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all ${evaluatePasswordStrength(masterDraft).colorClass}`}
                        style={{ width: `${evaluatePasswordStrength(masterDraft).score * 25}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-medium text-neutral-500">
                      {evaluatePasswordStrength(masterDraft).label}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  Confirm Master Passphrase
                </label>
                <input
                  type="password"
                  value={confirmDraft}
                  onChange={(e) => setConfirmDraft(e.target.value)}
                  placeholder="Re-enter your passphrase..."
                  autoComplete="new-password"
                  className="w-full px-3 py-2 text-sm bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
                />
              </div>

              {authError && (
                <p className="text-xs text-red-600 dark:text-red-400">{authError}</p>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{authBusy ? 'Encrypting Vault...' : 'Create Encrypted Vault'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleUnlockSubmit} className="mt-5 space-y-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                  Master Passphrase
                </label>
                <input
                  type="password"
                  value={masterDraft}
                  onChange={(e) => setMasterDraft(e.target.value)}
                  placeholder="Enter your master passphrase..."
                  autoComplete="current-password"
                  className="w-full px-3 py-2 text-sm bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
                />
              </div>

              {authError && (
                <p className="text-xs text-red-600 dark:text-red-400">{authError}</p>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>{authBusy ? 'Decrypting...' : 'Unlock Vault'}</span>
              </button>
            </form>
          )}

          <div className="mt-5 pt-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
            <input
              ref={importRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleImportFile}
            />
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="inline-flex items-center gap-1 hover:text-neutral-800 dark:hover:text-neutral-200 cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              <span>Import Encrypted Backup</span>
            </button>

            {hasVault && (
              <div>
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                  >
                    Reset Vault
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onResetVault();
                        setConfirmReset(false);
                        setMasterDraft('');
                        setAuthError(null);
                      }}
                      className="font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      Confirm Erase
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // UNLOCKED VAULT MANAGER
  return (
    <div className="h-full flex flex-col bg-[#f7f7f7] dark:bg-[#1e1e1e] overflow-hidden">
      {/* Top Vault Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-white dark:bg-[#262626] border-b border-neutral-200 dark:border-neutral-800 shrink-0">
        <div className="flex items-center gap-2.5">
          <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <div>
            <div className="text-sm font-bold text-neutral-900 dark:text-neutral-50">
              Omara Password Vault
            </div>
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono tabular-nums">
              {entries.length} encrypted {entries.length === 1 ? 'login' : 'logins'} · AES-256-GCM offline
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Auto-lock timer"
            value={autoLockMinutes}
            onChange={(e) => onChangeAutoLockMinutes(Number(e.target.value))}
            className="text-xs bg-[#f7f7f7] dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg px-2.5 py-1.5 text-neutral-700 dark:text-neutral-200"
          >
            <option value={5}>Auto-lock: 5 min</option>
            <option value={15}>Auto-lock: 15 min</option>
            <option value={30}>Auto-lock: 30 min</option>
            <option value={0}>Auto-lock: Manual</option>
          </select>

          <button
            type="button"
            onClick={() => setShowGenerator((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              showGenerator
                ? 'border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300'
                : 'border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Generator</span>
          </button>

          <button
            type="button"
            onClick={() => setShowChangeKey((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
              showChangeKey
                ? 'border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300'
                : 'border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Change Key</span>
          </button>

          <button
            type="button"
            onClick={handleExportEncryptedBackup}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Backup</span>
          </button>

          <button
            type="button"
            onClick={startNewEntry}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Login</span>
          </button>

          <button
            type="button"
            onClick={onLockVault}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950 rounded-lg transition-colors cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock Now</span>
          </button>
        </div>
      </div>

      {/* Optional Change Master Passphrase Bar */}
      {showChangeKey && (
        <form
          onSubmit={handleChangeKeySubmit}
          className="px-5 py-3 bg-neutral-100/80 dark:bg-[#262626]/70 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center gap-2.5 shrink-0"
        >
          <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
            Re-encrypt vault with a new master passphrase:
          </span>
          <input
            type="password"
            value={newKeyDraft}
            onChange={(e) => setNewKeyDraft(e.target.value)}
            placeholder="New passphrase (min 8 chars)"
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
          />
          <input
            type="password"
            value={newKeyConfirm}
            onChange={(e) => setNewKeyConfirm(e.target.value)}
            placeholder="Confirm new passphrase"
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-700 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
          />
          <button
            type="submit"
            disabled={keyChangeBusy}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 disabled:opacity-50 rounded-lg cursor-pointer"
          >
            {keyChangeBusy ? 'Re-encrypting...' : 'Update Key'}
          </button>
          {keyChangeError && (
            <span className="text-xs text-red-600 dark:text-red-400">{keyChangeError}</span>
          )}
        </form>
      )}

      {/* Optional Collapsible Password Generator Strip */}
      {showGenerator && (
        <div className="px-5 py-3.5 bg-neutral-100/80 dark:bg-[#262626]/70 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2 flex-1 min-w-[260px]">
            <code className="flex-1 px-3 py-2 text-xs font-mono bg-white dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 select-all truncate">
              {generatedPw}
            </code>
            <button
              type="button"
              onClick={() => setGeneratedPw(generateStrongPassword(genOpts))}
              title="Generate new password"
              className="p-2 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 hover:bg-[#f7f7f7] dark:hover:bg-neutral-700 rounded-lg cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-neutral-700 dark:text-neutral-200" />
            </button>
            <button
              type="button"
              onClick={() => copyToClipboard(generatedPw, 'gen', 'Generated password')}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {copiedKey === 'gen' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>Copy</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-700 dark:text-neutral-300">
            <label className="inline-flex items-center gap-1.5 font-mono">
              <span>Len: {genOpts.length}</span>
              <input
                type="range"
                min={10}
                max={36}
                value={genOpts.length}
                onChange={(e) => {
                  const next = { ...genOpts, length: Number(e.target.value) };
                  setGenOpts(next);
                  setGeneratedPw(generateStrongPassword(next));
                }}
                className="w-20 accent-sky-600"
              />
            </label>
            {(
              [
                { key: 'uppercase', label: 'A-Z' },
                { key: 'lowercase', label: 'a-z' },
                { key: 'numbers', label: '0-9' },
                { key: 'symbols', label: '!@#' },
              ] as const
            ).map((opt) => (
              <label key={opt.key} className="inline-flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={genOpts[opt.key]}
                  onChange={() => {
                    const next = { ...genOpts, [opt.key]: !genOpts[opt.key] };
                    setGenOpts(next);
                    setGeneratedPw(generateStrongPassword(next));
                  }}
                  className="accent-sky-600"
                />
                <span className="font-mono">{opt.label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Main Two-Column Vault Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left List Pane */}
        <div className="w-80 shrink-0 border-r border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#262626] flex flex-col">
          <div className="p-3 border-b border-neutral-200 dark:border-neutral-800 space-y-2">
            <div className="flex items-center gap-2 px-2.5 py-1.5 bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg">
              <Search className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search logins or websites..."
                className="flex-1 bg-transparent text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    categoryFilter === cat
                      ? 'bg-neutral-900 dark:bg-sky-600 text-white'
                      : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
            {filteredEntries.length === 0 ? (
              <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                {entries.length === 0
                  ? 'No logins saved yet. Click "Add Login" above to encrypt your first credential offline.'
                  : 'No saved logins match your search.'}
              </div>
            ) : (
              filteredEntries.map((entry) => {
                const selected = !editingEntry && activeEntry?.id === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => {
                      setEditingEntry(null);
                      setSelectedId(entry.id);
                    }}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-sky-50/70 dark:bg-sky-950/40 border-l-2 border-l-sky-600'
                        : 'hover:bg-[#f7f7f7] dark:hover:bg-neutral-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                        {entry.title}
                      </span>
                      <span className="text-[10px] text-neutral-400 shrink-0">{entry.category}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] font-mono text-neutral-500 dark:text-neutral-400 truncate">
                      {entry.username || entry.domain}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detail / Editor + Offline Autofill Test Area */}
        <div className="flex-1 min-w-0 overflow-y-auto p-6">
          <div className="max-w-2xl mx-auto space-y-6">
            {editingEntry ? (
              <form
                onSubmit={handleSaveForm}
                className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-4"
              >
                <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
                  <h2 className="text-base font-bold text-neutral-900 dark:text-neutral-50">
                    {entries.some((e) => e.id === editingEntry.id)
                      ? 'Edit Encrypted Login'
                      : 'Add New Encrypted Login'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setEditingEntry(null)}
                    className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      Title
                    </label>
                    <input
                      type="text"
                      required
                      value={editingEntry.title}
                      onChange={(e) => setEditingEntry({ ...editingEntry, title: e.target.value })}
                      placeholder="e.g., GitHub, Email, Bank"
                      className="w-full px-3 py-2 text-xs bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      Category
                    </label>
                    <select
                      value={editingEntry.category}
                      onChange={(e) =>
                        setEditingEntry({
                          ...editingEntry,
                          category: e.target.value as PasswordCategory,
                        })
                      }
                      className="w-full px-3 py-2 text-xs bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100"
                    >
                      <option value="Login">Login</option>
                      <option value="Work">Work</option>
                      <option value="Finance">Finance</option>
                      <option value="Personal">Personal</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Website Address (for automatic matching & autofill)
                  </label>
                  <input
                    type="text"
                    required
                    value={editingEntry.domain}
                    onChange={(e) => setEditingEntry({ ...editingEntry, domain: e.target.value })}
                    placeholder="e.g., github.com or news.ycombinator.com"
                    className="w-full px-3 py-2 text-xs font-mono bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Username or Email
                  </label>
                  <input
                    type="text"
                    required
                    value={editingEntry.username}
                    onChange={(e) =>
                      setEditingEntry({ ...editingEntry, username: e.target.value })
                    }
                    placeholder="omar@example.com"
                    className="w-full px-3 py-2 text-xs font-mono bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingEntry({
                          ...editingEntry,
                          password: generateStrongPassword(genOpts),
                        })
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Generate Strong</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={editingEntry.password}
                    onChange={(e) =>
                      setEditingEntry({ ...editingEntry, password: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
                  />
                  {editingEntry.password && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${evaluatePasswordStrength(editingEntry.password).colorClass}`}
                          style={{
                            width: `${evaluatePasswordStrength(editingEntry.password).score * 25}%`,
                          }}
                        />
                      </div>
                      <span className="text-[11px] text-neutral-500">
                        {evaluatePasswordStrength(editingEntry.password).label}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    Private Notes (optional, also encrypted)
                  </label>
                  <textarea
                    rows={3}
                    value={editingEntry.notes}
                    onChange={(e) => setEditingEntry({ ...editingEntry, notes: e.target.value })}
                    placeholder="Recovery hints, account number, or backup notes..."
                    className="w-full px-3 py-2 text-xs bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingEntry(null)}
                    className="px-4 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 rounded-lg cursor-pointer"
                  >
                    Encrypt & Save Offline
                  </button>
                </div>
              </form>
            ) : activeEntry ? (
              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
                  <div>
                    <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      {activeEntry.category} · {activeEntry.domain}
                    </div>
                    <h2 className="mt-0.5 text-lg font-bold text-neutral-900 dark:text-neutral-50">
                      {activeEntry.title}
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenAndAutofill(activeEntry)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open & Autofill</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingEntry(activeEntry)}
                      className="px-3 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onDeleteEntry(activeEntry.id);
                        setSelectedId(null);
                      }}
                      aria-label="Delete login"
                      className="p-1.5 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Username Field */}
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800">
                  <div className="min-w-0">
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      Username / Email
                    </div>
                    <div className="mt-0.5 text-sm font-mono text-neutral-900 dark:text-neutral-100 truncate">
                      {activeEntry.username}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(activeEntry.username, `u-${activeEntry.id}`, 'Username')
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#262626] hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg cursor-pointer shrink-0"
                  >
                    {copiedKey === `u-${activeEntry.id}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copy</span>
                  </button>
                </div>

                {/* Password Field */}
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-lg bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
                      <span>Password</span>
                      <span>·</span>
                      <span>{evaluatePasswordStrength(activeEntry.password).label}</span>
                    </div>
                    <div className="mt-0.5 text-sm font-mono text-neutral-900 dark:text-neutral-100 truncate">
                      {revealedIds[activeEntry.id]
                        ? activeEntry.password
                        : '•'.repeat(Math.min(20, Math.max(10, activeEntry.password.length)))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedIds((prev) => ({
                          ...prev,
                          [activeEntry.id]: !prev[activeEntry.id],
                        }))
                      }
                      aria-label={revealedIds[activeEntry.id] ? 'Hide password' : 'Show password'}
                      className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#262626] rounded-lg cursor-pointer"
                    >
                      {revealedIds[activeEntry.id] ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(
                          activeEntry.password,
                          `p-${activeEntry.id}`,
                          'Password',
                          true
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#262626] hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg cursor-pointer"
                    >
                      {copiedKey === `p-${activeEntry.id}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>Copy</span>
                    </button>
                  </div>
                </div>

                {activeEntry.notes && (
                  <div className="p-3.5 rounded-lg bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800">
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
                      Encrypted Notes
                    </div>
                    <p className="text-xs text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap leading-relaxed">
                      {activeEntry.notes}
                    </p>
                  </div>
                )}

                {/* Instant Test Autofill into Local Practice Form */}
                <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-neutral-500 dark:text-neutral-400">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Encrypted locally with PBKDF2-SHA256 & AES-256-GCM
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTestEmail(activeEntry.username);
                      setTestPass(activeEntry.password);
                      setTestFilledFrom(activeEntry.title);
                      onNotify(`Autofilled "${activeEntry.title}" into the test form below`);
                    }}
                    className="font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Test Autofill Below
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-8 text-center">
                <KeyRound className="w-8 h-8 text-neutral-300 dark:text-neutral-700 mx-auto" />
                <h2 className="mt-3 text-base font-semibold text-neutral-900 dark:text-neutral-100">
                  Your Offline Vault Is Ready
                </h2>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto">
                  Save website logins here or from the key icon in your toolbar while browsing. Everything is encrypted before touching device storage.
                </p>
                <button
                  type="button"
                  onClick={startNewEntry}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Your First Login</span>
                </button>
              </div>
            )}

            {/* Offline Autofill Test Form */}
            <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    Offline Autofill Sandbox
                  </h3>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Verify how Omara fills login fields locally without sending credentials anywhere.
                  </p>
                </div>
                {testFilledFrom && (
                  <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    Filled from {testFilledFrom}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                  placeholder="Username or email field..."
                  className="px-3 py-2 text-xs font-mono bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
                />
                <input
                  type="password"
                  value={testPass}
                  onChange={(e) => setTestPass(e.target.value)}
                  placeholder="Password field..."
                  className="px-3 py-2 text-xs font-mono bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-sky-600"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
