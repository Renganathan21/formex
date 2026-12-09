import { describe, expect, it } from 'vitest';
import { createFormEngine } from '../src/index.js';
import { inferJsDeps, normalizeLogicDeps } from '../src/expression/deps.js';

describe('screen-only page state (page.x = data.$page.x)', () => {
  const schema = {
    components: [
      { type: 'textfield', key: 'name', label: 'Name', input: true },
      { type: 'textfield', key: 'shown', label: 'Shown', input: true, calculateValue: "value = page.tab === 'b' ? 'B' : 'A'" },
      { type: 'textfield', key: 'onlyB', label: 'Only B', input: true, customConditional: "show = page.tab === 'b'" },
      { type: 'textfield', key: 'logic', label: 'Logic', input: true, calculateValue: { cat: ['tab:', { var: 'page.tab' }] } },
    ],
  };

  it('calculations, conditions and templates read it and follow its changes', () => {
    const engine = createFormEngine(schema);
    expect(engine.getData().shown).toBe('A');
    expect(engine.isVisible('onlyB')).toBe(false);
    engine.setValue('$page.tab', 'b');
    expect(engine.getData().shown).toBe('B');
    expect(engine.getData().logic).toBe('tab:b');
    expect(engine.isVisible('onlyB')).toBe(true);
    expect(engine.interpolate('Tab {{ page.tab }}')).toBe('Tab b');
  });

  it('is never submitted', () => {
    const engine = createFormEngine(schema);
    engine.setValue('name', 'Ann');
    engine.setValue('$page.selected', ['x', 'y']);
    const { submission } = engine.submit();
    expect(submission.data.name).toBe('Ann');
    expect(submission.data).not.toHaveProperty('$page');
    expect(engine.getData().$page).toEqual({ selected: ['x', 'y'] });
  });

  it('dependency scan maps page.x to data.$page.x, but not data.page', () => {
    expect(inferJsDeps('value = page.tab + 1')).toEqual([{ scope: 'data', path: ['$page', 'tab'] }]);
    expect(inferJsDeps('value = data.page')).toEqual([{ scope: 'data', path: ['page'] }]);
    expect(normalizeLogicDeps(['page.sel.0'])).toEqual([{ scope: 'data', path: ['$page', 'sel', 0] }]);
  });
});

describe('components without data inside grid rows', () => {
  it('each row has its own node, so templates read their own row', () => {
    const engine = createFormEngine({
      components: [
        {
          type: 'datagrid',
          key: 'rows',
          input: true,
          components: [
            { type: 'htmlelement', key: 'q', input: false, content: '{{ row.question }}' },
            { type: 'textfield', key: 'answer', input: true },
          ],
        },
      ],
    } as never);
    engine.setSubmission({ data: { rows: [{ question: 'A?' }, { question: 'B?' }, { question: 'C?' }] } });
    const ids = ['rows[0]~', 'rows[1]~', 'rows[2]~'].map((s) => `rows.q#${s}`);
    expect(ids.map((id) => engine.interpolate('{{ row.question }}', id))).toEqual(['A?', 'B?', 'C?']);
  });
});
