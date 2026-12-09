import { describe, expect, it } from 'vitest';
import { compileTemplate, createFormEngine, formLibs, includesValue, libsNeeded, setInPlace } from '../src/index.js';

describe('on-demand lodash / moment', () => {
  it('detects which libraries schema code uses', () => {
    expect(libsNeeded({ components: [{ key: 'a', calculateValue: "value = _.sumBy(data.rows, 'x')" }] })).toEqual({ lodash: true, moment: false });
    expect(libsNeeded({ components: [{ key: 'a', customConditional: "show = moment(data.d).isAfter('2020-01-01')" }] })).toEqual({ lodash: false, moment: true });
    expect(libsNeeded({ components: [{ key: 'a', calculateValue: { _sum: [{ var: 'data.x' }] } }] }).lodash).toBe(true);
    // Keys and words that only look similar do not count.
    expect(libsNeeded({ components: [{ key: 'first_name', label: 'Moments', calculateValue: 'value = data.first_name.trim()' }] })).toEqual({ lodash: false, moment: false });
  });

  it('gives schema code the loaded libraries', () => {
    expect(formLibs()._).toBeTypeOf('function');
    const engine = createFormEngine({ components: [{ type: 'number', key: 'n', input: true, calculateValue: "value = _.sum([1, 2, 3]) + (moment ? 1 : 0)" }] });
    expect(engine.getData().n).toBe(7);
  });
});

describe('templates (lodash _.template compatible)', () => {
  it('prints values, escapes, and runs code', () => {
    const t = compileTemplate("Hi {{ data.name }}! {{{ data.html }}} {% for (const r of data.rows) { %}[{{ r }}]{% } %}{{ data.none }}");
    expect(t({ data: { name: "O'Neil", html: '<b>&</b>', rows: [1, 2] } })).toBe("Hi O'Neil! &lt;b&gt;&amp;&lt;/b&gt; [1][2]");
  });

  it('keeps quotes, backslashes and new lines, and supports print()', () => {
    const t = compileTemplate("a\\b 'q'\nline2 {% print(x, '!') %}");
    expect(t({ x: 5 })).toBe("a\\b 'q'\nline2 5!");
  });
});

describe('helpers', () => {
  it('includesValue matches lodash includes', () => {
    expect(includesValue('hello', 'ell')).toBe(true);
    expect(includesValue([1, NaN], NaN)).toBe(true);
    expect(includesValue({ a: 1 }, 1)).toBe(true);
    expect(includesValue(null, 1)).toBe(false);
  });

  it('setInPlace creates missing levels', () => {
    const o: Record<string, unknown> = {};
    setInPlace(o, 'validate.required', true);
    setInPlace(o, 'list[1].x', 2);
    expect(o).toEqual({ validate: { required: true }, list: [undefined, { x: 2 }] });
  });
});
