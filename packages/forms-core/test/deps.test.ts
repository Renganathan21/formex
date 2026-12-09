import { describe, expect, it } from 'vitest';
import { inferJsDeps, normalizeLogicDeps } from '../src/index.js';

const show = (code: string) => inferJsDeps(code).map((d) => (d === '*' ? '*' : `${d.scope}:${d.path.join('.')}`));

describe('JS dependency inference (spec 8.4 rule 4)', () => {
  it('finds data and row reads', () => {
    expect(show('value = data.a + row.b;')).toEqual(['data:a', 'row:b']);
  });

  it('reads bracket keys and array indexes', () => {
    expect(show("value = data['first name'] + data.lines[0].qty;")).toEqual(['data:first name', 'data:lines.0.qty']);
  });

  it('stops at method calls on a value', () => {
    expect(show('value = data.name.trim().length;')).toEqual(['data:name']);
  });

  it('treats lodash over a data path as a dependency on that path', () => {
    expect(show("value = _.sumBy(data.lines, 'amount');")).toEqual(['data:lines']);
  });

  it('falls back to "*" for dynamic keys and instance access', () => {
    expect(show('value = data[key];')).toEqual(['*']);
    expect(show("value = instance.root.getComponent('x').getValue();")).toEqual(['*']);
    expect(show('value = form.components.length;')).toEqual(['*']);
  });

  it('does not treat property names as dynamic references', () => {
    expect(show('value = data.form + row.rows;')).toEqual(['data:form', 'row:rows']);
  });

  it('ignores data mentioned inside strings and comments', () => {
    expect(show("value = 'data.secret'; // row.other\nvalue += data.real;")).toEqual(['data:real']);
  });

  it('a bare data reference depends on all data', () => {
    expect(show('value = Object.keys(data).length;')).toEqual(['data:']);
  });
});

describe('declared / JSON Logic deps', () => {
  it('normalises var paths and declared deps', () => {
    expect(normalizeLogicDeps(['data.qty', 'row.price', 'value'])).toEqual([
      { scope: 'data', path: ['qty'] },
      { scope: 'row', path: ['price'] },
    ]);
    expect(normalizeLogicDeps(['data.lines.0.qty'])).toEqual([{ scope: 'data', path: ['lines', 0, 'qty'] }]);
    expect(normalizeLogicDeps(['lines[*].amount'])).toEqual([{ scope: 'data', path: ['lines', 'amount'] }]);
    expect(normalizeLogicDeps([''])).toEqual(['*']);
  });
});
