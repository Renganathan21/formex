import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ComponentSchema, FormSchema } from '@formx/forms-core';
import { builtInComponents, createReactRegistry } from '@formx/forms-react';
import { dataSheetComponent } from '@formx/forms-grid';
import { FormBuilder, preloadBuilderEditor, walk } from '../src/index.js';

/**
 * Phase 4 gate (spec section 18): a schema built in Form.io round-trips through the FormX
 * builder byte-identical except intended edits. Every public seed schema is opened in the
 * builder, one field's label is edited through the settings dialog, and the form handed back
 * must equal the original JSON (same text, key order included) with only that label changed.
 */
beforeAll(() => preloadBuilderEditor());
afterEach(cleanup);

const registry = createReactRegistry();
registry.register([...builtInComponents, dataSheetComponent]);

const SEED = resolve(__dirname, '../../../fixtures/seed');
const seeds = readdirSync(SEED).filter((d) => existsSync(join(SEED, d, 'form.json')));
const load = (d: string) => JSON.parse(readFileSync(join(SEED, d, 'form.json'), 'utf8')) as FormSchema;

describe('Form.io schemas round-trip through the builder', () => {
  it('has seed schemas', () => expect(seeds.length).toBeGreaterThan(10));

  for (const d of seeds) {
    it(`${d}: a label edit changes only that label`, async () => {
      const original = load(d);
      const onChange = vi.fn();
      const user = userEvent.setup();
      render(<FormBuilder initialForm={structuredClone(original)} registry={registry} onChange={onChange} editOnAdd={false} />);
      // The first top-level field with a label (inside a grid the edit button sits in the column header).
      const target = walk(original).find((e) => !e.grid && e.c.input !== false && typeof e.c.label === 'string' && e.c.label && e.c.type !== 'button')!;
      expect(target, 'a labelled field').toBeTruthy();
      const frame = document.querySelector(`.vb-canvas [data-key="${target.c.key}"][data-vb-id]`) as HTMLElement;
      await user.click(within(frame).getAllByRole('button', { name: `Edit ${target.c.label}` })[0]!);
      const label = within(screen.getByRole('dialog')).getByLabelText('Label');
      await user.clear(label);
      await user.type(label, 'Renamed');
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }));

      const expected = structuredClone(original);
      const at = walk(expected).find((e) => e.c.key === target.c.key && !e.grid)!;
      (at.c as ComponentSchema).label = 'Renamed';
      expect(JSON.stringify(onChange.mock.lastCall![0], null, 2)).toBe(JSON.stringify(expected, null, 2));
    });

    it(`${d}: opening every field's settings, visiting every tab and saving changes nothing`, async () => {
      const original = load(d);
      const onChange = vi.fn();
      render(<FormBuilder initialForm={structuredClone(original)} registry={registry} onChange={onChange} editOnAdd={false} />);
      const fields = walk(original).filter((e) => !e.grid && e.c.key && e.c.type !== 'button');
      for (const f of fields) {
        const frame = document.querySelector(`.vb-canvas [data-key="${f.c.key}"][data-vb-id]`) as HTMLElement | null;
        const edit = frame && within(frame).queryAllByRole('button', { name: /^Edit (?!JSON)/ })[0];
        if (!edit) continue;
        fireEvent.click(edit);
        const dlg = screen.getByRole('dialog');
        for (const tab of within(dlg).getAllByRole('tab')) fireEvent.click(tab);
        fireEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
        expect(JSON.stringify(onChange.mock.lastCall![0], null, 2), `after saving ${f.c.key}`).toBe(JSON.stringify(original, null, 2));
      }
    });
  }

  it('a move then undo, and the form JSON applied unchanged, give back the original', async () => {
    const original = load('container-grid-nesting');
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<FormBuilder initialForm={structuredClone(original)} registry={registry} onChange={onChange} editOnAdd={false} />);
    const keys = walk(original).filter((e) => !e.grid && e.at.parent.length === 0).map((e) => e.c.key);
    const frame = (k: string) => document.querySelector(`.vb-canvas [data-key="${k}"][data-vb-id]`) as HTMLElement;
    const dataTransfer = { setData: vi.fn(), getData: vi.fn(), dropEffect: 'move', effectAllowed: 'all' };
    fireEvent.dragStart(frame(keys[keys.length - 1]!), { dataTransfer });
    fireEvent.dragOver(frame(keys[0]!), { dataTransfer, clientY: 0 });
    fireEvent.drop(frame(keys[0]!), { dataTransfer, clientY: 0 });
    expect(JSON.stringify(onChange.mock.lastCall![0])).not.toBe(JSON.stringify(original));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(JSON.stringify(onChange.mock.lastCall![0], null, 2)).toBe(JSON.stringify(original, null, 2));

    await user.click(screen.getByRole('tab', { name: 'Form JSON' }));
    const box = screen.getByRole('textbox', { name: 'Form JSON' }) as HTMLTextAreaElement;
    expect(box.value).toBe(JSON.stringify(original, null, 2));
    fireEvent.change(box, { target: { value: box.value.replace('"label": "Lines"', '"label": "Order lines"') } });
    fireEvent.blur(box);
    const expected = JSON.stringify(original, null, 2).replace('"label": "Lines"', '"label": "Order lines"');
    expect(JSON.stringify(onChange.mock.lastCall![0], null, 2)).toBe(expected);
  });
});
