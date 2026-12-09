import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './page.js';

/**
 * Phase 3 gate: "export round-trips through import with no diff", in a real browser
 * (real downloads, File.arrayBuffer and DecompressionStream for Excel's deflated files).
 */
const schema = {
  components: [
    {
      type: 'formxDataSheet', key: 'lines', label: 'Lines', input: true,
      formx: { features: { import: true } },
      components: [
        { type: 'textfield', key: 'item', label: 'Item', input: true },
        { type: 'number', key: 'qty', label: 'Qty', input: true },
        { type: 'number', key: 'price', label: 'Price', input: true, decimalLimit: 2, delimiter: true, requireDecimal: true },
        { type: 'checkbox', key: 'paid', label: 'Paid', input: true },
        { type: 'select', key: 'status', label: 'Status', input: true, data: { values: [{ label: 'Open', value: 'o' }, { label: 'Closed', value: 'c' }] } },
        { type: 'datetime', key: 'due', label: 'Due', input: true, format: 'dd-MM-yyyy', enableTime: false },
      ],
    },
  ],
};
const data = {
  lines: [
    { item: 'Café crème, "large"', qty: 2, price: 1234.5, paid: true, status: 'o', due: '2026-03-01T00:00:00' },
    { item: 'Line\nbreak', qty: 1, price: 0.1, paid: false, status: 'c', due: '' },
    { item: 'Ünïcödé', qty: null, price: null, paid: false, status: '', due: '2026-12-31T00:00:00' },
  ],
};

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

for (const kind of ['CSV', 'Excel'] as const) {
  test(`Data Sheet: ${kind} export → import changes nothing (sorted view)`, async ({ formx }) => {
    await formx.evaluate(([s, d]) => window.formx.render(s, d), [schema, data] as const);
    const before = await formx.evaluate(() => window.formx.data());
    await formx.getByRole('button', { name: 'Qty', exact: true }).click();
    const [download] = await Promise.all([formx.waitForEvent('download'), formx.getByRole('button', { name: `Export ${kind}` }).click()]);
    const file = readFileSync((await download.path())!);
    await formx.getByLabel('Import file').setInputFiles({ name: download.suggestedFilename(), mimeType: 'application/octet-stream', buffer: file });
    const dialog = formx.getByRole('dialog', { name: /Import lines/ });
    await expect(dialog.getByText('3 rows unchanged')).toBeVisible();
    await expect(dialog.getByText('0 cells change in 0 rows')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Apply' })).toBeDisabled();
    const axe = await new AxeBuilder({ page: formx }).include('.vf-sheet-import').withTags(WCAG).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    expect(await formx.evaluate(() => window.formx.data())).toEqual(before);
  });
}

/** An .xlsx as Excel saves it: deflated parts and shared strings. */
function excelFile(rows: Array<Array<string | number>>): Buffer {
  const strings: string[] = [];
  const cell = (v: string | number, ref: string) => (typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="s"><v>${strings.push(v) - 1}</v></c>`);
  const sheet = `<worksheet><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => cell(v, `${String.fromCharCode(65 + j)}${i + 1}`)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const files: Record<string, string> = {
    'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': `<sst>${strings.map((s) => `<si><t>${s}</t></si>`).join('')}</sst>`,
    'xl/worksheets/sheet1.xml': sheet,
  };
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [n, text] of Object.entries(files)) {
    const name = Buffer.from(n);
    const body = deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(Buffer.byteLength(text), 22);
    local.writeUInt16LE(name.length, 26);
    parts.push(local, name, body);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(body.length, 20);
    cd.writeUInt32LE(Buffer.byteLength(text), 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, name);
    offset += 30 + name.length + body.length;
  }
  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(central.length / 2, 8);
  end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cdBuf, end]);
}

test('Data Sheet: an Excel-saved (deflated) workbook imports after review, as one undo step', async ({ formx }) => {
  await formx.evaluate(([s, d]) => window.formx.render(s, d), [schema, data] as const);
  const buffer = excelFile([
    ['Row #', 'Item', 'Qty', 'Status', 'Due'],
    [1, 'Café crème, "large"', 5, 'Closed', 46113],
    ['', 'New line', 3, 'Open', ''],
  ]);
  await formx.getByLabel('Import file').setInputFiles({ name: 'book.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer });
  const dialog = formx.getByRole('dialog', { name: /Import book\.xlsx/ });
  await expect(dialog.getByText('3 cells change in 1 row')).toBeVisible();
  await expect(dialog.getByText('1 new row')).toBeVisible();
  await dialog.getByRole('button', { name: 'Apply' }).click();
  const lines = (await formx.evaluate(() => window.formx.data())).lines as Array<Record<string, unknown>>;
  expect(lines[0]).toMatchObject({ qty: 5, status: 'c', due: '2026-04-01T00:00:00', price: 1234.5 });
  expect(lines[3]).toMatchObject({ item: 'New line', qty: 3, status: 'o' });
  await formx.getByRole('button', { name: 'Undo' }).click();
  expect((await formx.evaluate(() => window.formx.data())).lines).toEqual(data.lines);
});
