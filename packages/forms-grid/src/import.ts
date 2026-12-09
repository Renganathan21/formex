/**
 * Grid import: reads a CSV / TSV / .xlsx file into a table of cells and plans what an
 * import would change, so the user reviews it before anything is written. No dependency:
 * .xlsx is a zip of XML, inflated with the platform's DecompressionStream.
 *
 * Rules (they make export → import a no-op):
 * - A cell whose text equals the current value's exported text is unchanged, so lossy
 *   formats (rounded numbers, display dates, labels of objects) never rewrite a value.
 * - Only columns named in the header row take part; hidden or missing columns are untouched.
 * - Rows are matched by the "Row #" column the export adds; without it, by position.
 * - Locked cells (calculated, disabled, read-only by a rule) keep their value and are listed.
 * Loaded on demand: none of this is in the sheet's first download.
 */
// Types only: value imports from the FormX packages would split shared code out of the sheet's
// first download. The sheet hands over formatValue / parseText instead (ImportTarget).
import type { Parsed, SheetColumn } from '@formx/forms-core';

/** The sheet's own text formatting and parsing (formatValue / parseText). */
export interface CellText {
  format(value: unknown, col: SheetColumn): string;
  parse(text: string, col: SheetColumn): Parsed;
}

export type ImportCell = string | number | boolean | null;

// ---------------------------------------------------------------- reading files

/** Reads a file's bytes as a table: .xlsx by its zip signature, anything else as delimited text. */
export async function readTable(name: string, bytes: Uint8Array): Promise<ImportCell[][]> {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return readXlsx(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    throw new Error(`${name} is an old Excel (.xls) file. Save it as .xlsx or .csv and import that.`);
  }
  let text = new TextDecoder('utf-8').decode(bytes);
  // Not UTF-8 (Excel's "CSV" on Windows saves in the ANSI code page).
  if (text.includes(String.fromCharCode(0xfffd))) text = new TextDecoder('windows-1252').decode(bytes);
  return parseDelimited(text);
}

/** CSV, semicolon-separated (European Excel) or tab-separated text; the separator is detected from the first line. */
export function parseDelimited(input: string, sep?: string): string[][] {
  // Excel's UTF-8 CSV starts with a byte order mark.
  const s = (input.charCodeAt(0) === 0xfeff ? input.slice(1) : input).replace(/\r\n?/g, '\n');
  const d = sep ?? detectSeparator(s);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === d) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function detectSeparator(s: string): string {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (const ch of s) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === '\n') break;
    else if (!quoted && ch in counts) counts[ch]!++;
  }
  const [best, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]!;
  return n > 0 ? best : ',';
}

/** Files in a zip archive (stored or deflated), by name. */
export async function unzip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('The file is not a valid .xlsx (no zip directory).');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const dec = new TextDecoder();
  const out = new Map<string, Uint8Array>();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('The file is not a valid .xlsx (broken zip directory).');
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true);
    const extraLen = view.getUint16(at + 30, true);
    const commentLen = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = dec.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    at += 46 + nameLen + extraLen + commentLen;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    if (method === 0) out.set(name, data);
    else if (method === 8) out.set(name, await inflateRaw(data));
    // Other methods are not used by spreadsheet apps; such entries are skipped.
  }
  return out;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot read compressed .xlsx files. Import a .csv instead.');
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  void writer.write(data as Uint8Array<ArrayBuffer>).catch(() => undefined);
  void writer.close().catch(() => undefined);
  // Read the output by hand: Response / Blob streams are missing in some environments.
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value as Uint8Array);
  }
  const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

const XML_ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const unxml = (s: string) =>
  s
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
      e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (XML_ENTITIES[e] ?? m),
    )
    .replace(/_x([0-9a-f]{4})_/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));

/** The text of an <si> / <is> element: its <t> runs, without phonetic guides. */
const runs = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1]!)).join('');

const columnIndex = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

/** The first worksheet of an .xlsx workbook as a table of cells (text, numbers, booleans). */
export async function readXlsx(bytes: Uint8Array): Promise<ImportCell[][]> {
  const files = await unzip(bytes);
  const dec = new TextDecoder();
  const text = (name: string) => {
    const f = files.get(name);
    return f ? dec.decode(f) : undefined;
  };
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(text('xl/workbook.xml') ?? '')?.[1];
  const target = rid ? new RegExp(`<Relationship\\b[^>]*\\bId="${rid}"[^>]*\\bTarget="([^"]+)"`).exec(text('xl/_rels/workbook.xml.rels') ?? '')?.[1] ?? new RegExp(`<Relationship\\b[^>]*\\bTarget="([^"]+)"[^>]*\\bId="${rid}"`).exec(text('xl/_rels/workbook.xml.rels') ?? '')?.[1] : undefined;
  if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
  const sheet = text(sheetPath);
  if (sheet === undefined) throw new Error('The .xlsx file has no worksheet.');
  const shared = [...(text('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => runs(m[1]!));
  const table: ImportCell[][] = [];
  let rowNo = -1;
  for (const rm of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = /\br="(\d+)"/.exec(rm[1]!)?.[1];
    rowNo = r ? Number(r) - 1 : rowNo + 1;
    const line: ImportCell[] = [];
    let colNo = -1;
    for (const cm of (rm[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1]!;
      const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
      colNo = ref ? columnIndex(ref) : colNo + 1;
      const type = /\bt="(\w+)"/.exec(attrs)?.[1] ?? 'n';
      const body = cm[2] ?? '';
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let cell: ImportCell = null;
      if (type === 's') cell = v === undefined ? null : (shared[Number(v)] ?? null);
      else if (type === 'inlineStr') cell = runs(body);
      else if (type === 'b') cell = v === '1';
      else if (type === 'str' || type === 'd') cell = v === undefined ? null : unxml(v);
      else if (type === 'e') cell = null;
      else if (v !== undefined && v !== '') cell = Number(v);
      while (line.length < colNo) line.push(null);
      line[colNo] = cell;
    }
    while (table.length < rowNo) table.push([]);
    table[rowNo] = line;
  }
  return table;
}

// ---------------------------------------------------------------- planning an import

export interface ImportChange {
  /** Data index of the row. */
  row: number;
  /** Index into the sheet's columns. */
  col: number;
  before: unknown;
  value: unknown;
  /** 1-based line in the file. */
  line: number;
}

export interface ImportProblem {
  line: number;
  column: string;
  text: string;
  reason: string;
}

export interface ImportPlan {
  /** Header cells that matched no column (ignored). */
  unknown: string[];
  /** Columns that take part, by index into the sheet's columns. */
  matched: number[];
  rowIds: boolean;
  changes: ImportChange[];
  added: Array<{ line: number; cells: Array<{ col: number; value: unknown }> }>;
  /** Rows not in the file (only known when the file has row numbers). */
  missing: number[];
  /** Matched rows with nothing to change. */
  unchanged: number;
  problems: ImportProblem[];
}

export interface ImportTarget extends CellText {
  columns: SheetColumn[];
  /** Header text per column, as the export writes it (translated labels). */
  headers: string[];
  rows: Array<Record<string, unknown> | undefined>;
  /** The header of the row number column the export adds. */
  rowHeader: string;
  /** Whether this cell may be written (false: calculated, disabled, locked by a rule). */
  editable(row: number, col: number): boolean;
  /** Whether a column may be filled in a new row. */
  editableNew(col: number): boolean;
  /** How many rows may be added (0: adding is off). */
  maxAdd: number;
}

const norm = (s: unknown) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
const getIn = (o: Record<string, unknown> | undefined, path: string): unknown => path.split('.').reduce<unknown>((a, k) => (a && typeof a === 'object' ? (a as Record<string, unknown>)[k] : undefined), o);
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Excel's date serial (days since 1899-12-30) as yyyy-MM-dd. */
function serialDate(n: number): string {
  const d = new Date(Math.round((n - 25569) * 86400000));
  return d.toISOString().slice(0, 10);
}

/** True when the file cell shows the value the sheet holds (so nothing changes). */
export function cellMatches(raw: ImportCell, current: unknown, col: SheetColumn, { format: formatValue }: CellText): boolean {
  if (raw === null || raw === '') return isEmpty(current) || (col.editor === 'checkbox' && current === false) || formatValue(current, col) === '';
  if (typeof raw === 'boolean') return col.editor === 'checkbox' ? raw === !!current : formatValue(current, col) === (raw ? 'Yes' : 'No');
  if (typeof raw === 'number') {
    if (col.editor === 'number' && current !== null && current !== '' && Number(current) === raw) return true;
    if (col.editor === 'checkbox') return (raw !== 0) === !!current;
    return formatValue(current, col).trim() === String(raw);
  }
  return raw.trim() === formatValue(current, col).trim();
}

/** The value to store for a file cell, or why it can't be stored. */
export function cellValue(raw: ImportCell, col: SheetColumn, { parse: parseText }: CellText): { ok: true; value: unknown } | { ok: false; reason: string } {
  if (col.editor === 'popover') return { ok: false, reason: `${col.label} can't be imported; edit it in the sheet` };
  if (typeof raw === 'number') {
    if (col.editor === 'number') {
      const d = col.schema.decimalLimit;
      return { ok: true, value: typeof d === 'number' ? Number(raw.toFixed(d)) : raw };
    }
    if (col.editor === 'date' || col.editor === 'datetime') return { ok: true, value: `${serialDate(raw)}T00:00:00` };
  }
  if (typeof raw === 'boolean' && col.editor === 'checkbox') return { ok: true, value: raw };
  const parsed = parseText(raw === null ? '' : typeof raw === 'boolean' ? (raw ? 'Yes' : 'No') : String(raw), col);
  return parsed.ok ? parsed : { ok: false, reason: parsed.reason };
}

/** What importing `table` (header row first) into the sheet would do. Pure: nothing is written. */
export function planImport(table: ImportCell[][], t: ImportTarget): ImportPlan {
  const plan: ImportPlan = { unknown: [], matched: [], rowIds: false, changes: [], added: [], missing: [], unchanged: 0, problems: [] };
  const first = table.findIndex((r) => r && r.some((c) => !isEmpty(c)));
  if (first < 0) return plan;
  const header = table[first]!;
  // File column → sheet column (labels first, then keys; each sheet column once).
  const byFile: Array<number | null> = [];
  let idCol = -1;
  const taken = new Set<number>();
  header.forEach((h, fi) => {
    const n = norm(h);
    if (!n) return void (byFile[fi] = null);
    if (idCol < 0 && n === norm(t.rowHeader)) {
      idCol = fi;
      return void (byFile[fi] = null);
    }
    let ci = t.headers.findIndex((label, i) => !taken.has(i) && norm(label) === n);
    if (ci < 0) ci = t.columns.findIndex((c, i) => !taken.has(i) && norm(c.key) === n);
    if (ci < 0) {
      plan.unknown.push(String(h));
      byFile[fi] = null;
    } else {
      taken.add(ci);
      byFile[fi] = ci;
    }
  });
  plan.matched = [...taken].sort((a, b) => a - b);
  plan.rowIds = idCol >= 0;
  const seen = new Set<number>();
  let position = 0;
  for (let li = first + 1; li < table.length; li++) {
    const cells = table[li] ?? [];
    if (!cells.some((c) => !isEmpty(c))) continue;
    const line = li + 1;
    let target: number | null;
    if (plan.rowIds) {
      const id = cells[idCol];
      if (isEmpty(id)) target = null;
      else {
        const n = typeof id === 'number' ? id : Number(String(id).trim());
        if (!Number.isInteger(n) || n < 1 || n > t.rows.length) {
          plan.problems.push({ line, column: t.rowHeader, text: String(id), reason: `row ${String(id)} is not in the sheet; the line was skipped` });
          continue;
        }
        if (seen.has(n - 1)) {
          plan.problems.push({ line, column: t.rowHeader, text: String(id), reason: `row ${n} appears twice in the file; the later line was skipped` });
          continue;
        }
        target = n - 1;
      }
    } else target = position < t.rows.length ? position : null;
    position++;
    if (target === null) {
      if (plan.added.length >= t.maxAdd) {
        plan.problems.push({ line, column: '', text: '', reason: t.maxAdd === 0 && !plan.added.length ? 'new rows cannot be added to this sheet; the line was skipped' : 'the sheet is at its row limit; the line was skipped' });
        continue;
      }
      const out: Array<{ col: number; value: unknown }> = [];
      byFile.forEach((ci, fi) => {
        if (ci === null || ci === undefined) return;
        const raw = cells[fi] ?? null;
        if (raw === null || raw === '') return;
        const col = t.columns[ci]!;
        if (!t.editableNew(ci)) return;
        const v = cellValue(raw, col, t);
        if (v.ok) out.push({ col: ci, value: v.value });
        else plan.problems.push({ line, column: t.headers[ci]!, text: String(raw), reason: v.reason });
      });
      plan.added.push({ line, cells: out });
      continue;
    }
    seen.add(target);
    const row = t.rows[target];
    let changed = false;
    byFile.forEach((ci, fi) => {
      if (ci === null || ci === undefined) return;
      const col = t.columns[ci]!;
      const raw = cells[fi] ?? null;
      const before = getIn(row, col.key);
      if (cellMatches(raw, before, col, t)) return;
      if (!t.editable(target, ci)) {
        plan.problems.push({ line, column: t.headers[ci]!, text: String(raw ?? ''), reason: `locked in row ${target + 1} (calculated or read-only); kept the current value` });
        return;
      }
      const v = cellValue(raw, col, t);
      if (!v.ok) {
        plan.problems.push({ line, column: t.headers[ci]!, text: String(raw ?? ''), reason: v.reason });
        return;
      }
      if (same(v.value, before)) return;
      plan.changes.push({ row: target, col: ci, before, value: v.value, line });
      changed = true;
    });
    if (!changed) plan.unchanged++;
  }
  if (plan.rowIds) for (let d = 0; d < t.rows.length; d++) if (!seen.has(d)) plan.missing.push(d);
  return plan;
}
