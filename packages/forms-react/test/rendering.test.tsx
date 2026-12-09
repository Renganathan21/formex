import { act, cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { builtInComponents, createReactRegistry, defineComponent, Form, useField, type ComponentRenderProps, type FormHandle } from '../src/index.js';

afterEach(cleanup);

/** Phase 0.4: a change re-renders only what it affects. */
describe('rendering only what changed', () => {
  it('setting one field does not re-render the others, or their panels', () => {
    const renders: Record<string, number> = {};
    function Counted({ node }: ComponentRenderProps) {
      const f = useField();
      // Effects without deps run once per committed render.
      useEffect(() => {
        renders[node.key] = (renders[node.key] ?? 0) + 1;
      });
      return <input aria-label={node.key} value={String(f.value ?? '')} onChange={(e) => f.setValue(e.target.value)} />;
    }
    const registry = createReactRegistry();
    registry.register([...builtInComponents, defineComponent({ type: 'counted', schema: { input: true }, emptyValue: () => '', render: Counted })]);
    const form: FormSchema = {
      components: [
        { type: 'panel', key: 'p1', title: 'One', input: false, components: [{ type: 'counted', key: 'a', label: 'A', input: true }] },
        { type: 'panel', key: 'p2', title: 'Two', input: false, components: [{ type: 'counted', key: 'b', label: 'B', input: true }, { type: 'counted', key: 'c', label: 'C', input: true }] },
      ],
    };
    let handle: FormHandle | null = null;
    render(<Form schema={form} registry={registry} ref={(h) => { handle = h; }} />);
    const before = { ...renders };
    act(() => handle!.engine.setValue('a', 'typed'));
    expect(renders.a).toBe(before.a! + 1);
    expect(renders.b).toBe(before.b);
    expect(renders.c).toBe(before.c);
  });

  it('labels and HTML with {{ data }} templates still follow the data', () => {
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'name', label: 'Name', input: true },
        { type: 'htmlelement', key: 'greet', tag: 'p', content: 'Hello {{ data.name }}', input: false },
        { type: 'textfield', key: 'other', label: 'Total for {{ data.name }}', input: true },
      ],
    };
    let handle: FormHandle | null = null;
    render(<Form schema={form} ref={(h) => { handle = h; }} />);
    act(() => handle!.engine.setValue('name', 'Asha'));
    expect(screen.getByText('Hello Asha')).toBeTruthy();
    expect(screen.getByLabelText('Total for Asha')).toBeTruthy();
  });

  it('custom JavaScript options follow the data they read', () => {
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'prefix', label: 'Prefix', input: true, defaultValue: 'A' },
        { type: 'select', widget: 'html5', key: 'pick', label: 'Pick', input: true, dataSrc: 'custom', data: { custom: "values = [1, 2].map(function (i) { return { label: data.prefix + i, value: i }; });" } },
      ],
    };
    let handle: FormHandle | null = null;
    render(<Form schema={form} ref={(h) => { handle = h; }} />);
    expect(screen.getByRole('option', { name: 'A1' })).toBeTruthy();
    act(() => handle!.engine.setValue('prefix', 'Z'));
    expect(screen.getByRole('option', { name: 'Z2' })).toBeTruthy();
  });
});

describe('lazy mounting', () => {
  const form: FormSchema = {
    components: [
      { type: 'tabs', key: 'tabs', input: false, components: [
        { key: 't1', label: 'First', components: [{ type: 'textfield', key: 'a', label: 'In first', input: true }] },
        { key: 't2', label: 'Second', components: [{ type: 'textfield', key: 'b', label: 'In second', input: true, validate: { required: true } }] },
      ] } as never,
      { type: 'panel', key: 'p', title: 'More', input: false, collapsible: true, collapsed: true, components: [{ type: 'textfield', key: 'c', label: 'In panel', input: true, defaultValue: 'x' }] },
    ],
  };

  it('builds inactive tabs and collapsed panels when first opened, and keeps them', () => {
    let handle: FormHandle | null = null;
    render(<Form schema={form} ref={(h) => { handle = h; }} />);
    expect(screen.queryByLabelText(/In second/)).toBeNull();
    expect(screen.queryByLabelText('In panel')).toBeNull();
    // The engine still has every field: defaults, validation.
    expect(handle!.engine.getValue('c')).toBe('x');
    expect(handle!.engine.checkValidity()).toBe(false);
    act(() => screen.getByRole('tab', { name: 'Second' }).click());
    expect(screen.getByLabelText(/In second/)).toBeTruthy();
    act(() => screen.getByRole('tab', { name: 'First' }).click());
    expect(screen.getByLabelText(/In second/, { selector: 'input' })).toBeTruthy();
    act(() => screen.getByRole('button', { name: 'More' }).click());
    expect(screen.getByLabelText('In panel')).toBeTruthy();
  });

  it('lazyMount: false builds everything up front (Form.io page structure)', () => {
    render(<Form schema={form} options={{ lazyMount: false }} />);
    expect(screen.getByLabelText(/In second/, { selector: 'input' })).toBeTruthy();
    expect(screen.getByLabelText('In panel', { selector: 'input' })).toBeTruthy();
  });
});
