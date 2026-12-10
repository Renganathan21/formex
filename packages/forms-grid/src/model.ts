/**
 * Framework-free model of the data sheet: columns, selection, keyboard movement,
 * clipboard (TSV), virtual window, value formatting / parsing and the sort / filter view.
 * Everything here is pure so it is tested without a DOM and reused by any form view.
 */

// Columns, formatting / parsing, the view (sort, search, filters) live in @formx/forms-core,
// shared with the classic grids; re-exported here so this package's API is unchanged.
export {
  activeConditions, columnKind, columnsOf, describeCondition, editText, EMPTY_FILTER, formatDate, formatValue, isComplete, matches, newCondition,
  OPERATORS, operatorInfo, optionsFromItems, parseText, pinnedOffsets, rowPasses, viewOrder, warmSearchText,
} from '@formx/forms-core/grid';
export type { Arity, ColumnEditor, ColumnKind, FilterItem, FilterModel, FilterOp, OperatorInfo, Parsed, SheetColumn, SortSpec } from '@formx/forms-core';

// ---------------------------------------------------------------- selection

export interface CellPos {
  /** Row in the current view (after sort and filter). */
  row: number;
  col: number;
}

export interface Selection {
  anchor: CellPos;
  focus: CellPos;
}

export interface Range {
  r0: number;
  r1: number;
  c0: number;
  c1: number;
}

export const rangeOf = (s: Selection): Range => ({
  r0: Math.min(s.anchor.row, s.focus.row),
  r1: Math.max(s.anchor.row, s.focus.row),
  c0: Math.min(s.anchor.col, s.focus.col),
  c1: Math.max(s.anchor.col, s.focus.col),
});

export const inRange = (r: Range, row: number, col: number) => row >= r.r0 && row <= r.r1 && col >= r.c0 && col <= r.c1;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export type Move = 'up' | 'down' | 'left' | 'right' | 'home' | 'end' | 'top' | 'bottom' | 'pageUp' | 'pageDown' | 'next' | 'prev';

/**
 * Moves the focus cell (Excel semantics). `extend` keeps the anchor (Shift);
 * `next` / `prev` wrap to the following / previous row (Tab / Shift+Tab).
 */
export function move(sel: Selection, m: Move, rows: number, cols: number, extend = false, page = 10): Selection {
  if (rows === 0 || cols === 0) return sel;
  let { row, col } = sel.focus;
  switch (m) {
    case 'up':
      row--;
      break;
    case 'down':
      row++;
      break;
    case 'left':
      col--;
      break;
    case 'right':
      col++;
      break;
    case 'home':
      col = 0;
      break;
    case 'end':
      col = cols - 1;
      break;
    case 'top':
      row = 0;
      break;
    case 'bottom':
      row = rows - 1;
      break;
    case 'pageUp':
      row -= page;
      break;
    case 'pageDown':
      row += page;
      break;
    case 'next':
      if (col < cols - 1) col++;
      else if (row < rows - 1) {
        col = 0;
        row++;
      }
      break;
    case 'prev':
      if (col > 0) col--;
      else if (row > 0) {
        col = cols - 1;
        row--;
      }
      break;
  }
  const focus = { row: clamp(row, 0, rows - 1), col: clamp(col, 0, cols - 1) };
  return { anchor: extend ? sel.anchor : focus, focus };
}

export const single = (row: number, col: number): Selection => ({ anchor: { row, col }, focus: { row, col } });

// ---------------------------------------------------------------- clipboard (TSV, Excel / Sheets compatible)

/** Parses tab-separated text as Excel and Google Sheets put it on the clipboard (quoted cells, CRLF). */
export function parseTSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let i = 0;
  const s = text.replace(/\r\n?/g, '\n');
  while (i < s.length) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i += 2;
        continue;
      }
      if (ch === '"') {
        quoted = false;
        i++;
        continue;
      }
      cell += ch;
      i++;
      continue;
    }
    if (ch === '"' && cell === '') {
      quoted = true;
      i++;
      continue;
    }
    if (ch === '\t') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
    i++;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function toTSV(matrix: string[][]): string {
  const q = (v: string) => (/[\t\n"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return matrix.map((r) => r.map(q).join('\t')).join('\n');
}

export function toCSV(matrix: string[][]): string {
  const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return matrix.map((r) => r.map(q).join(',')).join('\r\n');
}

/**
 * Where a paste lands. A single copied value fills the whole selection (Excel); a block
 * pastes from the selection's top-left cell and may run past the last row (`rowsNeeded`).
 */
export function planPaste(matrix: string[][], sel: Range, cols: number): { cells: Array<{ row: number; col: number; text: string }>; rowsNeeded: number } {
  const cells: Array<{ row: number; col: number; text: string }> = [];
  if (!matrix.length) return { cells, rowsNeeded: 0 };
  if (matrix.length === 1 && matrix[0]!.length === 1) {
    for (let r = sel.r0; r <= sel.r1; r++) for (let c = sel.c0; c <= sel.c1; c++) cells.push({ row: r, col: c, text: matrix[0]![0]! });
    return { cells, rowsNeeded: sel.r1 + 1 };
  }
  matrix.forEach((line, dr) =>
    line.forEach((text, dc) => {
      const col = sel.c0 + dc;
      if (col < cols) cells.push({ row: sel.r0 + dr, col, text });
    }),
  );
  return { cells, rowsNeeded: sel.r0 + matrix.length };
}

// ---------------------------------------------------------------- virtual window

export interface Window {
  start: number;
  end: number;
}

/** Rows to render for a scroll position: the visible ones plus `overscan` on each side. */
export function virtualWindow(scrollTop: number, viewport: number, rowHeight: number, count: number, overscan = 8): Window {
  if (count === 0) return { start: 0, end: 0 };
  const first = Math.floor(Math.max(0, scrollTop) / rowHeight);
  const visible = Math.ceil(viewport / rowHeight) + 1;
  return { start: Math.max(0, first - overscan), end: Math.min(count, first + visible + overscan) };
}

