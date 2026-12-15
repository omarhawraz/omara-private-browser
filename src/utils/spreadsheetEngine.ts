import readXlsxFile from 'read-excel-file/browser';
import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import { SheetData } from '../types/browser';

export function colIndexToLetter(index: number): string {
  let col = '';
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

function parseCellRef(token: string): { row: number; col: number } | null {
  const match = /^([A-Z]+)(\d+)$/i.exec(token.trim());
  if (!match) return null;
  const colLetters = match[1].toUpperCase();
  const rowNum = parseInt(match[2], 10);
  if (rowNum <= 0) return null;
  let col = 0;
  for (let i = 0; i < colLetters.length; i++) {
    col = col * 26 + (colLetters.charCodeAt(i) - 64);
  }
  return { row: rowNum - 1, col: col - 1 };
}

function formatComputedNumber(num: number): string {
  if (!Number.isFinite(num)) return '#ERR';
  if (Math.abs(num - Math.round(num)) < 1e-6) {
    return String(Math.round(num));
  }
  return num.toFixed(2);
}

function resolveNumericToken(
  rows: string[][],
  token: string,
  visited: Set<string>
): number {
  const clean = token.trim();
  const numeric = Number(clean.replace(/,/g, ''));
  if (clean !== '' && !Number.isNaN(numeric)) {
    return numeric;
  }
  const ref = parseCellRef(clean);
  if (!ref) return 0;
  const key = `${ref.row}:${ref.col}`;
  if (visited.has(key)) return 0;
  const raw = rows[ref.row]?.[ref.col] ?? '';
  const evaluated = evaluateSpreadsheetCell(rows, raw, new Set([...visited, key]));
  const parsed = Number(evaluated.replace(/,/g, ''));
  return Number.isNaN(parsed) ? 0 : parsed;
}

function collectRangeValues(
  rows: string[][],
  rangeSpec: string,
  visited: Set<string>
): number[] {
  const parts = rangeSpec.split(',').map((p) => p.trim()).filter(Boolean);
  const values: number[] = [];

  for (const part of parts) {
    if (part.includes(':')) {
      const [startStr, endStr] = part.split(':');
      const start = parseCellRef(startStr);
      const end = parseCellRef(endStr);
      if (!start || !end) continue;
      const rMin = Math.min(start.row, end.row);
      const rMax = Math.max(start.row, end.row);
      const cMin = Math.min(start.col, end.col);
      const cMax = Math.max(start.col, end.col);
      for (let r = rMin; r <= rMax; r++) {
        for (let c = cMin; c <= cMax; c++) {
          const key = `${r}:${c}`;
          if (visited.has(key)) continue;
          const raw = rows[r]?.[c] ?? '';
          if (raw.trim() === '') continue;
          const evaluated = evaluateSpreadsheetCell(rows, raw, new Set([...visited, key]));
          const num = Number(evaluated.replace(/,/g, ''));
          if (!Number.isNaN(num)) {
            values.push(num);
          }
        }
      }
    } else {
      values.push(resolveNumericToken(rows, part, visited));
    }
  }
  return values;
}

export function evaluateSpreadsheetCell(
  rows: string[][],
  rawValue: string,
  visited: Set<string> = new Set()
): string {
  const trimmed = (rawValue ?? '').trim();
  if (!trimmed.startsWith('=')) return rawValue ?? '';

  const expr = trimmed.slice(1).trim();
  const upper = expr.toUpperCase();

  const fnMatch = /^(SUM|AVERAGE|AVG|MIN|MAX|COUNT)\((.*)\)$/.exec(upper);
  if (fnMatch) {
    const fn = fnMatch[1];
    const nums = collectRangeValues(rows, fnMatch[2], visited);
    if (fn === 'COUNT') return String(nums.length);
    if (nums.length === 0) return '0';
    if (fn === 'SUM') return formatComputedNumber(nums.reduce((a, b) => a + b, 0));
    if (fn === 'AVERAGE' || fn === 'AVG') {
      return formatComputedNumber(nums.reduce((a, b) => a + b, 0) / nums.length);
    }
    if (fn === 'MIN') return formatComputedNumber(Math.min(...nums));
    if (fn === 'MAX') return formatComputedNumber(Math.max(...nums));
  }

  // Binary arithmetic expressions like =C2-D2, =B2*C2, =C2+D2, =C2/D2
  const binaryMatch = /^([A-Z]+\d+|\d+(?:\.\d+)?)\s*([+\-*/])\s*([A-Z]+\d+|\d+(?:\.\d+)?)$/i.exec(expr);
  if (binaryMatch) {
    const a = resolveNumericToken(rows, binaryMatch[1], visited);
    const op = binaryMatch[2];
    const b = resolveNumericToken(rows, binaryMatch[3], visited);
    if (op === '+') return formatComputedNumber(a + b);
    if (op === '-') return formatComputedNumber(a - b);
    if (op === '*') return formatComputedNumber(a * b);
    if (op === '/') return b === 0 ? '#DIV/0!' : formatComputedNumber(a / b);
  }

  return trimmed;
}

export async function parseXlsxFile(file: File): Promise<SheetData[]> {
  const sheets = await readXlsxFile(file);
  if (!sheets.length) {
    return [{ name: 'Sheet 1', rows: [['']] }];
  }
  return sheets.map((s, idx) => {
    const rows = s.data.map((row) =>
      row.map((cell) => {
        if (cell === null || cell === undefined) return '';
        if (cell instanceof Date) return cell.toISOString().slice(0, 10);
        return String(cell);
      })
    );
    const maxCols = Math.max(4, ...rows.map((r) => r.length));
    const normalized = rows.map((r) => {
      const copy = [...r];
      while (copy.length < maxCols) copy.push('');
      return copy;
    });
    return {
      name: s.sheet || `Sheet ${idx + 1}`,
      rows: normalized.length ? normalized : [Array(maxCols).fill('')],
    };
  });
}

export function parseCsvText(csvText: string, sheetName = 'CSV Data'): SheetData {
  const lines = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.length > 0);
  const rows: string[][] = [];

  for (const line of lines) {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current);
    rows.push(cells);
  }

  const maxCols = Math.max(4, ...rows.map((r) => r.length));
  const normalized = rows.map((r) => {
    const copy = [...r];
    while (copy.length < maxCols) copy.push('');
    return copy;
  });

  return {
    name: sheetName,
    rows: normalized.length ? normalized : [Array(maxCols).fill('')],
  };
}

export async function exportWorkbookToXlsx(fileName: string, sheets: SheetData[]): Promise<void> {
  const safeName = fileName.endsWith('.xlsx') ? fileName : `${fileName.replace(/\.[^.]+$/, '')}.xlsx`;
  const payload = sheets.map((sheet) => {
    const data: Row[] = sheet.rows.map((row, rowIndex) =>
      row.map((raw) => {
        const evaluated = evaluateSpreadsheetCell(sheet.rows, raw);
        const isHeader = rowIndex === 0;
        const asNumber = Number(evaluated);
        if (evaluated !== '' && !Number.isNaN(asNumber) && /^-?\d+(\.\d+)?$/.test(evaluated.trim())) {
          return {
            type: Number,
            value: asNumber,
            fontWeight: isHeader ? ('bold' as const) : undefined,
          };
        }
        return {
          type: String,
          value: evaluated,
          fontWeight: isHeader ? ('bold' as const) : undefined,
        };
      })
    );
    return {
      sheet: sheet.name.slice(0, 31) || 'Sheet',
      data,
    };
  });

  await writeXlsxFile(payload).toFile(safeName);
}

export function exportSheetToCsv(fileName: string, sheet: SheetData): void {
  const safeName = fileName.endsWith('.csv') ? fileName : `${fileName.replace(/\.[^.]+$/, '')}.csv`;
  const lines = sheet.rows.map((row) =>
    row
      .map((raw) => {
        const val = evaluateSpreadsheetCell(sheet.rows, raw);
        if (/[",\n]/.test(val)) {
          return `"${val.replace(/"/g, '""')}"`;
        }
        return val;
      })
      .join(',')
  );
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, safeName);
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
