import React, { useRef, useState } from 'react';
import {
  File,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { LocalFileRecord } from '../types/browser';

interface VaultDeskViewProps {
  files: LocalFileRecord[];
  activePdf?: LocalFileRecord | null;
  mode: 'vault' | 'pdf';
  onOpenFile: (file: LocalFileRecord) => void;
  onDeleteFile: (id: string) => void;
  onCreateSpreadsheet: () => void;
  onCreateWordDoc: () => void;
  onUploadFiles: (files: FileList) => void;
  onBackToVault: () => void;
}

export default function VaultDeskView({
  files,
  activePdf,
  mode,
  onOpenFile,
  onDeleteFile,
  onCreateSpreadsheet,
  onCreateWordDoc,
  onUploadFiles,
  onBackToVault,
}: VaultDeskViewProps) {
  const [filter, setFilter] = useState<'all' | 'spreadsheet' | 'document' | 'pdf'>('all');
  const [search, setSearch] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  if (mode === 'pdf') {
    return (
      <div className="h-full flex flex-col bg-neutral-100 dark:bg-[#1e1e1e]">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-[#f7f7f7] dark:bg-[#262626]">
          <div className="flex items-center gap-2 text-xs font-semibold text-neutral-900 dark:text-neutral-100">
            <File className="w-4 h-4 text-red-600 dark:text-red-400" />
            <span>{activePdf?.name || 'PDF Viewer'}</span>
          </div>
          <button
            type="button"
            onClick={onBackToVault}
            className="px-3 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
          >
            Back to Document Hub
          </button>
        </div>
        {activePdf?.pdfDataUrl ? (
          <iframe
            title={activePdf.name}
            src={activePdf.pdfDataUrl}
            className="flex-1 w-full border-0 bg-white"
          />
        ) : (
          <div className="flex-1 flex items-center justify-center text-sm text-neutral-500">
            Select a PDF file from VaultDesk to inspect it offline.
          </div>
        )}
      </div>
    );
  }

  const filtered = files.filter((f) => {
    const matchesKind = filter === 'all' || f.kind === filter;
    const matchesSearch = !search.trim() || f.name.toLowerCase().includes(search.toLowerCase());
    return matchesKind && matchesSearch;
  });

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
        if (e.dataTransfer.files?.length) onUploadFiles(e.dataTransfer.files);
      }}
      className="h-full overflow-y-auto bg-[#f7f7f7] dark:bg-[#1e1e1e]"
    >
      <div className="max-w-5xl mx-auto px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
              My Files Hub
            </h1>
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Keep your Excel spreadsheets, Word documents, CSV tables, and PDFs organized right on your device—no sign-in needed.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCreateSpreadsheet}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-800 dark:text-neutral-100 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-600" />
              <span>New Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={onCreateWordDoc}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-neutral-800 dark:text-neutral-100 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-sky-600" />
              <span>New Word (.docx)</span>
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.csv,.docx,.md,.txt,.pdf"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  onUploadFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 hover:bg-neutral-800 dark:hover:bg-sky-500 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Open Files</span>
            </button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-neutral-200/70 dark:bg-[#262626] rounded-lg border border-neutral-200/60 dark:border-neutral-800">
            {[
              { id: 'all' as const, label: 'All Files' },
              { id: 'spreadsheet' as const, label: 'Excel & CSV' },
              { id: 'document' as const, label: 'Word & Notes' },
              { id: 'pdf' as const, label: 'PDFs' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-lg w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter local files..."
              className="flex-1 bg-transparent text-xs text-neutral-900 dark:text-neutral-100 focus:outline-none"
            />
          </div>
        </div>

        {/* Drop Hint Banner */}
        {dragOver && (
          <div className="mt-4 p-4 rounded-xl border-2 border-dashed border-sky-500 bg-sky-50 dark:bg-sky-950/30 text-center text-xs font-medium text-sky-800 dark:text-sky-300">
            Drop .xlsx, .csv, .docx, .md, or .pdf files to open them locally
          </div>
        )}

        {/* File Table */}
        <div className="mt-5 bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="py-14 text-center">
              <FolderOpen className="w-7 h-7 text-neutral-400 mx-auto" />
              <div className="mt-2 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                No matching local documents
              </div>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Drop any Excel, Word, CSV, Markdown, or PDF file here to start editing offline.
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f7f7f7] dark:bg-[#262626]/80 border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                <tr>
                  <th className="py-3 px-4 font-semibold">Document</th>
                  <th className="py-3 px-4 font-semibold">Extension</th>
                  <th className="py-3 px-4 font-semibold">Format</th>
                  <th className="py-3 px-4 font-semibold text-right">Size</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {filtered.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-[#f7f7f7]/70 dark:hover:bg-neutral-800/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenFile(item)}
                        className="flex items-center gap-2.5 font-medium text-neutral-900 dark:text-neutral-100 hover:text-sky-700 dark:hover:text-sky-400 cursor-pointer text-left"
                      >
                        {item.kind === 'spreadsheet' ? (
                          <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : item.kind === 'pdf' ? (
                          <File className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                        ) : (
                          <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                        )}
                        <span className="truncate max-w-[280px]">{item.name}</span>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-neutral-600 dark:text-neutral-400">
                      {item.kind === 'spreadsheet'
                        ? 'Excel Studio'
                        : item.kind === 'pdf'
                          ? 'PDF Reader'
                          : 'Word Studio'}
                    </td>
                    <td className="py-3 px-4 font-mono text-neutral-500 dark:text-neutral-400">
                      .{item.extension}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                      {item.sizeLabel}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenFile(item)}
                          className="px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteFile(item.id)}
                          aria-label={`Delete ${item.name}`}
                          className="p-1 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
