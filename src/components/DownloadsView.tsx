import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  HardDrive,
  Pause,
  Play,
  RotateCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DownloadRecord } from '../types/browser';
import {
  formatBytes,
  formatSpeed,
  loadDownloadBytes,
  triggerBrowserSave,
} from '../utils/downloadEngine';

function renderCategoryIcon(record: DownloadRecord) {
  const cat = record.inspection?.detectedCategory;
  const ext = record.filename.split('.').pop()?.toLowerCase() || '';
  if (cat === 'executable' || record.inspection?.riskLevel === 'high-risk') {
    return <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />;
  }
  if (ext === 'xlsx' || ext === 'csv') {
    return <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
  }
  if (cat === 'image' || ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) {
    return <FileImage className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
  }
  if (cat === 'archive' || ['zip', 'gz', 'tar', '7z', 'rar'].includes(ext)) {
    return <Archive className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
  }
  if (cat === 'text' || ['txt', 'md', 'json', 'xml', 'html'].includes(ext)) {
    return <FileCode2 className="w-4 h-4 text-neutral-600 dark:text-neutral-300 shrink-0" />;
  }
  return <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
}

function isOmaraEditableFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  return (
    lower.endsWith('.xlsx') ||
    lower.endsWith('.csv') ||
    lower.endsWith('.docx') ||
    lower.endsWith('.md') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.pdf')
  );
}

function isSafeRasterImage(record: DownloadRecord): boolean {
  const mime = (record.mimeType || '').toLowerCase();
  const sig = (record.inspection?.detectedSignature || '').toLowerCase();
  return (
    sig.includes('png') ||
    sig.includes('jpeg') ||
    sig.includes('gif') ||
    sig.includes('webp') ||
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/gif' ||
    mime === 'image/webp'
  );
}

function getProgressPercent(record: DownloadRecord): number {
  if (record.status === 'completed') return 100;
  if (!record.totalBytes || record.totalBytes <= 0) {
    return record.receivedBytes > 0 ? 50 : 0;
  }
  return Math.min(100, Math.round((record.receivedBytes / record.totalBytes) * 100));
}

function formatDateTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

interface DownloadsViewProps {
  downloads: DownloadRecord[];
  onStartDownload: (url: string) => void;
  onPauseDownload: (id: string) => void;
  onResumeDownload: (id: string) => void;
  onCancelDownload: (id: string) => void;
  onRetryDownload: (id: string) => void;
  onDeleteDownload: (id: string) => void;
  onClearFinished: () => void;
  onInspectLocalFiles: (files: FileList) => void;
  onOpenInOmara: (record: DownloadRecord) => void;
  onNotify: (msg: string) => void;
}

type DownloadFilter = 'all' | 'active' | 'paused' | 'completed' | 'flagged';
type InspectorTab = 'details' | 'hex' | 'preview';

export default function DownloadsView({
  downloads,
  onStartDownload,
  onPauseDownload,
  onResumeDownload,
  onCancelDownload,
  onRetryDownload,
  onDeleteDownload,
  onClearFinished,
  onInspectLocalFiles,
  onOpenInOmara,
  onNotify,
}: DownloadsViewProps) {
  const [urlInput, setUrlInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<DownloadFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(() => downloads[0]?.id ?? null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('details');
  const [expectedHash, setExpectedHash] = useState('');
  const [copiedHash, setCopiedHash] = useState(false);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const localFileInputRef = useRef<HTMLInputElement>(null);

  const selectedRecord = useMemo(
    () => downloads.find((d) => d.id === selectedId) || downloads[0] || null,
    [downloads, selectedId]
  );

  useEffect(() => {
    setExpectedHash('');
    setCopiedHash(false);
    setInspectorTab('details');
  }, [selectedRecord?.id]);

  // Load local image blob preview safely when preview tab is opened for a completed raster image
  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    if (
      inspectorTab === 'preview' &&
      selectedRecord &&
      selectedRecord.status === 'completed' &&
      isSafeRasterImage(selectedRecord)
    ) {
      loadDownloadBytes(selectedRecord.id).then((bytes) => {
        if (!active || !bytes) return;
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const blob = new Blob([copy.buffer], {
          type: selectedRecord.mimeType || 'image/png',
        });
        createdUrl = URL.createObjectURL(blob);
        setPreviewObjectUrl(createdUrl);
      });
    } else {
      setPreviewObjectUrl(null);
    }

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [inspectorTab, selectedRecord]);

  const filteredDownloads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return downloads.filter((d) => {
      if (filter === 'active' && d.status !== 'downloading' && d.status !== 'queued') return false;
      if (filter === 'paused' && d.status !== 'paused') return false;
      if (filter === 'completed' && d.status !== 'completed') return false;
      if (
        filter === 'flagged' &&
        d.inspection?.riskLevel !== 'caution' &&
        d.inspection?.riskLevel !== 'high-risk'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.filename.toLowerCase().includes(q) ||
        d.host.toLowerCase().includes(q) ||
        d.url.toLowerCase().includes(q) ||
        (d.inspection?.sha256 || '').toLowerCase().includes(q)
      );
    });
  }, [downloads, filter, searchQuery]);

  const totalStoredBytes = useMemo(
    () => downloads.reduce((sum, d) => sum + (d.receivedBytes || 0), 0),
    [downloads]
  );
  const activeCount = useMemo(
    () => downloads.filter((d) => d.status === 'downloading' || d.status === 'queued').length,
    [downloads]
  );
  const completedCount = useMemo(
    () => downloads.filter((d) => d.status === 'completed').length,
    [downloads]
  );

  const handleSubmitUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = urlInput.trim();
    if (!cleaned) return;
    onStartDownload(cleaned);
    setUrlInput('');
  };

  const handleSaveToComputer = async (record: DownloadRecord) => {
    const bytes = await loadDownloadBytes(record.id);
    if (!bytes) {
      onNotify('Offline file data is no longer in local storage. Click Retry to download again.');
      return;
    }
    triggerBrowserSave(bytes, record.filename, record.mimeType);
    onNotify(`Saved ${record.filename} to your computer.`);
  };

  const handleCopySha256 = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 1800);
    } catch {
      onNotify('Could not copy checksum to clipboard.');
    }
  };

  const normalizedExpected = expectedHash.trim().toLowerCase().replace(/\s+/g, '');
  const hashMatches =
    Boolean(normalizedExpected) &&
    Boolean(selectedRecord?.inspection?.sha256) &&
    normalizedExpected === selectedRecord!.inspection!.sha256.toLowerCase();

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files?.length) {
          onInspectLocalFiles(e.dataTransfer.files);
        }
      }}
      className="h-full overflow-y-auto bg-[#f7f7f7] dark:bg-[#1e1e1e] transition-colors"
    >
      <div className="max-w-6xl mx-auto px-6 py-8 md:py-10">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
              Download Manager
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <span className="font-mono tabular-nums">{downloads.length}</span>
              <span>tracked files</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formatBytes(totalStoredBytes)}</span>
              <span>stored offline</span>
              <span aria-hidden="true">·</span>
              <span>SHA-256 & magic-byte inspection</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={localFileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  onInspectLocalFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => localFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Inspect Local File</span>
            </button>
            {completedCount > 0 && (
              <button
                type="button"
                onClick={onClearFinished}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50/50 dark:hover:bg-red-950/30 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Finished</span>
              </button>
            )}
          </div>
        </div>

        {/* New Download Form */}
        <form onSubmit={handleSubmitUrl} className="mt-6">
          <div
            className={`flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-white dark:bg-[#262626] border rounded-xl p-2 transition-colors ${
              dragOver
                ? 'border-sky-500 ring-2 ring-sky-500/20'
                : 'border-neutral-200 dark:border-neutral-800 focus-within:border-sky-600 dark:focus-within:border-sky-400'
            }`}
          >
            <div className="flex items-center gap-2.5 flex-1 px-2">
              <Download className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Paste any public file URL to download with pause, resume & offline inspection (up to 20 MB)..."
                aria-label="File URL to download"
                className="flex-1 bg-transparent text-xs md:text-sm font-mono text-neutral-900 dark:text-neutral-100 placeholder:font-sans placeholder:text-neutral-400 focus:outline-none py-1.5"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Start Download
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-neutral-500 dark:text-neutral-400">
            <span>Try a safe public test file:</span>
            <button
              type="button"
              onClick={() =>
                onStartDownload(
                  'https://upload.wikimedia.org/wikipedia/commons/thumb/8/80/Wikipedia-logo-v2.svg/512px-Wikipedia-logo-v2.svg.png'
                )
              }
              className="text-neutral-700 dark:text-neutral-300 hover:text-sky-700 dark:hover:text-sky-400 underline underline-offset-4 decoration-slate-300 dark:decoration-slate-700 cursor-pointer"
            >
              Wikipedia Logo (.png)
            </button>
            <button
              type="button"
              onClick={() => onStartDownload('https://www.rfc-editor.org/rfc/rfc9110.txt')}
              className="text-neutral-700 dark:text-neutral-300 hover:text-sky-700 dark:hover:text-sky-400 underline underline-offset-4 decoration-slate-300 dark:decoration-slate-700 cursor-pointer"
            >
              HTTP Standard Spec (.txt, resumable)
            </button>
            <button
              type="button"
              onClick={() => onStartDownload('https://en.wikipedia.org/robots.txt')}
              className="text-neutral-700 dark:text-neutral-300 hover:text-sky-700 dark:hover:text-sky-400 underline underline-offset-4 decoration-slate-300 dark:decoration-slate-700 cursor-pointer"
            >
              Wikipedia robots.txt
            </button>
            <span className="hidden md:inline">· Or drag & drop any file from your computer to inspect offline.</span>
          </div>
        </form>

        {/* Summary Strip */}
        <div className="mt-6 grid grid-cols-3 border-y border-neutral-200 dark:border-neutral-800 divide-x divide-neutral-200 dark:divide-neutral-800">
          <div className="py-3.5 px-4">
            <div className="text-xs text-neutral-500 dark:text-neutral-400">Active Transfers</div>
            <div className="mt-0.5 text-xl font-semibold font-mono tabular-nums text-neutral-900 dark:text-neutral-50">
              {activeCount}
            </div>
          </div>
          <div className="py-3.5 px-4">
            <div className="text-xs text-neutral-500 dark:text-neutral-400">Verified Offline</div>
            <div className="mt-0.5 text-xl font-semibold font-mono tabular-nums text-neutral-900 dark:text-neutral-50">
              {completedCount}
            </div>
          </div>
          <div className="py-3.5 px-4">
            <div className="text-xs text-neutral-500 dark:text-neutral-400">Local Cache Size</div>
            <div className="mt-0.5 text-xl font-semibold font-mono tabular-nums text-neutral-900 dark:text-neutral-50">
              {formatBytes(totalStoredBytes)}
            </div>
          </div>
        </div>

        {/* Main Split Workspace: Queue + Offline Inspector */}
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Queue & Filters */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="flex-1 flex items-center gap-2 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-lg px-3 py-1.5 focus-within:border-sky-600 dark:focus-within:border-sky-400">
                <Search className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by filename, domain, or SHA-256..."
                  aria-label="Filter downloads"
                  className="flex-1 bg-transparent text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear filter"
                    className="p-0.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div
                className="flex items-center gap-1 p-1 bg-neutral-200/70 dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-x-auto shrink-0"
                role="tablist"
                aria-label="Filter downloads by status"
              >
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'active', label: 'Active' },
                    { id: 'paused', label: 'Paused' },
                    { id: 'completed', label: 'Completed' },
                    { id: 'flagged', label: 'Flagged' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={filter === tab.id}
                    onClick={() => setFilter(tab.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      filter === tab.id
                        ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 shadow-2xs'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredDownloads.length === 0 ? (
              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl px-6 py-12 text-center">
                <HardDrive className="w-8 h-8 text-neutral-400 dark:text-neutral-500 mx-auto" />
                <h2 className="mt-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  {downloads.length === 0 ? 'No downloaded files yet' : 'No downloads match your filter'}
                </h2>
                <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400 max-w-sm mx-auto leading-relaxed">
                  {downloads.length === 0
                    ? 'Paste a public file URL above to download with pause and resume, or drop any local file to inspect its SHA-256 hash and binary signature offline.'
                    : 'Reset your search or status filter to view all tracked files.'}
                </p>
              </div>
            ) : (
              <div className="bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl divide-y divide-neutral-200 dark:divide-neutral-800">
                {filteredDownloads.map((item) => {
                  const pct = getProgressPercent(item);
                  const isSelected = selectedRecord?.id === item.id;
                  const risk = item.inspection?.riskLevel;
                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedId(item.id)}
                      className={`p-4 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-sky-50/60 dark:bg-sky-950/25'
                          : 'hover:bg-[#f7f7f7] dark:hover:bg-neutral-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div className="mt-0.5">{renderCategoryIcon(item)}</div>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                              {item.filename}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                              <span className="font-mono truncate max-w-[200px]">
                                {item.source === 'local-inspect' ? 'Local File Inspection' : item.host}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {formatBytes(item.receivedBytes)}
                                {item.totalBytes ? ` / ${formatBytes(item.totalBytes)}` : ''}
                              </span>
                              {item.status === 'downloading' && item.speedBps > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums text-sky-700 dark:text-sky-400">
                                    {formatSpeed(item.speedBps)}
                                  </span>
                                </>
                              )}
                              {item.status === 'paused' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-700 dark:text-amber-400 font-medium">
                                    Paused ({item.resumable ? 'Resumable' : 'Will restart'})
                                  </span>
                                </>
                              )}
                              {item.status === 'completed' && risk && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={`font-medium ${
                                      risk === 'high-risk'
                                        ? 'text-red-700 dark:text-red-400'
                                        : risk === 'caution'
                                          ? 'text-amber-700 dark:text-amber-400'
                                          : 'text-emerald-700 dark:text-emerald-400'
                                    }`}
                                  >
                                    {risk === 'high-risk'
                                      ? 'High Risk'
                                      : risk === 'caution'
                                        ? 'Caution'
                                        : 'Verified Safe'}
                                  </span>
                                </>
                              )}
                              {item.status === 'failed' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-red-600 dark:text-red-400">
                                    {item.error || 'Transfer failed'}
                                  </span>
                                </>
                              )}
                              {item.status === 'canceled' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-neutral-500">Canceled</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Row Action Controls */}
                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {item.status === 'downloading' && (
                            <button
                              type="button"
                              onClick={() => onPauseDownload(item.id)}
                              title="Pause download"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-md hover:bg-amber-100 dark:hover:bg-amber-950/70 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Pause className="w-3 h-3" />
                              <span>Pause</span>
                            </button>
                          )}

                          {item.status === 'paused' && (
                            <button
                              type="button"
                              onClick={() => onResumeDownload(item.id)}
                              title="Resume download"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Play className="w-3 h-3" />
                              <span>Resume</span>
                            </button>
                          )}

                          {(item.status === 'downloading' || item.status === 'paused') && (
                            <button
                              type="button"
                              onClick={() => onCancelDownload(item.id)}
                              title="Cancel download"
                              aria-label="Cancel download"
                              className="p-1.5 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {(item.status === 'failed' || item.status === 'canceled') &&
                            item.source === 'remote' && (
                              <button
                                type="button"
                                onClick={() => onRetryDownload(item.id)}
                                title="Retry download"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <RotateCw className="w-3 h-3" />
                                <span>Retry</span>
                              </button>
                            )}

                          {item.status === 'completed' && (
                            <button
                              type="button"
                              onClick={() => handleSaveToComputer(item)}
                              title="Save file to your computer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-neutral-700 dark:text-neutral-200 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Download className="w-3 h-3" />
                              <span>Save</span>
                            </button>
                          )}

                          {item.status !== 'downloading' && (
                            <button
                              type="button"
                              onClick={() => onDeleteDownload(item.id)}
                              title="Remove from Download Manager"
                              aria-label="Remove download"
                              className="p-1.5 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Progress Bar for active or paused transfers */}
                      {(item.status === 'downloading' || item.status === 'paused') && (
                        <div className="mt-3 flex items-center gap-3">
                          <div className="flex-1 h-1.5 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-200 ${
                                item.status === 'paused' ? 'bg-amber-500' : 'bg-sky-600 dark:bg-sky-400'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400 w-9 text-right">
                            {pct}%
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Offline File Inspector */}
          <aside className="lg:col-span-5 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl p-5">
            {!selectedRecord ? (
              <div className="py-12 text-center">
                <ShieldCheck className="w-7 h-7 text-neutral-400 mx-auto" />
                <h2 className="mt-3 text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  Offline File Inspector
                </h2>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  Select any downloaded or local file to verify its SHA-256 hash, inspect magic bytes, and preview text or images safely offline.
                </p>
              </div>
            ) : (
              <div>
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
                  <div className="min-w-0">
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">
                      Offline File Inspector
                    </div>
                    <h2 className="mt-0.5 text-base font-semibold text-neutral-900 dark:text-neutral-50 break-all">
                      {selectedRecord.filename}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                      <span className="font-mono tabular-nums">
                        {formatBytes(selectedRecord.receivedBytes)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateTime(selectedRecord.completedAt || selectedRecord.updatedAt)}</span>
                    </div>
                  </div>
                </div>

                {/* Inspection Safety Verdict */}
                {selectedRecord.inspection ? (
                  <div
                    className={`mt-4 p-3.5 rounded-lg border text-xs ${
                      selectedRecord.inspection.riskLevel === 'high-risk'
                        ? 'bg-red-50/70 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-900 dark:text-red-200'
                        : selectedRecord.inspection.riskLevel === 'caution'
                          ? 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
                          : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold">
                      {selectedRecord.inspection.riskLevel === 'high-risk' ? (
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                      ) : selectedRecord.inspection.riskLevel === 'caution' ? (
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                      ) : (
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {selectedRecord.inspection.riskLevel === 'high-risk'
                          ? 'High-Risk File Type Detected'
                          : selectedRecord.inspection.riskLevel === 'caution'
                            ? 'Caution — Inspect Before Opening'
                            : 'Signature Verified Safe'}
                      </span>
                    </div>
                    <ul className="mt-2 space-y-1 text-[11px] leading-relaxed">
                      {selectedRecord.inspection.riskNotes.map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="mt-4 p-3.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#f7f7f7] dark:bg-[#1e1e1e] text-xs text-neutral-600 dark:text-neutral-400">
                    {selectedRecord.status === 'downloading'
                      ? 'SHA-256 hash and magic-byte inspection will run automatically once the transfer finishes.'
                      : selectedRecord.status === 'paused'
                        ? 'Resume this download to complete offline SHA-256 and binary signature inspection.'
                        : 'Inspection data is not available for incomplete transfers.'}
                  </div>
                )}

                {/* Inspector View Tabs */}
                {selectedRecord.inspection && (
                  <>
                    <div className="mt-4 flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg">
                      {(
                        [
                          { id: 'details', label: 'Checksum & Info' },
                          { id: 'hex', label: 'Hex Header' },
                          { id: 'preview', label: 'Safe Preview' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setInspectorTab(t.id)}
                          className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                            inspectorTab === t.id
                              ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 shadow-2xs'
                              : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    {inspectorTab === 'details' && (
                      <div className="mt-4 space-y-4">
                        <dl className="space-y-2.5 text-xs">
                          <div className="flex items-start justify-between gap-3 py-1.5 border-b border-neutral-100 dark:border-neutral-800">
                            <dt className="text-neutral-500 dark:text-neutral-400 shrink-0">Detected Signature</dt>
                            <dd className="font-medium text-neutral-900 dark:text-neutral-100 text-right">
                              {selectedRecord.inspection.detectedSignature}
                            </dd>
                          </div>
                          <div className="flex items-start justify-between gap-3 py-1.5 border-b border-neutral-100 dark:border-neutral-800">
                            <dt className="text-neutral-500 dark:text-neutral-400 shrink-0">Declared MIME</dt>
                            <dd className="font-mono text-neutral-800 dark:text-neutral-200 text-right break-all">
                              {selectedRecord.inspection.declaredMime}
                            </dd>
                          </div>
                          <div className="flex items-start justify-between gap-3 py-1.5 border-b border-neutral-100 dark:border-neutral-800">
                            <dt className="text-neutral-500 dark:text-neutral-400 shrink-0">Resumable Range</dt>
                            <dd className="text-neutral-800 dark:text-neutral-200 text-right">
                              {selectedRecord.source === 'local-inspect'
                                ? 'Local file'
                                : selectedRecord.resumable
                                  ? 'Supported (HTTP 206)'
                                  : 'Single-stream'}
                            </dd>
                          </div>
                          <div className="flex items-start justify-between gap-3 py-1.5 border-b border-neutral-100 dark:border-neutral-800">
                            <dt className="text-neutral-500 dark:text-neutral-400 shrink-0">Source</dt>
                            <dd className="font-mono text-[11px] text-neutral-700 dark:text-neutral-300 text-right break-all">
                              {selectedRecord.url}
                            </dd>
                          </div>
                        </dl>

                        {/* SHA-256 Checksum & Verifier */}
                        <div className="pt-1">
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                              SHA-256 Checksum (Offline)
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopySha256(selectedRecord.inspection!.sha256)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              {copiedHash ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Copy Hash</span>
                                </>
                              )}
                            </button>
                          </div>
                          <div className="p-2.5 rounded-lg bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 font-mono text-[11px] text-neutral-800 dark:text-neutral-200 break-all select-all">
                            {selectedRecord.inspection.sha256}
                          </div>

                          <div className="mt-3">
                            <label className="block text-[11px] font-medium text-neutral-600 dark:text-neutral-400 mb-1">
                              Verify against publisher SHA-256
                            </label>
                            <input
                              type="text"
                              value={expectedHash}
                              onChange={(e) => setExpectedHash(e.target.value)}
                              placeholder="Paste expected 64-character SHA-256 hash..."
                              className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 placeholder:font-sans placeholder:text-neutral-400 focus:outline-none focus:border-sky-600 dark:focus:border-sky-400"
                            />
                            {normalizedExpected && (
                              <div
                                className={`mt-2 flex items-center gap-1.5 text-xs font-medium ${
                                  hashMatches
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-red-700 dark:text-red-400'
                                }`}
                              >
                                {hashMatches ? (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>Exact SHA-256 match — file integrity confirmed.</span>
                                  </>
                                ) : (
                                  <>
                                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                                    <span>Checksum does not match expected hash.</span>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {inspectorTab === 'hex' && (
                      <div className="mt-4">
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mb-2">
                          First 128 bytes (hexadecimal + ASCII magic header)
                        </div>
                        <pre className="p-3 rounded-lg bg-neutral-950 text-neutral-200 font-mono text-[10px] leading-relaxed overflow-x-auto">
                          {selectedRecord.inspection.hexPreview || 'Empty file'}
                        </pre>
                      </div>
                    )}

                    {inspectorTab === 'preview' && (
                      <div className="mt-4">
                        {selectedRecord.inspection.textPreview !== null ? (
                          <pre className="p-3 rounded-lg bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 font-mono text-[11px] text-neutral-800 dark:text-neutral-200 max-h-64 overflow-auto whitespace-pre-wrap break-words">
                            {selectedRecord.inspection.textPreview}
                          </pre>
                        ) : previewObjectUrl ? (
                          <div className="p-3 rounded-lg bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center">
                            <img
                              src={previewObjectUrl}
                              alt={`Offline preview of ${selectedRecord.filename}`}
                              referrerPolicy="no-referrer"
                              className="max-h-56 max-w-full rounded object-contain"
                            />
                          </div>
                        ) : (
                          <div className="p-6 rounded-lg bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 text-center text-xs text-neutral-500 dark:text-neutral-400">
                            Safe inline preview is available for plain-text files and raster images (PNG, JPEG, GIF, WebP). Use Hex Header to inspect binary files safely.
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}

                {/* Inspector Footer Actions */}
                {selectedRecord.status === 'completed' && (
                  <div className="mt-5 pt-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveToComputer(selectedRecord)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Save to Computer</span>
                    </button>
                    {isOmaraEditableFile(selectedRecord.filename) && (
                      <button
                        type="button"
                        onClick={() => onOpenInOmara(selectedRecord)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Open in Omara</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

interface DownloadPopoverProps {
  downloads: DownloadRecord[];
  anchorBottom?: boolean;
  onStartDownload: (url: string) => void;
  onPauseDownload: (id: string) => void;
  onResumeDownload: (id: string) => void;
  onOpenFullManager: () => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

export function DownloadPopover({
  downloads,
  anchorBottom = false,
  onStartDownload,
  onPauseDownload,
  onResumeDownload,
  onOpenFullManager,
  onNotify,
  onClose,
}: DownloadPopoverProps) {
  const [quickUrl, setQuickUrl] = useState('');

  const handleSave = async (item: DownloadRecord) => {
    const bytes = await loadDownloadBytes(item.id);
    if (!bytes) {
      onNotify('Offline file data missing. Open Download Manager to retry.');
      return;
    }
    triggerBrowserSave(bytes, item.filename, item.mimeType);
    onNotify(`Saved ${item.filename}`);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`absolute right-0 ${
        anchorBottom ? 'bottom-11' : 'top-11'
      } z-50 w-88 max-w-[calc(100vw-16px)] max-h-[74dvh] overflow-y-auto bg-white dark:bg-[#2b2b2b] border border-neutral-200 dark:border-[#3d3d3d] rounded-xl shadow-xl p-4`}
    >
      <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <Download className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            Omara Download Manager
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close downloads panel"
          className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!quickUrl.trim()) return;
          onStartDownload(quickUrl.trim());
          setQuickUrl('');
        }}
        className="mt-3 flex items-center gap-1.5"
      >
        <input
          type="text"
          value={quickUrl}
          onChange={(e) => setQuickUrl(e.target.value)}
          placeholder="Paste file URL to download..."
          aria-label="Quick download URL"
          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-[#f7f7f7] dark:bg-[#1e1e1e] border border-neutral-200 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100 placeholder:font-sans placeholder:text-neutral-400 focus:outline-none focus:border-sky-600 dark:focus:border-sky-400"
        />
        <button
          type="submit"
          className="px-2.5 py-1.5 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer shrink-0"
        >
          Get
        </button>
      </form>

      <div className="mt-3 max-h-64 overflow-y-auto space-y-2">
        {downloads.length === 0 ? (
          <div className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
            No downloads yet. Paste a file URL above or open the full manager to inspect local files offline.
          </div>
        ) : (
          downloads.slice(0, 6).map((item) => {
            const pct = getProgressPercent(item);
            return (
              <div
                key={item.id}
                className="p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#f7f7f7]/70 dark:bg-[#1e1e1e]/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {renderCategoryIcon(item)}
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                        {item.filename}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                        {formatBytes(item.receivedBytes)}
                        {item.totalBytes ? ` / ${formatBytes(item.totalBytes)}` : ''}
                        {item.status === 'paused' ? ' · Paused' : ''}
                        {item.status === 'completed' && item.inspection
                          ? ` · ${item.inspection.riskLevel === 'safe' ? 'Verified' : item.inspection.riskLevel}`
                          : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {item.status === 'downloading' && (
                      <button
                        type="button"
                        onClick={() => onPauseDownload(item.id)}
                        title="Pause"
                        className="p-1 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-950/50 rounded cursor-pointer"
                      >
                        <Pause className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {item.status === 'paused' && (
                      <button
                        type="button"
                        onClick={() => onResumeDownload(item.id)}
                        title="Resume"
                        className="p-1 text-sky-700 dark:text-sky-400 hover:bg-sky-100 dark:hover:bg-sky-950/50 rounded cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {item.status === 'completed' && (
                      <button
                        type="button"
                        onClick={() => handleSave(item)}
                        title="Save to computer"
                        className="p-1 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {(item.status === 'downloading' || item.status === 'paused') && (
                  <div className="mt-2 h-1 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        item.status === 'paused' ? 'bg-amber-500' : 'bg-sky-600'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="mt-3 pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2">
        <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
          Offline SHA-256 check
        </span>
        <button
          type="button"
          onClick={() => {
            onOpenFullManager();
            onClose();
          }}
          className="px-3 py-1.5 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          Full Manager
        </button>
      </div>
    </div>
  );
}
