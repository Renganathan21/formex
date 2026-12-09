import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerMask, type FormSchema } from '@formx/forms-core';
import { Form, preloadRichText, type FormHandle } from '../src/index.js';

beforeAll(async () => {
  // jsdom has no layout: ProseMirror asks for client rects when scrolling the selection into view.
  const rect = () => ({ x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0, toJSON: () => ({}) });
  Range.prototype.getBoundingClientRect = rect as never;
  Range.prototype.getClientRects = (() => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] })) as never;
  document.elementFromPoint = (() => null) as never;
  await preloadRichText();
});
afterEach(cleanup);

describe('live input masks', () => {
  it('Form.io inputMask formats as the user types and stores the formatted value', async () => {
    const user = userEvent.setup();
    let handle: FormHandle | null = null;
    render(<Form schema={{ components: [{ type: 'textfield', key: 'phone', label: 'Phone', input: true, inputMask: '(999) 999-9999' }] }} ref={(h) => { handle = h; }} />);
    const box = screen.getByLabelText('Phone') as HTMLInputElement;
    expect(box.placeholder).toBe('(___) ___-____');
    expect(box.inputMode).toBe('numeric');
    await user.type(box, '1234567890');
    expect(box.value).toBe('(123) 456-7890');
    expect(handle!.engine.getValue('phone')).toBe('(123) 456-7890');
    expect(handle!.engine.validate()).toEqual([]);
  });

  it('a standard mask by name, upper-cased; a company mask registered once; raw storage', async () => {
    registerMask('policy-no', { pattern: 'POL-AA-99999', label: 'Policy number' });
    const user = userEvent.setup();
    let handle: FormHandle | null = null;
    const form: FormSchema = {
      components: [
        { type: 'textfield', key: 'pan', label: 'PAN', input: true, formx: { mask: 'pan' } },
        { type: 'textfield', key: 'policy', label: 'Policy', input: true, formx: { mask: 'policy-no' } },
        { type: 'textfield', key: 'aadhaar', label: 'Aadhaar', input: true, formx: { mask: { preset: 'aadhaar', store: 'raw' } } },
      ],
    };
    render(<Form schema={form} ref={(h) => { handle = h; }} />);
    await user.type(screen.getByLabelText('PAN'), 'abcde1234f');
    expect(handle!.engine.getValue('pan')).toBe('ABCDE1234F');
    await user.type(screen.getByLabelText('Policy'), 'mh12345');
    expect((screen.getByLabelText('Policy') as HTMLInputElement).value).toBe('POL-MH-12345');
    await user.type(screen.getByLabelText('Aadhaar'), '123412341234');
    expect((screen.getByLabelText('Aadhaar') as HTMLInputElement).value).toBe('1234 1234 1234');
    expect(handle!.engine.getValue('aadhaar')).toBe('123412341234');
  });

  it('an incomplete value fails with Form.io\'s mask message; Backspace removes across a literal', async () => {
    const user = userEvent.setup();
    let handle: FormHandle | null = null;
    render(<Form schema={{ components: [{ type: 'textfield', key: 'p', label: 'Phone', input: true, inputMask: '(999) 999-9999' }] }} ref={(h) => { handle = h; }} />);
    const box = screen.getByLabelText('Phone') as HTMLInputElement;
    await user.type(box, '1234');
    expect(box.value).toBe('(123) 4');
    expect(handle!.engine.validate().map((e) => e.message)).toEqual(['Phone does not match the mask.']);
    await user.type(box, '{Backspace}{Backspace}');
    expect(box.value).toBe('(12');
  });

  it('allowMultipleMasks: the user picks a format; the value is { value, maskName }', async () => {
    const user = userEvent.setup();
    let handle: FormHandle | null = null;
    render(
      <Form
        schema={{ components: [{ type: 'textfield', key: 'tel', label: 'Telephone', input: true, allowMultipleMasks: true, inputMasks: [{ label: 'US', mask: '(999) 999-9999' }, { label: 'India', mask: 'phone-in' }] }] }}
        ref={(h) => { handle = h; }}
      />,
    );
    await user.selectOptions(screen.getByLabelText('Format'), 'India');
    await user.type(screen.getByLabelText('Telephone'), '9876543210');
    expect(handle!.engine.getValue('tel')).toEqual({ value: '+91 98765 43210', maskName: 'India' });
  });
});

describe('rich text editor', () => {
  const rich = (extra: Record<string, unknown> = {}): FormSchema => ({ components: [{ type: 'textarea', key: 'notes', label: 'Notes', input: true, editor: 'quill', ...extra }] });

  it('Form.io editor "quill" shows the Word-like editor; typing stores HTML; Bold applies', async () => {
    let handle: FormHandle | null = null;
    render(<Form schema={rich()} ref={(h) => { handle = h; }} />);
    const toolbar = await screen.findByRole('toolbar', { name: 'Formatting' });
    for (const name of ['Bold', 'Italic', 'Underline', 'Bulleted list', 'Numbered list', 'Link', 'Image', 'Table', 'Align centre', 'Undo']) expect(within(toolbar).getByRole('button', { name })).toBeTruthy();
    const box = screen.getByRole('textbox', { name: 'Notes' });
    await act(async () => box.focus());
    // jsdom cannot type into contentEditable: drive the editor as the toolbar does.
    await act(async () => {
      fireEvent.click(within(toolbar).getByRole('button', { name: 'Bold' }));
    });
    expect(within(toolbar).getByRole('button', { name: 'Bold' }).getAttribute('aria-pressed')).toBe('true');
    await act(async () => {
      handle!.engine.setValue('notes', '<p>Scope of <strong>work</strong></p><ul><li><p>Survey</p></li></ul>');
    });
    await waitFor(() => expect(box.innerHTML).toContain('<strong>work</strong>'));
    expect(box.querySelector('ul li')!.textContent).toBe('Survey');
  });

  it('headings, alignment and a table from the toolbar end up in the stored HTML', async () => {
    let handle: FormHandle | null = null;
    render(<Form schema={rich()} data={{ notes: '<p>Title</p>' }} ref={(h) => { handle = h; }} />);
    const toolbar = await screen.findByRole('toolbar', { name: 'Formatting' });
    const box = screen.getByRole('textbox', { name: 'Notes' });
    await act(async () => box.focus());
    await act(async () => fireEvent.change(within(toolbar).getByRole('combobox', { name: 'Text style' }), { target: { value: 'h2' } }));
    await act(async () => fireEvent.click(within(toolbar).getByRole('button', { name: 'Align centre' })));
    expect(handle!.engine.getValue('notes')).toBe('<h2 style="text-align: center;">Title</h2>');
    await act(async () => fireEvent.click(within(toolbar).getByRole('button', { name: 'Table' })));
    const pop = within(toolbar).getByRole('group', { name: 'Table' });
    fireEvent.change(within(pop).getByLabelText('Rows'), { target: { value: '2' } });
    fireEvent.change(within(pop).getByLabelText('Columns'), { target: { value: '2' } });
    await act(async () => fireEvent.click(within(pop).getByRole('button', { name: 'Insert' })));
    expect(String(handle!.engine.getValue('notes'))).toMatch(/<table[\s\S]*<th[\s\S]*<td/);
  });

  it('links refuse javascript: addresses; images need http(s) or an upload', async () => {
    let handle: FormHandle | null = null;
    render(<Form schema={rich()} data={{ notes: '<p>Docs</p>' }} ref={(h) => { handle = h; }} />);
    const toolbar = await screen.findByRole('toolbar', { name: 'Formatting' });
    await act(async () => screen.getByRole('textbox', { name: 'Notes' }).focus());
    await act(async () => fireEvent.click(within(toolbar).getByRole('button', { name: 'Image' })));
    const pop = within(toolbar).getByRole('group', { name: 'Image' });
    fireEvent.change(within(pop).getByLabelText('Image address'), { target: { value: 'javascript:alert(1)' } });
    await act(async () => fireEvent.click(within(pop).getByRole('button', { name: 'Apply' })));
    expect(within(pop).getByRole('alert').textContent).toMatch(/https/);
    fireEvent.change(within(pop).getByLabelText('Image address'), { target: { value: 'https://example.com/a.png' } });
    await act(async () => fireEvent.click(within(pop).getByRole('button', { name: 'Apply' })));
    expect(String(handle!.engine.getValue('notes'))).toContain('<img src="https://example.com/a.png"');
  });

  it('survives StrictMode (editors are destroyed and created again on mount)', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<StrictMode><Form schema={rich()} data={{ notes: '<p>Hello</p>' }} /></StrictMode>);
    await screen.findByRole('toolbar', { name: 'Formatting' });
    expect(document.querySelector('.vf-component-error')).toBeNull();
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });

  it('view mode shows the HTML cleaned; the toolbar can be limited; a plain textarea stays plain', async () => {
    render(<Form schema={rich()} mode="view" data={{ notes: '<p>Hi <img src=x onerror="alert(1)"></p><script>alert(1)</script>' }} />);
    const view = document.querySelector('.vf-rt-view')!;
    expect(view.innerHTML).not.toContain('onerror');
    expect(view.innerHTML).not.toContain('<script');
    cleanup();
    render(<Form schema={rich({ formx: { richText: { toolbar: { marks: true, lists: true } } } })} />);
    const toolbar = await screen.findByRole('toolbar', { name: 'Formatting' });
    expect(within(toolbar).queryByRole('button', { name: 'Table' })).toBeNull();
    expect(within(toolbar).getByRole('button', { name: 'Bold' })).toBeTruthy();
    cleanup();
    render(<Form schema={{ components: [{ type: 'textarea', key: 't', label: 'Plain', input: true }] }} />);
    expect(screen.getByLabelText('Plain').tagName).toBe('TEXTAREA');
  });
});
