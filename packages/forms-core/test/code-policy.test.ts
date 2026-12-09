import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { codeHash, sha256 } from '../src/code.js';

describe('sha256 (plain code: same hash on http pages, in the builder and on servers)', () => {
  it('matches Node crypto on boundary lengths and unicode', () => {
    const texts = ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(63), 'a'.repeat(64), 'a'.repeat(65), 'x'.repeat(1000), 'Café ₹ 𝄞 code'];
    for (const t of texts) {
      const bytes = new TextEncoder().encode(t);
      expect(Buffer.from(sha256(bytes)).toString('hex'), JSON.stringify(t.slice(0, 10))).toBe(createHash('sha256').update(bytes).digest('hex'));
    }
  });

  it('a block hash is "sha256-" + base64 of its fingerprint digest', () => {
    const h = codeHash({ type: 'formxCode', key: 'c', input: false, html: '<p>x</p>' });
    expect(h).toMatch(/^sha256-[A-Za-z0-9+/]{43}=$/);
  });
});
