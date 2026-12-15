import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { LocalFileRecord, SheetData } from '../types/browser';
import {
  colIndexToLetter,
  evaluateSpreadsheetCell,
  exportSheetToCsv,
  exportWorkbookToXlsx,
} from '../utils/spreadsheetEngine';

interface SheetCraftViewProps {
  file: LocalFileRecord | null;
  allSpreadsheets: LocalFileRecord[];
  onSelectFile: (id: string) => void;
  onUpdateFile: (updated: LocalFileRecord) => void;
  onCreateNewSpreadsheet: () => void;
  onUploadFiles: (files: FileList) => void;
}

export default function SheetCraftView({
  file,
  allSpreadsheets,
  onSelectFile,
  onUpdateFile,
  onCreateNewSpreadsheet,
  onUploadFiles,
}: SheetCraftViewProps) {
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const sheets: SheetData[] = useMemo(() => {
    if (!file?.sheets?.length) {
      return [{ name: 'Sheet 1', rows: Array.from({ length: 8 }, () => ['', '', '', '', '']) }];
    }
    return file.sheets;
  }, [file]);

  const safeSheetIdx = Math.min(activeSheetIdx, sheets.length - 1);
  const activeSheet = sheets[safeSheetIdx];

  const updateSheets = (nextSheets: SheetData[]) => {
    if (!file) return;
    onUpdateFile({
      ...file,
      sheets: nextSheets,
      updatedAt: Date.now(),
    });
  };

  const updateCell = (row: number, col: number, value: string) => {
    const nextSheets = sheets.map((s, idx) => {
      if (idx !== safeSheetIdx) return s;
      const nextRows = s.rows.map((r, rIdx) => {
        if (rIdx !== row) return r;
        const copy = [...r];
        copy[col] = value;
        return copy;
      });
      return { ...s, rows: nextRows };
    });
    updateSheets(nextSheets);
  };

  const addRow = () => {
    const colCount = Math.max(4, activeSheet.rows[0]?.length || 4);
    const nextSheets = sheets.map((s, idx) =>
      idx === safeSheetIdx ? { ...s, rows: [...s.rows, Array(colCount).fill('')] } : s
    );
    updateSheets(nextSheets);
  };

  const addColumn = () => {
    const nextSheets = sheets.map((s, idx) =>
      idx === safeSheetIdx ? { ...s, rows: s.rows.map((r) => [...r, '']) } : s
    );
    updateSheets(nextSheets);
  };

  const deleteLastRow = () => {
    if (activeSheet.rows.length <= 2) return;
    const nextSheets = sheets.map((s, idx) =>
      idx === safeSheetIdx ? { ...s, rows: s.rows.slice(0, -1) } : s
    );
    updateSheets(nextSheets);
  };

  const addSheet = () => {
    const nextSheets = [
      ...sheets,
      {
        name: `Sheet ${sheets.length + 1}`,
        rows: [
          ['Item', 'Quantity', 'Unit Price', 'Total'],
          ['Line 1', '1', '0', '=B2*C2'],
          ['Total', '', '', '=SUM(D2:D2)'],
        ],
      },
    ];
    updateSheets(nextSheets);
    setActiveSheetIdx(nextSheets.length - 1);
  };

  const handleExportXlsx = async () => {
    if (!file) return;
    await exportWorkbookToXlsx(file.name, sheets);
    setStatusNote('Exported native .xlsx workbook');
    setTimeout(() => setStatusNote(null), 2500);
  };

  const handleExportCsv = () => {
    if (!file) return;
    exportSheetToCsv(file.name, activeSheet);
    setStatusNote('Exported active sheet as .csv');
    setTimeout(() => setStatusNote(null), 2500);
  };

  if (!file) {
    return (
      <div className="h-full flex items-center justify-center bg-[#f7f7f7] dark:bg-[#1e1e1e] p-6">
        <div className="text-center max-w-sm">
          <FileSpreadsheet className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
          <h2 className="mt-3 text-base font-semibold text-neutral-900 dark:text-neutral-100">
            No spreadsheet open
          </h2>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            Create a fresh local Excel workbook or open an existing .xlsx or .csv file.
          </p>
          <button
            type="button"
            onClick={onCreateNewSpreadsheet}
            className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-neutral-900 dark:bg-sky-600 rounded-lg cursor-pointer"
          >
            New Excel Workbook
          </button>
        </div>
      </div>
    );
  }

  const activeRawValue = activeSheet.rows[selectedCell.row]?.[selectedCell.col] ?? '';
  const activeCellRef = `${colIndexToLetter(selectedCell.col)}${selectedCell.row + 1}`;
  const colCount = Math.max(1, ...activeSheet.rows.map((r) => r.length));

  return (
    <div className="h-full flex flex-col bg-white dark:bg-[#1e1e1e]">
      {/* Spreadsheet Extension Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-[#f7f7f7] dark:bg-[#262626]">
        <div className="flex items-center gap-3 min-w-0">
          <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <select
            aria-label="Select spreadsheet file"
            value={file.id}
            onChange={(e) => {
              onSelectFile(e.target.value);
              setActiveSheetIdx(0);
            }}
            className="text-xs font-semibold bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg px-2.5 py-1.5 text-neutral-900 dark:text-neutral-100 max-w-[240px] truncate"
          >
            {allSpreadsheets.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onCreateNewSpreadsheet}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
          <input
            ref={uploadInputRef}
            type="file"
            accept=".xlsx,.csv"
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
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200/70 dark:hover:bg-neutral-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import .xlsx / .csv</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {statusNote && (
            <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              {statusNote}
            </span>
          )}
          <button
            type="button"
            onClick={addRow}
            className="px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            + Row
          </button>
          <button
            type="button"
            onClick={addColumn}
            className="px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            + Column
          </button>
          <button
            type="button"
            onClick={deleteLastRow}
            title="Remove bottom row"
            className="p-1.5 text-neutral-500 hover:text-red-600 dark:hover:text-red-400 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 rounded-lg transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportXlsx}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .xlsx</span>
          </button>
        </div>
      </div>

      {/* Formula Bar */}
      <div className="flex items-center gap-3 px-4 py-2 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1e1e1e]">
        <span className="w-12 text-center text-xs font-mono font-semibold text-neutral-700 dark:text-neutral-200 bg-neutral-100 dark:bg-[#262626] border border-neutral-200 dark:border-neutral-800 rounded py-1 tabular-nums">
          {activeCellRef}
        </span>
        <span className="text-xs font-mono italic text-neutral-400">fx</span>
        <input
          type="text"
          value={activeRawValue}
          onChange={(e) => updateCell(selectedCell.row, selectedCell.col, e.target.value)}
          placeholder="Type a value or formula like =SUM(C2:C6), =AVERAGE(C2:C6), =C2-D2"
          aria-label="Formula input"
          className="flex-1 text-xs font-mono bg-transparent text-neutral-900 dark:text-neutral-100 focus:outline-none"
        />
        <span className="hidden md:inline text-[11px] text-neutral-400">
          Formulas: SUM · AVERAGE · MIN · MAX · COUNT · + - * /
        </span>
      </div>

      {/* High-Density Spreadsheet Grid */}
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-neutral-100 dark:bg-[#262626]">
            <tr>
              <th className="w-10 border-b border-r border-neutral-200 dark:border-neutral-800 py-1.5 text-center font-mono text-[11px] text-neutral-500">
                #
              </th>
              {Array.from({ length: colCount }).map((_, cIdx) => (
                <th
                  key={cIdx}
                  className="min-w-[140px] border-b border-r border-neutral-200 dark:border-neutral-800 py-1.5 px-2 text-left font-mono text-[11px] font-semibold text-neutral-600 dark:text-neutral-400"
                >
                  {colIndexToLetter(cIdx)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {activeSheet.rows.map((row, rIdx) => (
              <tr
                key={rIdx}
                className={
                  rIdx === 0
                    ? 'bg-[#f7f7f7]/90 dark:bg-[#262626]/60 font-semibold'
                    : 'hover:bg-[#f7f7f7]/60 dark:hover:bg-neutral-900/30'
                }
              >
                <td className="border-b border-r border-neutral-200 dark:border-neutral-800 py-1.5 text-center font-mono text-[11px] text-neutral-400 tabular-nums select-none">
                  {rIdx + 1}
                </td>
                {Array.from({ length: colCount }).map((_, cIdx) => {
                  const raw = row[cIdx] ?? '';
                  const isSelected = selectedCell.row === rIdx && selectedCell.col === cIdx;
                  const display = isSelected ? raw : evaluateSpreadsheetCell(activeSheet.rows, raw);
                  const isNumeric = display !== '' && /^-?\d+(\.\d+)?$/.test(display.trim());
                  return (
                    <td
                      key={cIdx}
                      onClick={() => setSelectedCell({ row: rIdx, col: cIdx })}
                      className={`border-b border-r border-neutral-200 dark:border-neutral-800 p-0 ${
                        isSelected ? 'ring-2 ring-inset ring-sky-600 dark:ring-sky-400 bg-sky-50/40 dark:bg-sky-950/30' : ''
                      }`}
                    >
                      <input
                        type="text"
                        value={display}
                        onFocus={() => setSelectedCell({ row: rIdx, col: cIdx })}
                        onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                        className={`w-full h-9 px-2.5 bg-transparent focus:outline-none text-neutral-900 dark:text-neutral-100 ${
                          isNumeric ? 'text-right font-mono tabular-nums' : 'text-left'
                        } ${raw.startsWith('=') && !isSelected ? 'text-emerald-700 dark:text-emerald-400 font-medium' : ''}`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Sheet Switcher Bar */}
      <div className="flex items-center gap-1 px-4 py-2 border-t border-neutral-200 dark:border-neutral-800 bg-[#f7f7f7] dark:bg-[#262626] overflow-x-auto">
        {sheets.map((s, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => setActiveSheetIdx(idx)}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              idx === safeSheetIdx
                ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700 shadow-xs'
                : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
            }`}
          >
            {s.name}
          </button>
        ))}
        <button
          type="button"
          onClick={addSheet}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 rounded-md cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Sheet</span>
        </button>
      </div>
    </div>
  );
}
