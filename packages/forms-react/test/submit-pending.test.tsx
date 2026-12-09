import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { Form } from '../src/index.js';

afterEach(cleanup);

const schema: FormSchema = {
  components: [
    { type: 'textfield', key: 'name', label: 'Name', input: true },
    { type: 'button', key: 'submit', label: 'Submit', action: 'submit', input: true },
    { type: 'button', key: 'other', label: 'Other', action: 'event', event: 'x', input: true },
  ],
};

describe('submitting', () => {
  it('buttons are busy while onSubmit runs, a second submit is ignored, and they come back after', async () => {
    let finish: () => void = () => undefined;
    const onSubmit = vi.fn(() => new Promise<void>((r) => (finish = r)));
    render(<Form schema={schema} onSubmit={onSubmit} />);
    const submit = screen.getByRole('button', { name: 'Submit' }) as HTMLButtonElement;
    await act(async () => fireEvent.click(submit));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(submit.disabled).toBe(true);
    expect(submit.getAttribute('aria-busy')).toBe('true');
    expect((screen.getByRole('button', { name: 'Other' }) as HTMLButtonElement).disabled).toBe(true);
    // Enter in a field submits the form too: ignored while the first submit runs.
    await act(async () => fireEvent.submit(submit.form!));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(submit.disabled).toBe(false);
    await act(async () => fireEvent.click(submit));
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  it('a failing onSubmit releases the buttons', async () => {
    const onSubmit = vi.fn(() => Promise.reject(new Error('server down')));
    render(<Form schema={schema} onSubmit={onSubmit} />);
    const submit = screen.getByRole('button', { name: 'Submit' }) as HTMLButtonElement;
    await act(async () => fireEvent.click(submit));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(submit.disabled).toBe(false);
  });
});
