import { describe, expect, it } from 'vitest';
import { diffSnapshots, diffValues } from '../src/diff.js';
import { normalizeSnapshot } from '../src/normalize.js';

describe('diffValues', () => {
  it('reports nothing for equal values', () => {
    expect(diffValues({ a: [1, { b: 'x' }] }, { a: [1, { b: 'x' }] }, 'data')).toEqual([]);
  });

  it('reports the deepest differing path with Form.io-style row indexes', () => {
    const d = diffValues({ lines: [{ amt: 6 }, { amt: 8 }] }, { lines: [{ amt: 6 }, { amt: 9 }] }, 'data');
    expect(d).toEqual([{ at: 'data.lines[1].amt', expected: 8, actual: 9 }]);
  });

  it('distinguishes a missing key from an empty value', () => {
    const d = diffValues({ note: '' }, {}, 'data');
    expect(d).toEqual([{ at: 'data.note', expected: '', actual: undefined }]);
  });

  it('quotes keys that are not identifiers', () => {
    const d = diffValues({ 'a-b': 1 }, { 'a-b': 2 }, 'data');
    expect(d[0]?.at).toBe('data["a-b"]');
  });
});

describe('normalizeSnapshot', () => {
  it('sorts keys, errors and visible paths, and drops undefined', () => {
    const s = normalizeSnapshot({
      data: { b: 1, a: { d: undefined, c: 2 } },
      errors: [
        { path: 'z', ruleName: 'required', message: 'Z is required' },
        { path: 'a', ruleName: 'required', message: 'A is required' },
        { path: 'a', ruleName: 'required', message: 'A is required' },
      ],
      visible: ['z', 'a', 'a'],
    });
    expect(JSON.stringify(s.data)).toBe('{"a":{"c":2},"b":1}');
    expect(s.errors.map((e) => e.path)).toEqual(['a', 'z']);
    expect(s.visible).toEqual(['a', 'z']);
  });
});

describe('diffSnapshots', () => {
  it('reports visibility changes in both directions', () => {
    const base = { data: {}, errors: [], visible: ['a', 'b'] };
    const d = diffSnapshots(base, { ...base, visible: ['b', 'c'] });
    expect(d.map((x) => x.at)).toEqual(['visible:a', 'visible:c']);
  });
});
