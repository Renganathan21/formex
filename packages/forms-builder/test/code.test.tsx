import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CodeBlockSchema, FormSchema } from '@formx/forms-core';
import { codeHash } from '@formx/forms-core/code';
import { builtInComponents, createReactRegistry, defineComponent } from '@formx/forms-react';
import { FormBuilder, preloadBuilderEditor } from '../src/index.js';
import { approveCodeBlock, prepareCodeBlock } from '../src/code-compile.js';

beforeAll(() => preloadBuilderEditor());
afterEach(cleanup);

// The code block types as the builder sees them (forms-pages registers the real ones).
const registry = createReactRegistry();
registry.register([
  ...builtInComponents,
  defineComponent({ type: 'formxReact', kind: 'layout', schema: { input: false, key: 'reactBlock', label: 'React block' }, render: () => null, builder: { title: 'React block', group: 'pages' } }),
]);

const react = (source: string, extra: Partial<CodeBlockSchema> = {}): CodeBlockSchema => ({ type: 'formxReact', key: 'receipt', label: 'Receipt', input: false, source, reads: ['data.amount'], ...extra });

describe('compile at save (spec 15.3)', () => {
  it('compiles JSX to plain code with allowlisted requires, records imports and hashes it', async () => {
    const { block, hash } = await prepareCodeBlock(react("import { motion } from 'motion';\nexport default function R({ amount }: { amount: number }) { return <motion.div animate={{ opacity: 1 }}>Paid {amount}</motion.div>; }"));
    expect(block.compiled!.js).toContain('require("react/jsx-runtime")');
    expect(block.compiled!.js).not.toMatch(/<motion|: number/);
    expect(block.imports!.sort()).toEqual(['motion', 'react/jsx-runtime']);
    expect(hash).toBe(codeHash(block));
    expect(block.compiled!.hash).toBe(hash);
    expect(block.approval).toEqual({ status: 'draft' });
  });

  it('refuses imports outside the allowlist and code that does not compile', async () => {
    await expect(prepareCodeBlock(react("import axios from 'axios';\nexport default () => { void axios.get('/x'); return null; };"))).rejects.toThrow('Not allowed in a code block: import from "axios"');
    await expect(prepareCodeBlock(react('export default function ( {'))).rejects.toThrow();
  });

  it('an edit after approval goes back to draft; approving records who and the exact hash', async () => {
    const approved = await approveCodeBlock(react('export default () => <b>hi</b>;'), 'admin@client.test');
    expect(approved.approval).toMatchObject({ status: 'approved', by: 'admin@client.test', hash: codeHash(approved) });
    expect((await prepareCodeBlock(approved)).block.approval?.status).toBe('approved');
    expect((await prepareCodeBlock({ ...approved, source: 'export default () => <b>changed</b>;' })).block.approval).toEqual({ status: 'draft' });
    expect((await prepareCodeBlock({ ...approved, reads: ['data.amount', 'data.ssn'] })).block.approval).toEqual({ status: 'draft' });
  });

  it('a plain formxCode script needs no compiling; an exported mount is compiled', async () => {
    const plain = await prepareCodeBlock({ type: 'formxCode', key: 'c', input: false, js: 'function mount(el) { el.textContent = "x"; }' });
    expect(plain.block.compiled).toBeUndefined();
    const mod = await prepareCodeBlock({ type: 'formxCode', key: 'c', input: false, js: 'export function mount(el) { el.textContent = "x"; }' });
    expect(mod.block.compiled!.js).toContain('exports.mount = mount');
  });
});

describe('code settings in the builder (Q12: only approvers approve)', () => {
  const form = (): FormSchema => ({ components: [react('export default function R({ amount }) { return <p>Paid {amount}</p>; }') as never] });
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    const frame = document.querySelector('.vb-canvas [data-key="receipt"][data-vb-id]') as HTMLElement;
    await user.click(within(frame).getAllByRole('button', { name: 'Edit Receipt' })[0]!);
    return screen.getByRole('dialog');
  };

  it('a user without approveCode sees the draft state and no Approve button; save compiles', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FormBuilder initialForm={form()} registry={registry} onChange={onChange} editOnAdd={false} />);
    const dlg = await open(user);
    expect(await within(dlg).findByText(/Draft: runs only in the builder preview/)).toBeTruthy();
    expect(within(dlg).queryByRole('button', { name: 'Approve this version' })).toBeNull();
    await user.click(within(dlg).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const saved = (onChange.mock.lastCall![0] as FormSchema).components[0] as CodeBlockSchema;
    expect(saved.compiled?.js).toContain('jsx');
    expect(saved.approval).toEqual({ status: 'draft' });
  });

  it('an approver approves this exact version; the saved block carries the approval', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FormBuilder initialForm={form()} registry={registry} onChange={onChange} editOnAdd={false} permissions={{ approveCode: true, user: 'admin@client.test' }} />);
    const dlg = await open(user);
    await user.click(await within(dlg).findByRole('button', { name: 'Approve this version' }));
    expect(await within(dlg).findByText(/Approved by admin@client.test/)).toBeTruthy();
    await user.click(within(dlg).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const saved = (onChange.mock.lastCall![0] as FormSchema).components[0] as CodeBlockSchema;
    expect(saved.approval).toMatchObject({ status: 'approved', by: 'admin@client.test', hash: codeHash(saved) });
  });

  it('code that does not compile is not saved', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<FormBuilder initialForm={{ components: [react('export default function ( {') as never] }} registry={registry} onChange={onChange} editOnAdd={false} />);
    const dlg = await open(user);
    await user.click(within(dlg).getByRole('button', { name: 'Save' }));
    expect(await within(dlg).findByText(/Not saved: the code does not compile/)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('without editCode the code is read-only and code blocks are not offered in the palette', async () => {
    const user = userEvent.setup();
    render(<FormBuilder initialForm={form()} registry={registry} editOnAdd={false} permissions={{ editCode: false }} />);
    expect(screen.queryAllByRole('button').some((b) => b.className.includes('vb-pal-item') && b.textContent?.endsWith('React block'))).toBe(false);
    const dlg = await open(user);
    expect((within(dlg).getByRole('textbox', { name: 'Component (JSX / TSX)' }) as HTMLTextAreaElement).readOnly).toBe(true);
  });
});
