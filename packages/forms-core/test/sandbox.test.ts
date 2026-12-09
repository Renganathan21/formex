import { describe, expect, it } from 'vitest';
import { createExpressionEngine } from '../src/index.js';

/**
 * Spec section 17. "sandboxed" is the fast, partial option the spec lists: page globals
 * are shadowed so ordinary schema code cannot reach them. It is NOT a security boundary
 * against a determined author (the constructor escape below still works); untrusted
 * schemas need the QuickJS isolate (open question Q4).
 */
const sandboxed = createExpressionEngine({ evaluator: 'sandboxed', onError: () => undefined });
const trusted = createExpressionEngine({ evaluator: 'trusted', onError: () => undefined });
const run = (engine: typeof sandboxed, code: string) => engine.compile(code, 'value').run({ data: {} });

describe('sandboxed evaluator', () => {
  for (const name of ['window', 'document', 'globalThis', 'fetch', 'localStorage', 'XMLHttpRequest', 'eval', 'Function']) {
    it(`cannot see ${name}`, () => {
      expect(run(sandboxed, `value = typeof ${name};`)).toBe('undefined');
    });
  }

  it('trusted mode keeps Form.io behaviour (globals visible)', () => {
    expect(run(trusted, 'value = typeof globalThis;')).toBe('object');
  });

  it('still runs ordinary expressions with the full context', () => {
    const c = sandboxed.compile('value = data.lines.reduce((s, l) => s + l.a, 0) + fn.round(1.26, 1);', 'value');
    expect(c.run({ data: { lines: [{ a: 1 }, { a: 2 }] }, fn: { round: (x: number, n: number) => Math.round(x * 10 ** n) / 10 ** n } })).toBe(4.3);
  });

  it.todo('blocks the constructor escape (() => {}).constructor("return this")() — needs the QuickJS isolate (Q4)');
});
