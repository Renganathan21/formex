import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi, beforeAll } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { createDefaultRegistry } from '@formx/forms-react';
import { FormBuilder, insertAt, updateAt, preloadBuilderEditor } from '../src/index.js';

// The component editor loads on demand; load it before the tests open it.
beforeAll(() => preloadBuilderEditor());

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const registry = createDefaultRegistry();
const frame = (key: string) => document.querySelector(`.vb-canvas [data-key="${key}"][data-vb-id]`) as HTMLElement;
const form = (): FormSchema => ({
  components: [
    { type: 'textfield', key: 'name', label: 'Name', input: true },
    { type: 'number', key: 'amount', label: 'Amount', input: true, formx: { builder: { remove: false, move: false } } },
  ],
});
const paletteTitles = () => [...document.querySelectorAll('.vb-palette .vb-pal-title')].map((e) => e.textContent);

describe('builder switches (Phase 5)', () => {
  it('palette: only some groups, only some types, hidden types; or no palette', () => {
    const { unmount } = render(<FormBuilder initialForm={form()} registry={registry} features={{ palette: { groups: ['basic'], hide: ['password'] } }} />);
    expect(paletteTitles()).toContain('Text Field');
    expect(paletteTitles()).not.toContain('Password');
    expect(paletteTitles()).not.toContain('Panel');
    unmount();
    const second = render(<FormBuilder initialForm={form()} registry={registry} features={{ palette: { only: ['textfield', 'number'] } }} />);
    expect(paletteTitles().sort()).toEqual(['Number', 'Text Field']);
    second.unmount();
    render(<FormBuilder initialForm={form()} registry={registry} features={{ palette: false }} />);
    expect(document.querySelector('.vb-palette')).toBeNull();
  });

  it('no JSON: no Form JSON view, no JSON tab, no {} button; tabs can be hidden for every component', () => {
    render(<FormBuilder initialForm={form()} registry={registry} features={{ json: false, tabs: { hide: ['logic'] } }} />);
    expect(screen.queryByRole('tab', { name: 'Form JSON' })).toBeNull();
    fireEvent.click(frame('name'));
    expect(within(frame('name')).queryByRole('button', { name: 'Edit JSON of Name' })).toBeNull();
    fireEvent.click(within(frame('name')).getAllByRole('button', { name: 'Edit Name' })[0]!);
    const tabs = within(screen.getByRole('dialog')).getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).not.toContain('JSON');
    expect(tabs).not.toContain('Logic');
  });

  it('remove, copy and drag can be switched off; a component can lock itself (formx.builder)', () => {
    const onChange = vi.fn();
    render(<FormBuilder initialForm={form()} registry={registry} onChange={onChange} features={{ copy: false, dragDrop: false }} />);
    fireEvent.click(frame('name'));
    expect(within(frame('name')).queryByRole('button', { name: 'Duplicate Name' })).toBeNull();
    expect(within(frame('name')).getByRole('button', { name: 'Remove Name' })).toBeTruthy();
    expect(frame('name').getAttribute('draggable')).toBe('false');
    expect((document.querySelector('.vb-pal-item') as HTMLElement).getAttribute('draggable')).toBe('false');
    // Ctrl+D does nothing with copy off.
    fireEvent.keyDown(document.querySelector('.vb-canvas')!, { key: 'd', ctrlKey: true });
    expect(onChange).not.toHaveBeenCalled();
    // Amount locks itself: no remove, no moving; the Delete key does nothing.
    fireEvent.click(frame('amount'));
    expect(within(frame('amount')).queryByRole('button', { name: 'Remove Amount' })).toBeNull();
    expect(within(frame('amount')).queryByRole('button', { name: 'Move Amount up' })).toBeNull();
    fireEvent.keyDown(frame('amount'), { key: 'Delete' });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(within(frame('amount')).getAllByRole('button', { name: 'Edit Amount' })[0]!);
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('Form settings writes the form-wide switches into the form JSON', () => {
    const onChange = vi.fn();
    render(<FormBuilder initialForm={form()} registry={registry} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Form settings' }));
    const dlg = screen.getByRole('dialog', { name: 'Form settings' });
    const card = within(dlg).getByText('Save drafts in this browser').closest('.vb-feature') as HTMLElement;
    fireEvent.click(within(card).getByRole('radio', { name: 'On' }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
    expect(onChange.mock.calls.at(-1)![0].formx).toEqual({ features: { form: { draft: { enabled: true } } } });
  });

  it('views can be limited, and the dialog / side panel switch hidden', () => {
    render(<FormBuilder initialForm={form()} registry={registry} features={{ views: ['builder', 'preview'], editorSwitch: false }} />);
    expect(within(screen.getByRole('tablist', { name: 'View' })).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Builder', 'Preview']);
    expect(screen.queryByLabelText('Open component settings in')).toBeNull();
  });
});

describe('API token and Date Range in the builder', () => {
  it("<FormBuilder auth>: a request's Test button carries the token", async () => {
    const seen: Array<Record<string, string>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        seen.push({ ...(init?.headers as Record<string, string>) });
        return new Response('[]', { headers: { 'content-type': 'application/json' } });
      }),
    );
    const f: FormSchema = { components: [{ type: 'select', key: 'c', label: 'Country', input: true, dataSrc: 'url', data: { url: '/api/countries' } }] };
    render(<FormBuilder initialForm={f} registry={registry} auth={{ token: 'tok-1' }} />);
    fireEvent.click(within(frame('c')).getAllByRole('button', { name: 'Edit Country' })[0]!);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('tab', { name: 'Data' }));
    await act(async () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Test request/ })));
    expect(seen.at(-1)!.Authorization).toBe('Bearer tok-1');
    vi.unstubAllGlobals();
  });

  it('Date Range is in the palette, with its own Range settings tab', () => {
    render(<FormBuilder initialForm={{ components: [{ type: 'dateRange', key: 'period', label: 'Period', input: true }] }} registry={registry} />);
    expect(paletteTitles()).toContain('Date Range');
    fireEvent.click(within(frame('period')).getAllByRole('button', { name: 'Edit Period' })[0]!);
    expect(within(screen.getByRole('dialog')).getByRole('tab', { name: 'Range' })).toBeTruthy();
  });
});

describe('builder performance (Phase 5)', () => {
  it('the Form JSON view is editable: applied once typing pauses; invalid JSON keeps the last good form', async () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    render(<FormBuilder initialForm={form()} registry={registry} onChange={onChange} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Form JSON' }));
    const box = screen.getByRole('textbox', { name: 'Form JSON' }) as HTMLTextAreaElement;
    const json = JSON.parse(box.value) as FormSchema;
    fireEvent.change(box, { target: { value: '{ "components": [' } });
    await act(async () => vi.advanceTimersByTime(500));
    expect(screen.getByRole('alert').textContent).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
    json.components[0]!.label = 'Full name';
    fireEvent.change(box, { target: { value: JSON.stringify(json) } });
    expect(onChange).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(500));
    expect(onChange.mock.calls.at(-1)![0].components[0].label).toBe('Full name');
    // Builder ids are not shown in the JSON (they are the builder's, not the form's).
    expect(box.value).not.toContain('"id"');
  });

  it('undo history shares every component an edit did not touch', () => {
    const f0: FormSchema = { components: [{ type: 'panel', key: 'p', input: false, components: [{ type: 'textfield', key: 'a', input: true }] }, { type: 'textfield', key: 'b', input: true }] };
    const f1 = updateAt(f0, { parent: [], index: 1 }, { ...f0.components[1]!, label: 'B' });
    expect(f1.components[0]).toBe(f0.components[0]);
    const f2 = insertAt(f1, [{ index: 0, slot: 'components' }], 1, { type: 'textfield', key: 'c', input: true });
    expect(f2.components[1]).toBe(f1.components[1]);
    expect((f2.components[0]!.components as unknown[])[0]).toBe((f0.components[0]!.components as unknown[])[0]);
  });

  it('a large form opens with the first sections built; the rest are built afterwards', () => {
    const big: FormSchema = { components: Array.from({ length: 120 }, (_, i) => ({ type: 'textfield', key: `f${i}`, label: `Field ${i}`, input: true })) };
    const io = vi.fn(function (this: unknown) {
      return { observe: vi.fn(), disconnect: vi.fn(), unobserve: vi.fn() };
    });
    vi.stubGlobal('IntersectionObserver', io);
    render(<FormBuilder initialForm={big} registry={registry} />);
    const framed = document.querySelectorAll('.vb-canvas [data-vb-id]').length;
    expect(framed).toBeGreaterThanOrEqual(30);
    expect(framed).toBeLessThan(120);
    vi.unstubAllGlobals();
  });
});

describe('cascading selects in the builder', () => {
  it('Data tab → "Depends on": pick the parent field; fixed values get a "Parent value" column', () => {
    const onChange = vi.fn();
    const f: FormSchema = {
      components: [
        { type: 'select', key: 'country', label: 'Country', input: true, data: { values: [{ label: 'India', value: 'IN' }] } },
        { type: 'select', key: 'state', label: 'State', input: true, data: { values: [{ label: 'Tamil Nadu', value: 'TN' }] } },
      ],
    };
    render(<FormBuilder initialForm={f} registry={registry} onChange={onChange} />);
    fireEvent.click(within(frame('state')).getAllByRole('button', { name: 'Edit State' })[0]!);
    const dlg = screen.getByRole('dialog');
    fireEvent.click(within(dlg).getByRole('tab', { name: 'Data' }));
    fireEvent.click(within(dlg).getByRole('button', { name: '+ Add a field this select depends on' }));
    expect((within(dlg).getByRole('combobox', { name: 'Field 1' }) as HTMLSelectElement).value).toBe('country');
    // The values table now says which country each state belongs to.
    fireEvent.change(within(dlg).getAllByPlaceholderText('any')[0]!, { target: { value: 'IN' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
    const state = onChange.mock.calls.at(-1)![0].components[1];
    expect(state.formx).toEqual({ cascade: { dependsOn: [{ field: 'country' }] } });
    expect(state.data.values).toEqual([{ label: 'Tamil Nadu', value: 'TN', parent: 'IN' }]);
  });
});
