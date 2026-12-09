import { describe, expect, it } from 'vitest';
import { createFormEngine, type FormSchema } from '@formx/forms-core';
import { describe as read, formulaToLogic, groupToLogic, logicToFormula, logicToGroup, varsOf, type Formula } from '../src/logic.js';
import { insertAt, moveTo, newComponent, referenceableFields, removeAt, uniqueKey, walk } from '../src/model.js';

describe('visual rules ↔ JSON Logic', () => {
  it('a condition group round-trips and types its literals', () => {
    const g = { join: 'or' as const, rules: [{ field: 'data.status', op: '==' as const, value: 'Debit note sent' }, { field: 'data.amount', op: '>' as const, value: '100' }, { field: 'data.ref', op: 'empty' as const, value: '' }] };
    const l = groupToLogic(g);
    expect(l).toEqual({ or: [{ '==': [{ var: 'data.status' }, 'Debit note sent'] }, { '>': [{ var: 'data.amount' }, 100] }, { '!': [{ var: 'data.ref' }] }] });
    expect(logicToGroup(l)).toEqual(g);
  });

  it('a formula round-trips: USD = round(orig ÷ roe, 2); total = sum of a column', () => {
    const f: Formula = { k: 'round', arg: { k: 'op', op: '/', args: [{ k: 'field', ref: 'row.orig' }, { k: 'field', ref: 'row.roe' }] }, places: 2 };
    expect(formulaToLogic(f)).toEqual({ round: [{ '/': [{ var: 'row.orig' }, { var: 'row.roe' }] }, 2] });
    expect(logicToFormula(formulaToLogic(f))).toEqual(f);
    const s: Formula = { k: 'sum', grid: 'data.lines', col: 'usd' };
    expect(logicToFormula(formulaToLogic(s))).toEqual(s);
    expect(read(formulaToLogic(s))).toBe('sum of data.lines → usd');
  });

  it('logic the editor cannot show stays raw (null), and vars are listed', () => {
    expect(logicToFormula({ map: [{ var: 'x' }, 1] })).toBeNull();
    expect([...varsOf({ reduce: [{ var: 'data.lines' }, { '+': [{ var: 'accumulator' }, { var: 'current.a' }] }, 0] })]).toEqual(['data.lines']);
  });

  it('built rules run in the engine exactly as configured', () => {
    const usd = formulaToLogic({ k: 'round', arg: { k: 'op', op: '/', args: [{ k: 'field', ref: 'row.orig' }, { k: 'field', ref: 'row.roe' }] }, places: 2 });
    const total = formulaToLogic({ k: 'sum', grid: 'data.lines', col: 'usd' });
    const show = groupToLogic({ join: 'and', rules: [{ field: 'data.total', op: '>', value: '100' }] });
    const form: FormSchema = { components: [
      { type: 'datagrid', key: 'lines', input: true, components: [
        { type: 'number', key: 'orig', input: true }, { type: 'number', key: 'roe', input: true },
        { type: 'number', key: 'usd', input: true, calculateValue: usd as never },
      ] },
      { type: 'number', key: 'total', input: true, calculateValue: total as never },
      { type: 'textfield', key: 'warn', input: true, conditional: { json: show } as never },
    ] };
    const e = createFormEngine(form, { data: { lines: [{ orig: 100, roe: 0.9 }, { orig: 50, roe: 0.5 }] } });
    expect(e.getValue('total')).toBe(211.11);
    expect(e.getField('warn')?.visible).toBe(true);
  });
});

describe('schema editing', () => {
  const base = (): FormSchema => ({ components: [
    { type: 'textfield', key: 'a', label: 'A', input: true },
    { type: 'panel', key: 'p', input: false, components: [{ type: 'number', key: 'b', label: 'B', input: true }] },
    { type: 'datagrid', key: 'g', label: 'G', input: true, components: [{ type: 'number', key: 'qty', label: 'Qty', input: true }] },
  ] });

  it('inserts, removes and moves across containers, adjusting indexes', () => {
    let f = insertAt(base(), [{ index: 1, slot: 'components' }], 0, { type: 'textfield', key: 'x', input: true });
    expect(walk(f).map((e) => e.c.key)).toEqual(['a', 'p', 'x', 'b', 'g', 'qty']);
    f = moveTo(f, { parent: [], index: 0 }, [{ index: 2, slot: 'components' }], 1); // a into the grid, after qty
    expect(walk(f).map((e) => e.c.key)).toEqual(['p', 'x', 'b', 'g', 'qty', 'a']);
    f = removeAt(f, { parent: [{ index: 0, slot: 'components' }], index: 0 });
    expect(walk(f).map((e) => e.c.key)).toEqual(['p', 'b', 'g', 'qty', 'a']);
    expect(moveTo(f, { parent: [], index: 0 }, [{ index: 0, slot: 'components' }], 0)).toBe(f); // not into itself
  });

  it('keys stay unique; references are data.* outside grids and row.* inside the same grid', () => {
    expect(uniqueKey(base(), 'qty')).toBe('qty1');
    expect(newComponent(base(), 'textfield', 'Text Field').key).toBe('textField');
    const refs = referenceableFields(base(), { parent: [{ index: 2, slot: 'components' }], index: 0 }).map((r) => r.ref);
    expect(refs).toEqual(['row.qty', 'data.a', 'data.b', 'data.g']);
  });
});
