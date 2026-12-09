import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { builtInComponents, createReactRegistry, defineComponent, Form, useField, type CellEditorProps, type FormHandle } from '@formx/forms-react';
import { dataSheetComponent, DATA_SHEET_TYPE, registerSheetAction } from '../src/index.js';

afterEach(cleanup);

/** A custom "score" component: number value, its own cell editor and number filters. */
const ScoreEditor = ({ value, commit, cancel }: CellEditorProps) => (
  <div>
    <span>Score now {String(value)}</span>
    {[1, 2, 3].map((n) => (
      <button key={n} type="button" onClick={() => commit(n)}>
        Score {n}
      </button>
    ))}
    <button type="button" onClick={cancel}>
      Keep
    </button>
  </div>
);
const Score = () => {
  const f = useField();
  return <span>{String(f.value)}</span>;
};
const score = defineComponent({
  type: 'score',
  render: Score,
  cell: { render: ({ value }) => <span>{`${String(value)} pts`}</span>, edit: ScoreEditor, filterKind: 'number' },
});

const registry = createReactRegistry();
registry.register([...builtInComponents, dataSheetComponent, score]);

const form: FormSchema = {
  components: [
    {
      type: DATA_SHEET_TYPE,
      key: 'team',
      label: 'Team',
      input: true,
      components: [
        { type: 'textfield', key: 'name', label: 'Name', input: true },
        { type: 'score', key: 'score', label: 'Score', input: true },
      ],
      formx: { features: { checkboxSelection: true, actions: { enabled: true, list: [{ action: 'resetScores' }] } } },
    },
  ],
};
const rows = [
  { name: 'Ada', score: 3 },
  { name: 'Lin', score: 1 },
];

function setup() {
  let handle: FormHandle | null = null;
  render(<Form registry={registry} schema={form} data={{ team: structuredClone(rows) }} ref={(h) => {
        handle = h;
      }} />);
  return { grid: screen.getByRole('grid'), engine: () => handle!.engine };
}

describe('Data Sheet with custom components (Phase 4)', () => {
  it("uses the component's cell display and its own cell editor", async () => {
    const user = userEvent.setup();
    const { grid, engine } = setup();
    expect(grid.textContent).toContain('3 pts');
    const cell = within(grid).getByText('3 pts').closest('[role="gridcell"]') as HTMLElement;
    await user.dblClick(cell);
    const pop = screen.getByRole('dialog', { name: /Edit Score, row 1/ });
    expect(within(pop).getByText('Score now 3')).toBeTruthy();
    await user.click(within(pop).getByRole('button', { name: 'Score 2' }));
    expect((engine().getValue('team') as typeof rows)[0]!.score).toBe(2);
    expect(screen.queryByRole('dialog', { name: /Edit Score/ })).toBeNull();
  });

  it('a custom component column offers the filter operators of its filterKind', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    await user.click(within(dialog).getByRole('button', { name: '+ Add filter' }));
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Column' }), 'score');
    const ops = [...within(dialog).getByRole('combobox', { name: 'Operator' }).querySelectorAll('option')].map((o) => o.textContent);
    expect(ops).toContain('between');
    expect(ops).not.toContain('contains');
  });

  it('a registered toolbar action runs by name on the checked rows, and an "everywhere" action shows without being listed', async () => {
    registerSheetAction('resetScores', { label: 'Reset scores', selection: true, run: ({ rows: r }) => r.map((x) => ({ ...x, score: 0 })) });
    registerSheetAction('audit', { label: 'Audit', everywhere: (c) => c.key === 'team', run: async ({ rows: r }) => r.map((x) => ({ ...x, name: `${String(x.name)} ✓` })) });
    const user = userEvent.setup();
    const { engine } = setup();
    await user.click(screen.getByRole('checkbox', { name: 'Check row 2' }));
    await user.click(within(screen.getByRole('toolbar', { name: 'Checked rows' })).getByRole('button', { name: 'Reset scores' }));
    expect((engine().getValue('team') as typeof rows).map((x) => x.score)).toEqual([3, 0]);
    await user.click(screen.getByRole('button', { name: 'Audit' }));
    await screen.findByText('Ada ✓');
    expect((engine().getValue('team') as typeof rows).map((x) => x.name)).toEqual(['Ada ✓', 'Lin ✓']);
  });
});
