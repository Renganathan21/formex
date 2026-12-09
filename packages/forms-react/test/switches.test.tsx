import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { Form, preloadFormExtras, type FormHandle } from '../src/index.js';

// Drafts and toasts load on demand; load them first, as an app that uses them can.
beforeAll(() => preloadFormExtras());

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

const submitBtn = { type: 'button', key: 'submit', label: 'Submit', action: 'submit', input: true };

describe('form-wide switches (Phase 5)', () => {
  it('errorSummary off: a failed submit shows no summary (field errors still show)', async () => {
    const form: FormSchema = { components: [{ type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true } }, submitBtn], formx: { features: { form: { errorSummary: false } } } } as FormSchema;
    render(<Form schema={form} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Submit' })));
    expect(document.querySelector('.vf-alert')).toBeNull();
    expect(screen.getAllByText('Name is required').length).toBeGreaterThan(0);
  });

  it('submit: held until a rule holds, or until the form is valid', async () => {
    const form: FormSchema = {
      components: [{ type: 'checkbox', key: 'agree', label: 'I agree', input: true }, submitBtn],
      formx: { features: { form: { submit: { var: 'data.agree' } } } },
    } as FormSchema;
    render(<Form schema={form} />);
    const btn = screen.getByRole('button', { name: 'Submit' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    await act(async () => fireEvent.click(screen.getByLabelText('I agree')));
    expect(btn.disabled).toBe(false);
    cleanup();

    render(<Form schema={{ components: [{ type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true } }, submitBtn] }} options={{ features: { form: { submit: { enabled: true, untilValid: true } } } }} />);
    const b2 = screen.getByRole('button', { name: 'Submit' }) as HTMLButtonElement;
    expect(b2.disabled).toBe(true);
    await act(async () => fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Ada' } }));
    expect(b2.disabled).toBe(false);
  });

  it('wizardNav: the Back button can be switched off', async () => {
    const wizard: FormSchema = {
      display: 'wizard',
      components: [
        { type: 'panel', key: 'p1', title: 'One', input: false, components: [{ type: 'textfield', key: 'a', label: 'A', input: true }] },
        { type: 'panel', key: 'p2', title: 'Two', input: false, components: [{ type: 'textfield', key: 'b', label: 'B', input: true }] },
      ],
    } as FormSchema;
    render(<Form schema={wizard} options={{ features: { form: { wizardNav: { previous: false } } } }} />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /next/i })));
    expect(screen.getByLabelText('B')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /previous|back/i })).toBeNull();
  });

  it('draft: saved as the user types, offered on reopening, restored, and cleared by a submit', async () => {
    vi.useFakeTimers();
    const form = { name: 'claim', components: [{ type: 'textfield', key: 'name', label: 'Name', input: true }, submitBtn], formx: { features: { form: { draft: { enabled: true, delay: 100 } } } } } as unknown as FormSchema;
    const first = render(<Form schema={form} />);
    await act(async () => fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Ada' } }));
    await act(async () => vi.advanceTimersByTime(150));
    expect(JSON.parse(localStorage.getItem('vf-draft:claim')!).data).toEqual({ name: 'Ada', submit: false });
    first.unmount();

    let handle: FormHandle | null = null;
    render(<Form schema={form} ref={(h) => { handle = h; }} />);
    const offer = screen.getByRole('region', { name: 'Unsent draft' });
    expect((screen.getByLabelText(/^Name/) as HTMLInputElement).value).toBe('');
    await act(async () => fireEvent.click(offer.querySelector('button')!));
    expect((screen.getByLabelText(/^Name/) as HTMLInputElement).value).toBe('Ada');
    vi.useRealTimers();
    await act(async () => {
      await handle!.submit();
    });
    expect(localStorage.getItem('vf-draft:claim')).toBeNull();
  });

  it('a form opened with data of its own ignores drafts', () => {
    localStorage.setItem('vf-draft:claim', JSON.stringify({ data: { name: 'Old' }, savedAt: new Date().toISOString() }));
    const form = { name: 'claim', components: [{ type: 'textfield', key: 'name', label: 'Name', input: true }], formx: { features: { form: { draft: true } } } } as unknown as FormSchema;
    render(<Form schema={form} data={{ name: 'Saved' }} />);
    expect(screen.queryByRole('region', { name: 'Unsent draft' })).toBeNull();
  });

  it('toasts: a message after submitting and after a failed submit', async () => {
    const form: FormSchema = { components: [{ type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true } }, submitBtn] };
    let handle: FormHandle | null = null;
    render(<Form schema={form} options={{ features: { form: { toasts: { enabled: true, success: 'Claim sent' } } } }} ref={(h) => { handle = h; }} />);
    await act(async () => {
      await handle!.submit();
    });
    expect(screen.getByRole('status').textContent).toContain('Please fix the errors');
    await act(async () => fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Ada' } }));
    await act(async () => {
      await handle!.submit();
    });
    expect(screen.getByRole('status').textContent).toContain('Claim sent');
  });
});

describe('per-component switches (Phase 5)', () => {
  it('clear, copy and character count on a text field; off by default', async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    let handle: FormHandle | null = null;
    render(
      <Form
        schema={{ components: [{ type: 'textfield', key: 'ref', label: 'Reference', input: true, validate: { maxLength: 10 }, formx: { features: { clear: true, copy: true, charCount: true } } }, { type: 'textfield', key: 'plain', label: 'Plain', input: true }] }}
        data={{ ref: 'AB-12', plain: 'x' }}
        ref={(h) => { handle = h; }}
      />,
    );
    expect(screen.getByText('5/10')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy' })));
    expect(writeText).toHaveBeenCalledWith('AB-12');
    // The other field has none of them.
    expect(screen.getAllByRole('button', { name: /Cop(y|ied)|Clear/ }).length).toBe(2);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Clear' })));
    expect(handle!.engine.getValue('ref')).toBe('');
    // An empty field has nothing to clear or copy.
    expect(screen.queryAllByRole('button', { name: /Cop(y|ied)|Clear/ }).length).toBe(0);
    vi.unstubAllGlobals();
  });

  it("Form.io showWordCount turns on the count in words; tooltip icon shows the text and can be switched off app-wide", () => {
    render(<Form schema={{ components: [{ type: 'textarea', key: 'notes', label: 'Notes', input: true, showWordCount: true, tooltip: 'What happened' }] }} data={{ notes: 'one two three' }} />);
    expect(screen.getByText('3 words')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'What happened' })).toBeTruthy();
    // The label (the field's name) does not take the tooltip in.
    expect(screen.getByLabelText('Notes')).toBeTruthy();
    cleanup();
    render(<Form schema={{ components: [{ type: 'textarea', key: 'notes', label: 'Notes', input: true, tooltip: 'What happened' }] }} options={{ features: { '*': { tooltip: false } } }} />);
    expect(screen.queryByRole('img', { name: 'What happened' })).toBeNull();
  });

  it('a switch that is a rule follows the data', async () => {
    render(
      <Form
        schema={{ components: [{ type: 'checkbox', key: 'canCopy', label: 'Can copy', input: true }, { type: 'textfield', key: 'iban', label: 'IBAN', input: true, formx: { features: { copy: { var: 'data.canCopy' } } } }] }}
        data={{ iban: 'DE89' }}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
    await act(async () => fireEvent.click(screen.getByLabelText('Can copy')));
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
  });
});
