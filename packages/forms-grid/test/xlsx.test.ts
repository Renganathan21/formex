import { describe, expect, it } from 'vitest';
import { columnName, crc32, toXlsx } from '../src/xlsx.js';

/** Reads a stored (uncompressed) zip: name → text. */
function unzip(bytes: Uint8Array): Record<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Record<string, string> = {};
  const dec = new TextDecoder();
  let p = 0;
  while (view.getUint32(p, true) === 0x04034b50) {
    expect(view.getUint16(p + 8, true)).toBe(0); // stored
    const size = view.getUint32(p + 18, true);
    const nameLen = view.getUint16(p + 26, true);
    const name = dec.decode(bytes.subarray(p + 30, p + 30 + nameLen));
    const data = bytes.subarray(p + 30 + nameLen, p + 30 + nameLen + size);
    expect(view.getUint32(p + 14, true)).toBe(crc32(data));
    out[name] = dec.decode(data);
    p += 30 + nameLen + size;
  }
  expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
  return out;
}

describe('xlsx export', () => {
  it('crc32 and column names', () => {
    expect(crc32(new TextEncoder().encode('The quick brown fox jumps over the lazy dog'))).toBe(0x414fa339);
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });

  it('writes a valid package: header in bold, numbers as numbers, text escaped', () => {
    const files = unzip(toXlsx(['Item', 'Qty', 'Paid'], [['Bolts & <Nuts>', 5, true], ['Gear', 12.5, false], ['', null, null]], 'Lines/2026'));
    expect(Object.keys(files)).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']);
    const sheet = files['xl/worksheets/sheet1.xml']!;
    expect(sheet).toContain('<c r="A1" t="inlineStr" s="1"><is><t xml:space="preserve">Item</t></is></c>');
    expect(sheet).toContain('<c r="B2"><v>5</v></c>');
    expect(sheet).toContain('<c r="C2" t="b"><v>1</v></c>');
    expect(sheet).toContain('Bolts &amp; &lt;Nuts&gt;');
    expect(sheet).toContain('<c r="B3"><v>12.5</v></c>');
    expect(files['xl/workbook.xml']).toContain('name="Lines 2026"');
  });
});
