import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileText,
  Heading1,
  Heading2,
  List,
  Plus,
  Printer,
  Quote,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { DocBlock, LocalFileRecord } from '../types/browser';
import { exportBlocksToDocx, exportBlocksToMarkdown } from '../utils/documentEngine';

interface DocStudioViewProps {
  file: LocalFileRecord | null;
  allDocs: LocalFileRecord[];
  onSelectFile: (id: string) => void;
  onUpdateFile: (updated: LocalFileRecord) => void;
  onCreateNewDoc: () => void;
  onUploadFiles: (files: FileList) => void;
}

export default function DocStudioView({
  file,
  allDocs,
  onSelectFile,
  onUpdateFile,
  onCreateNewDoc,
  onUploadFiles,
}: DocStudioViewProps) {
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

  const blocks = useMemo<DocBlock[]>(
    () => file?.docBlocks || [{ id: 'empty-1', type: 'h1', text: 'Untitled Document' }],
    [file]
  );

  const wordCount = useMemo(() => {
    const joined = blocks.map((b) => b.text).join(' ').trim();
    return joined ? joined.split(/\s+/).length : 0;
  }, [blocks]);

  const updateBlocks = (next: DocBlock[]) => {
    if (!file) return;
    onUpdateFile({
      ...file,
      docBlocks: next,
      updatedAt: Date.now(),
    });
  };

  const addBlock = (type: DocBlock['type']) => {
    const next: DocBlock[] = [
      ...blocks,
      { id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type, text: '' },
    ];
    updateBlocks(next);
  };

  const updateBlockText = (id: string, text: string) => {
    updateBlocks(blocks.map((b) => (b.id === id ? { ...b, text } : b)));
  };

  const updateBlockType = (id: string, type: DocBlock['type']) => {
    updateBlocks(blocks.map((b) => (b.id === id ? { ...b, type } : b)));
  };

  const removeBlock = (id: string) => {
    if (blocks.length <= 1) return;
    updateBlocks(blocks.filter((b) => b.id !== id));
  };

  const handleExportDocx = async () => {
    if (!file) return;
    await exportBlocksToDocx(file.name, blocks);
    setStatusNote('Exported native Word .docx file');
    setTimeout(() => setStatusNote(null), 2500);
  };

  const handleExportMd = () => {
    if (!file) return;
    exportBlocksToMarkdown(file.name, blocks);
    setStatusNote('Exported Markdown .md file');
    setTimeout(() => setStatusNote(null), 2500);
  };

  if (!file) {
    return (
      <div className="h-full flex items-center justify-center bg-[#f7f7f7] dark:bg-[#1e1e1e] p-6">
        <div className="text-center max-w-sm">
          <FileText className="w-8 h-8 text-sky-600 dark:text-sky-400 mx-auto" />
          <h2 className="mt-3 text-base font-semibold text-neutral-900 dark:text-neutral-100">
            No Word document open
          </h2>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            Create a fresh local Word document or import any .docx, .md, or .txt file.
          </p>
          <button
            type="button"
            onClick={onCreateNewDoc}
            className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 rounded-lg cursor-pointer"
          >
            New Word Document
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-neutral-100 dark:bg-[#1e1e1e]">
      {/* Document Extension Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-[#f7f7f7] dark:bg-[#262626]">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
          <select
            aria-label="Select Word document"
            value={file.id}
            onChange={(e) => onSelectFile(e.target.value)}
            className="text-xs font-semibold bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg px-2.5 py-1.5 text-neutral-900 dark:text-neutral-100 max-w-[230px] truncate"
          >
            {allDocs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onCreateNewDoc}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
          <input
            ref={uploadRef}
            type="file"
            accept=".docx,.md,.txt"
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
            onClick={() => uploadRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import .docx / .md</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {statusNote && (
            <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              {statusNote}
            </span>
          )}
          <span className="text-xs font-mono tabular-nums text-neutral-500 dark:text-neutral-400 mr-1">
            {wordCount} words
          </span>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportMd}
            className="px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            Export .md
          </button>
          <button
            type="button"
            onClick={handleExportDocx}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-600 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .docx</span>
          </button>
        </div>
      </div>

      {/* Block Insert Strip */}
      <div className="flex items-center gap-1.5 px-4 py-2 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#262626]/60 overflow-x-auto">
        <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 mr-2 whitespace-nowrap">
          Insert block:
        </span>
        {[
          { type: 'h1' as const, label: 'Title', icon: Heading1 },
          { type: 'h2' as const, label: 'Heading', icon: Heading2 },
          { type: 'p' as const, label: 'Paragraph', icon: Type },
          { type: 'bullet' as const, label: 'Bullet', icon: List },
          { type: 'quote' as const, label: 'Quote', icon: Quote },
        ].map((btn) => {
          const Icon = btn.icon;
          return (
            <button
              key={btn.type}
              type="button"
              onClick={() => addBlock(btn.type)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Icon className="w-3.5 h-3.5 text-neutral-500" />
              <span>{btn.label}</span>
            </button>
          );
        })}
      </div>

      {/* Document Page Sheet */}
      <div className="flex-1 overflow-y-auto px-4 py-8">
        <div className="max-w-[780px] mx-auto bg-white dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-xs px-8 md:px-14 py-10 min-h-[760px]">
          <div className="mb-6 pb-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-4">
            <input
              type="text"
              value={file.name}
              onChange={(e) => onUpdateFile({ ...file, name: e.target.value, updatedAt: Date.now() })}
              aria-label="Document filename"
              className="text-xs font-mono text-neutral-500 dark:text-neutral-400 bg-transparent focus:outline-none focus:text-neutral-900 dark:focus:text-neutral-100 flex-1"
            />
            <span className="text-[11px] text-neutral-400 whitespace-nowrap">
              Omara Word Studio · Saved Only on This Device
            </span>
          </div>

          <div className="space-y-4">
            {blocks.map((block) => (
              <div key={block.id} className="group flex items-start gap-2.5">
                <select
                  aria-label="Block format"
                  value={block.type}
                  onChange={(e) => updateBlockType(block.id, e.target.value as DocBlock['type'])}
                  className="mt-1 text-[11px] font-mono text-neutral-400 dark:text-neutral-500 bg-transparent hover:text-neutral-800 dark:hover:text-neutral-200 focus:outline-none cursor-pointer w-14 shrink-0"
                >
                  <option value="h1">H1</option>
                  <option value="h2">H2</option>
                  <option value="h3">H3</option>
                  <option value="p">Text</option>
                  <option value="bullet">List</option>
                  <option value="quote">Quote</option>
                </select>

                <div className="flex-1 min-w-0 flex items-start gap-2">
                  {block.type === 'bullet' && (
                    <span className="mt-1.5 text-neutral-400 select-none">•</span>
                  )}
                  <textarea
                    value={block.text}
                    rows={block.type === 'h1' || block.type === 'h2' ? 1 : Math.max(2, Math.ceil(block.text.length / 78))}
                    placeholder="Start writing..."
                    onChange={(e) => updateBlockText(block.id, e.target.value)}
                    className={`w-full bg-transparent resize-none focus:outline-none text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-300 dark:placeholder:text-neutral-700 ${
                      block.type === 'h1'
                        ? 'font-display text-2xl font-bold tracking-tight leading-snug'
                        : block.type === 'h2'
                          ? 'font-display text-lg font-semibold leading-snug pt-2'
                          : block.type === 'h3'
                            ? 'font-display text-base font-semibold leading-snug pt-1'
                            : block.type === 'quote'
                              ? 'text-sm italic text-neutral-600 dark:text-neutral-300 bg-[#f7f7f7] dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-800 rounded-lg px-3.5 py-2.5 leading-relaxed'
                              : 'text-[15px] leading-7'
                    }`}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => removeBlock(block.id)}
                  title="Remove block"
                  className="opacity-0 group-hover:opacity-100 mt-1 p-1 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 transition-opacity cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
