import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi, beforeAll } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { createDefaultRegistry, defineComponent, Field, useField, useFormData, type ComponentRenderProps } from '@formx/forms-react';
import { FormBuilder, type SavedBlock, preloadBuilderEditor } from '../src/index.js';
import { editFormOf } from '../src/editor.js';

// The component editor loads on demand; load it before the tests open it.
beforeAll(() => preloadBuilderEditor());
import { checkComponent } from '../src/testing.js';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

const frame = (key: string) => document.querySelector(`.vb-canvas [data-key="${key}"][data-vb-id]`) as HTMLElement;

const Good = ({ node, state }: ComponentRenderProps) => {
  const f = useField();
  return <Field node={node} state={state}>{({ inputId }) => <input id={inputId} value={String(f.value ?? '')} onChange={(e) => f.setValue(e.target.value)} />}</Field>;
};

describe('custom components in the builder (Phase 4)', () => {
  it('checkComponent flags a component that fails to render and one that redraws on every change', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken = defineComponent({
      type: 'broken',
      render: () => {
        throw new Error('x');
      },
      builder: { title: 'Broken', group: 'custom' },
    });
    const r1 = await checkComponent(broken, { sample: 'a' });
    expect(r1.problems).toEqual(expect.arrayContaining([expect.stringMatching(/^renders in edit mode/), expect.stringMatching(/^renders on the builder canvas/)]));

    // Reads the whole form's data, so it redraws when anything changes.
    const Greedy = (p: ComponentRenderProps) => {
      useFormData();
      return <Good {...p} />;
    };
    const greedy = defineComponent({ type: 'greedy', render: Greedy, builder: { title: 'Greedy', group: 'custom' } });
    const r2 = await checkComponent(greedy, { sample: 'a', other: 'b' });
    expect(r2.problems).toEqual([expect.stringMatching(/^does not redraw when an unrelated field changes/)]);

    const good = defineComponent({ type: 'good', render: Good, builder: { title: 'Good', group: 'custom' } });
    expect((await checkComponent(good, { sample: 'a', other: 'b' })).problems).toEqual([]);
  });

  it('reads a Form.io editForm(): built-in tab keys add fields, other keys become tabs, ignore entries are skipped', () => {
    const spec = editFormOf(
      defineComponent({
        type: 'x',
        render: Good,
        editForm: () => ({
          components: [
            {
              type: 'tabs',
              key: 'tabs',
              components: [
                { key: 'display', label: 'Display', components: [{ type: 'textfield', key: 'placeholder', ignore: true }, { type: 'textfield', key: 'formx.x.hint', label: 'Hint' }] },
                { key: 'mapping', label: 'Mapping', components: [{ type: 'textfield', key: 'formx.x.target', label: 'Target' }] },
              ],
            },
          ],
        }),
      }),
    );
    expect(spec.add.display?.map((c) => c.key)).toEqual(['formx.x.hint']);
    expect(spec.tabs.map((t) => t.label)).toEqual(['Mapping']);
  });

  it('palette: custom groups and icons; editForm can hide built-in tabs', () => {
    const registry = createDefaultRegistry();
    registry.register(defineComponent({ type: 'iban', render: Good, builder: { title: 'IBAN', group: 'finance', icon: '🏦' }, editForm: { hide: ['logic', 'layout'] } }));
    render(<FormBuilder initialForm={{ components: [{ type: 'iban', key: 'iban', label: 'IBAN', input: true }] }} registry={registry} />);
    const group = screen.getByText('Finance').closest('section')!;
    expect(within(group).getByText('IBAN')).toBeTruthy();
    expect(within(group).getByText('🏦')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit IBAN' }));
    const tabs = within(screen.getByRole('dialog')).getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).not.toContain('Logic');
    expect(tabs).not.toContain('Layout');
    expect(tabs).toContain('Display');
  });

  it('saves a component as a reusable block and adds it again with new keys (kept by the host)', () => {
    const registry = createDefaultRegistry();
    const onBlocks = vi.fn();
    const onChange = vi.fn();
    const initial: FormSchema = {
      components: [{ type: 'panel', key: 'address', title: 'Address', label: 'Address', input: false, components: [{ type: 'textfield', key: 'city', label: 'City', input: true, validate: { required: true } }] }],
    };
    const { rerender } = render(<FormBuilder initialForm={initial} registry={registry} onBlocksChange={onBlocks} onChange={onChange} editOnAdd={false} blocks={[]} />);
    fireEvent.click(frame('address'));
    fireEvent.click(screen.getByRole('button', { name: 'Save Address as a reusable block' }));
    const dialog = screen.getByRole('dialog', { name: 'Save as a reusable block' });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Postal address' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save block' }));
    const blocks = onBlocks.mock.calls.at(-1)![0] as SavedBlock[];
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.title).toBe('Postal address');
    expect(JSON.stringify(blocks[0]!.schema)).not.toContain('"id"');

    rerender(<FormBuilder initialForm={initial} registry={registry} onBlocksChange={onBlocks} onChange={onChange} editOnAdd={false} blocks={blocks} />);
    // Nothing selected: click-to-add puts the block at the end (with the panel selected it would go inside it).
    fireEvent.click(document.querySelector('.vb-canvas')!);
    const saved = screen.getByRole('region', { name: 'Saved blocks' });
    fireEvent.click(within(saved).getByText('Postal address'));
    const out = onChange.mock.calls.at(-1)![0] as FormSchema;
    expect(out.components).toHaveLength(2);
    const added = out.components[1]!;
    expect(added.key).not.toBe('address');
    const inner = (added.components as Array<{ key: string; validate: unknown }>)[0]!;
    expect(inner).toMatchObject({ validate: { required: true } });
    expect(inner.key).not.toBe('city');
    expect((added.formx as { block: string }).block).toBe(blocks[0]!.id);
  });

  it('without onBlocksChange, blocks are kept in this browser; allowBlocks={false} turns them off', () => {
    const registry = createDefaultRegistry();
    const initial: FormSchema = { components: [{ type: 'textfield', key: 'ref', label: 'Reference', input: true }] };
    const { unmount } = render(<FormBuilder initialForm={initial} registry={registry} />);
    fireEvent.click(frame('ref'));
    fireEvent.click(screen.getByRole('button', { name: 'Save Reference as a reusable block' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save block' }));
    expect(JSON.parse(localStorage.getItem('vb-blocks')!)).toHaveLength(1);
    unmount();
    render(<FormBuilder initialForm={initial} registry={registry} allowBlocks={false} />);
    fireEvent.click(frame('ref'));
    expect(screen.queryByRole('button', { name: 'Save Reference as a reusable block' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Saved blocks' })).toBeNull();
  });
});
