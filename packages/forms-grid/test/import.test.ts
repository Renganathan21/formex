import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { columnsOf, formatValue, parseText, type SheetColumn } from '@formx/forms-core/grid';
import { cellMatches, cellValue, parseDelimited, planImport, readTable, readXlsx, type ImportTarget } from '../src/import.js';
import { crc32, toXlsx } from '../src/xlsx.js';

const enc = new TextEncoder();

/** A zip with deflated entries, as Excel writes it (the export writes stored entries). */
function zipDeflated(files: Record<string, string>): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [n, text] of Object.entries(files)) {
    const name = enc.encode(n);
    const raw = enc.encode(text);
    const data = new Uint8Array(deflateRawSync(raw));
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(8, 8, true);
    local.setUint32(14, crc32(raw), true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, raw.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 4, true); // an extra field, which readers must skip
    parts.push(new Uint8Array(local.buffer), name, new Uint8Array(4), data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(10, 8, true);
    cd.setUint32(16, crc32(raw), true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, raw.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + 4 + data.length;
  }
  const size = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Object.keys(files).length, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let at = 0;
  for (const c of all) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

describe('reading files', () => {
  it('CSV with quotes, embedded separators and newlines, CRLF and a byte order mark', () => {
    const text = String.fromCharCode(0xfeff) + 'Name,Note\r\n"Smith, J","said ""hi""\nthen left"\r\nLee,\r\n';
    expect(parseDelimited(text)).toEqual([['Name', 'Note'], ['Smith, J', 'said "hi"\nthen left'], ['Lee', '']]);
  });

  it('detects semicolons (European Excel) and tabs', () => {
    expect(parseDelimited('a;b\n1,5;2')).toEqual([['a', 'b'], ['1,5', '2']]);
    expect(parseDelimited('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('reads back the .xlsx the export writes: numbers, booleans, text', async () => {
    const bytes = toXlsx(['Item', 'Qty', 'Paid'], [['A & B', 3, true], ['<C>', 1.5, false]]);
    expect(await readXlsx(bytes)).toEqual([['Item', 'Qty', 'Paid'], ['A & B', 3, true], ['<C>', 1.5, false]]);
    expect(await readTable('x.xlsx', bytes)).toEqual(await readXlsx(bytes));
  });

  it('reads an Excel-style workbook: deflated, shared strings with rich runs, sheet found through the workbook', async () => {
    const bytes = zipDeflated({
      'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="Data" sheetId="1" r:id="rId7"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId7" Type="ws" Target="worksheets/data.xml"/></Relationships>',
      'xl/sharedStrings.xml': '<sst><si><t>Item</t></si><si><r><t>Fan</t></r><r><t xml:space="preserve">cy &amp; co</t></r><rPh><t>x</t></rPh></si><si><t>Qty</t></si></sst>',
      'xl/worksheets/data.xml':
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>2</v></c></row><row r="3"><c r="A3" t="s"><v>1</v></c><c r="C3"><v>12.5</v></c><c r="D3" t="b"><v>1</v></c><c r="E3" t="str"><f>A1</f><v>Item</v></c><c r="F3" t="e"><v>#N/A</v></c></row></sheetData></worksheet>',
    });
    expect(await readTable('book.xlsx', bytes)).toEqual([['Item', null, 'Qty'], [], ['Fancy & co', null, 12.5, true, 'Item', null]]);
  });

  it('refuses the old binary .xls with a clear message', async () => {
    await expect(readTable('old.xls', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]))).rejects.toThrow(/\.xlsx or \.csv/);
  });

  it('reads ANSI (Windows-1252) CSV', async () => {
    expect(await readTable('a.csv', new Uint8Array([0x43, 0x61, 0x66, 0xe9]))).toEqual([['Café']]);
  });
});

const schema = [
  { type: 'textfield', key: 'item', label: 'Item', input: true },
  { type: 'number', key: 'price', label: 'Price', input: true, decimalLimit: 2, delimiter: true },
  { type: 'checkbox', key: 'paid', label: 'Paid', input: true },
  { type: 'select', key: 'status', label: 'Status', input: true, data: { values: [{ label: 'Open', value: 'o' }, { label: 'Closed', value: 'c' }] } },
  { type: 'datetime', key: 'due', label: 'Due', input: true, format: 'dd-MM-yyyy', enableTime: false },
  { type: 'number', key: 'amount', label: 'Amount', input: true, disabled: true },
];
const cols: SheetColumn[] = columnsOf(schema as never);
const text = { format: formatValue, parse: parseText };

function target(rows: Array<Record<string, unknown>>, more: Partial<ImportTarget> = {}): ImportTarget {
  return {
    columns: cols,
    headers: cols.map((c) => c.label),
    rows,
    rowHeader: 'Row #',
    editable: (_d, ci) => !cols[ci]!.schema.disabled,
    editableNew: (ci) => !cols[ci]!.schema.disabled,
    maxAdd: 10,
    ...text,
    ...more,
  };
}

describe('planning an import', () => {
  const rows = [
    { item: 'Pen', price: 1234.5, paid: true, status: 'o', due: '2026-03-01T00:00:00', amount: 5 },
    { item: 'Ink', price: null, paid: false, status: 'c', due: '', amount: 6 },
  ];

  it('the exported text of every value matches it (so a re-import changes nothing)', () => {
    const shown = ['Pen', '1,234.5', 'Yes', 'Open', '01-03-2026', '5'];
    cols.forEach((c, i) => expect(cellMatches(shown[i]!, rows[0]![c.key as keyof (typeof rows)[0]], c, text)).toBe(true));
    expect(cellMatches('', null, cols[1]!, text)).toBe(true);
    expect(cellMatches('No', false, cols[2]!, text)).toBe(true);
    expect(cellMatches(1234.5, 1234.5, cols[1]!, text)).toBe(true);
    expect(cellMatches(true, true, cols[2]!, text)).toBe(true);
  });

  it('values: labels to option values, Excel date serials, decimal limits; objects are refused', () => {
    expect(cellValue('Closed', cols[3]!, text)).toEqual({ ok: true, value: 'c' });
    expect(cellValue(46082, cols[4]!, text)).toEqual({ ok: true, value: '2026-03-01T00:00:00' });
    expect(cellValue(1.239, cols[1]!, text)).toEqual({ ok: true, value: 1.24 });
    expect(cellValue('Maybe', cols[3]!, text).ok).toBe(false);
  });

  it('matches by Row #: changes, a new row, locked cells and bad values are listed; rows not in the file are reported', () => {
    const table = [
      ['Row #', 'Item', 'Price', 'Status', 'Amount', 'Colour'],
      [2, 'Ink', '9.99', 'Closed', 6, 'red'],
      [1, 'Pen', '1,234.50', 'Shut', 99, ''],
      [null, 'Pad', 3, 'Open', 1, ''],
    ];
    const plan = planImport(table, target([...rows, { item: 'Gone' }]));
    expect(plan.rowIds).toBe(true);
    expect(plan.unknown).toEqual(['Colour']);
    expect(plan.changes).toEqual([{ row: 1, col: 1, before: null, value: 9.99, line: 2 }]);
    expect(plan.added).toEqual([{ line: 4, cells: [{ col: 0, value: 'Pad' }, { col: 1, value: 3 }, { col: 3, value: 'o' }] }]);
    expect(plan.unchanged).toBe(1);
    expect(plan.missing).toEqual([2]);
    expect(plan.problems.map((p) => [p.line, p.column])).toEqual([
      [3, 'Status'],
      [3, 'Amount'],
    ]);
  });

  it('without Row #, lines match rows in order; headers match keys too; limits on new rows', () => {
    const plan = planImport([['item', 'paid'], ['Pen', 'no'], ['Ink', 'yes'], ['New', '']], target(rows, { maxAdd: 0 }));
    expect(plan.rowIds).toBe(false);
    expect(plan.changes.map((c) => [c.row, c.value])).toEqual([
      [0, false],
      [1, true],
    ]);
    expect(plan.added).toEqual([]);
    expect(plan.problems[0]!.reason).toMatch(/cannot be added/);
  });

  it('bad and repeated row numbers are skipped', () => {
    const plan = planImport([['Row #', 'Item'], [7, 'x'], [1, 'a'], [1, 'b']], target(rows));
    expect(plan.problems.map((p) => p.reason)).toEqual([expect.stringMatching(/not in the sheet/), expect.stringMatching(/appears twice/)]);
    expect(plan.changes).toEqual([{ row: 0, col: 0, before: 'Pen', value: 'a', line: 3 }]);
  });

  it('an empty file or one with no known column plans nothing', () => {
    expect(planImport([], target(rows)).matched).toEqual([]);
    const plan = planImport([['Foo'], ['1']], target(rows));
    expect(plan.matched).toEqual([]);
    expect(plan.changes).toEqual([]);
  });
});
