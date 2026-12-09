import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { defaultReactRegistry, Form, preloadComponents, preloadFormExtras, type FormHandle } from '../src/index.js';

beforeAll(async () => {
  await preloadComponents(defaultReactRegistry);
  await preloadFormExtras();
});
afterEach(cleanup);

const tf = (key: string, label: string, required = false) => ({ type: 'textfield', key, label, input: true, ...(required ? { validate: { required: true } } : {}) });

describe('tabs', () => {
  // Saved forms can carry two tabs with the same key; each tab must still show its own fields.
  const schema = (formx?: Record<string, unknown>): FormSchema => ({
    components: [
      {
        type: 'tabs',
        key: 'tabs',
        input: false,
        ...(formx ? { formx } : {}),
        components: [
          { key: 'tab2', label: 'Insured', components: [tf('insuredName', 'Insured name')] },
          { key: 'tab2', label: 'Loss', components: [tf('lossPlace', 'Place of loss', true), tf('lossCause', 'Cause', true)] },
          { key: 'tab3', label: 'Notes', components: [tf('notes', 'Notes')] },
        ],
      } as never,
    ],
  });

  it('each tab shows its own fields, even with duplicate tab keys; Home / End move between tabs', async () => {
    render(<Form schema={schema()} />);
    const panel = () => screen.getAllByRole('tabpanel').find((p) => !p.hidden)!;
    expect(within(panel()).getByLabelText('Insured name')).toBeTruthy();
    expect(within(panel()).queryByLabelText(/Place of loss/)).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('tab', { name: 'Loss' })));
    expect(within(panel()).getByLabelText(/Place of loss/)).toBeTruthy();
    expect(within(panel()).queryByLabelText('Insured name')).toBeNull();
    await act(async () => fireEvent.keyDown(screen.getByRole('tab', { name: 'Loss' }), { key: 'End' }));
    expect(screen.getByRole('tab', { name: 'Notes' }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Notes' }));
    await act(async () => fireEvent.keyDown(screen.getByRole('tab', { name: 'Notes' }), { key: 'Home' }));
    expect(screen.getByRole('tab', { name: 'Insured' }).getAttribute('aria-selected')).toBe('true');
  });

  it('after a failed submit: tabs show their error counts, the first field is opened and focused, Next / Previous step through', async () => {
    let handle: FormHandle | null = null;
    render(<Form schema={schema()} ref={(h) => { handle = h; }} />);
    expect(document.querySelector('.vf-err-badge')).toBeNull();
    await act(async () => void handle!.showErrors());
    const loss = screen.getByRole('tab', { name: /Loss/ });
    expect(loss.querySelector('.vf-err-badge')!.textContent).toBe('2');
    expect(loss.textContent).toBe('Loss2, 2 errors');
    // The first field with an error is in the Loss tab: opened and focused.
    expect(loss.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByLabelText(/Place of loss/));
    expect(screen.getByText('2 fields need attention')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Next problem' })));
    expect(document.activeElement).toBe(screen.getByLabelText(/Cause/));
    expect(screen.getByText('2 / 2')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Next problem' })));
    expect(document.activeElement).toBe(screen.getByLabelText(/Place of loss/));
    // From another tab, Previous comes back into Loss.
    await act(async () => fireEvent.click(screen.getByRole('tab', { name: /Insured/ })));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Previous problem' })));
    expect(loss.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByLabelText(/Cause/));
    fireEvent.change(screen.getByLabelText(/Place of loss/), { target: { value: 'Chennai' } });
    expect(loss.querySelector('.vf-err-badge')!.textContent).toBe('1');
  });

  it('Previous / Next buttons step through the tabs when switched on', async () => {
    render(<Form schema={schema({ tabs: { navigation: true } })} />);
    const visible = () => screen.getAllByRole('tabpanel').find((p) => !p.hidden)!;
    expect(within(visible()).queryByRole('button', { name: 'Previous' })).toBeNull();
    await act(async () => fireEvent.click(within(visible()).getByRole('button', { name: 'Next' })));
    expect(screen.getByRole('tab', { name: 'Loss' }).getAttribute('aria-selected')).toBe('true');
    await act(async () => fireEvent.click(within(visible()).getByRole('button', { name: 'Previous' })));
    expect(screen.getByRole('tab', { name: 'Insured' }).getAttribute('aria-selected')).toBe('true');
  });

  it('a collapsed panel with the first error opens, and its header counts the errors', async () => {
    let handle: FormHandle | null = null;
    render(<Form schema={{ components: [{ type: 'panel', key: 'p', title: 'More', input: false, collapsible: true, collapsed: true, components: [tf('ref', 'Reference', true)] }] }} ref={(h) => { handle = h; }} />);
    expect(screen.getByRole('button', { name: 'More' }).getAttribute('aria-expanded')).toBe('false');
    await act(async () => void handle!.showErrors());
    const header = screen.getByRole('button', { name: /^More/ });
    expect(header.querySelector('.vf-err-badge')!.textContent).toBe('1');
    expect(header.textContent).toBe('More1, 1 error');
    expect(header.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(screen.getByLabelText(/Reference/));
  });
});

describe('compact field errors (default) and the classic style', () => {
  const one = (extra: Record<string, unknown> = {}): FormSchema => ({ ...extra, components: [tf('ref', 'Reference', true), tf('name', 'Name', true)] });

  it('an invalid field keeps its height: short message on the label line, full message in a callout linked to the input', async () => {
    let handle: FormHandle | null = null;
    render(<Form schema={one()} ref={(h) => { handle = h; }} />);
    const field = screen.getByLabelText(/Reference/).closest('.vf-field')!;
    const childrenBefore = field.children.length;
    await act(async () => void handle!.showErrors());
    expect(field.children.length).toBe(childrenBefore);
    expect(field.querySelector('.vf-label-line .vf-err-hint')!.textContent).toBe('Required');
    const callout = field.querySelector('.vf-control > .vf-err-callout')!;
    expect(callout.textContent).toBe('Reference is required');
    expect(screen.getByLabelText(/Reference/).getAttribute('aria-describedby')).toContain(callout.id);
    // The list of all errors is folded away until asked for.
    const list = document.querySelector('.vf-issues ul') as HTMLElement;
    expect(list.hidden).toBe(true);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Show all' })));
    expect(list.hidden).toBe(false);
    expect(within(list).getAllByRole('link').map((a) => a.textContent)).toEqual(['Reference is required', 'Name is required']);
  });

  it('fieldErrors style "inline" keeps Form.io messages under the field', async () => {
    let handle: FormHandle | null = null;
    render(<Form schema={one({ formx: { features: { form: { fieldErrors: { style: 'inline' } } } } })} ref={(h) => { handle = h; }} />);
    await act(async () => void handle!.showErrors());
    const field = screen.getByLabelText(/Reference/).closest('.vf-field')!;
    expect(field.querySelector('.vf-err-hint')).toBeNull();
    expect(field.querySelector(':scope > .vf-errors:not(.vf-err-callout)')!.textContent).toBe('Reference is required');
  });

  it('the character count sits on the label line as "used/max" and tells screen readers near the limit', () => {
    render(<Form schema={{ components: [{ type: 'textfield', key: 'code', label: 'Code', input: true, validate: { maxLength: 10 }, formx: { features: { charCount: true } } }] }} data={{ code: 'ABCDEFGHI' }} />);
    const count = document.querySelector('.vf-label-line > .vf-char-count')!;
    expect(count.className).toContain('vf-count-near');
    expect(count.textContent).toBe('9/101 character remaining');
    expect(screen.getByLabelText(/Code/).getAttribute('maxlength')).toBe('10');
  });
});

describe('custom CSS is scoped to the form', () => {
  const styles = () => [...document.querySelectorAll('style')].map((s) => s.textContent ?? '').filter((t) => t.includes('formx-scope-'));

  it('form CSS (formx.css) and <style> in an HTML element only match inside the form', () => {
    const { container } = render(
      <Form
        schema={{
          formx: { css: 'body { font-size: 13px } .btn, h3 { color: red } @import url(x.css);' },
          components: [{ type: 'htmlelement', key: 'h', input: false, tag: 'div', content: '<style>.panel-first { background: #eef }</style><p>Hello</p>' } as never],
        }}
      />,
    );
    const form = container.querySelector('form')!;
    const scope = [...form.classList].find((c) => c.startsWith('formx-scope-'))!;
    expect(scope).toBeTruthy();
    const css = styles().join('\n');
    expect(css).toContain(`.${scope} { font-size: 13px }`);
    expect(css).toContain(`.${scope} .btn, .${scope} h3 { color: red }`);
    expect(css).toContain(`.${scope} .panel-first { background: #eef }`);
    expect(css).not.toContain('@import');
    // The HTML keeps its content, without the raw <style>.
    expect(screen.getByText('Hello')).toBeTruthy();
    expect(form.querySelector('.vf-html')!.innerHTML).not.toMatch(/<style>\.panel-first/);
  });

  it('two forms on one page get different scopes', () => {
    const { container } = render(
      <>
        <Form schema={{ formx: { css: '.x { color: red }' }, components: [] }} />
        <Form schema={{ formx: { css: '.x { color: blue }' }, components: [] }} />
      </>,
    );
    const scopes = [...container.querySelectorAll('form')].map((f) => [...f.classList].find((c) => c.startsWith('formx-scope-')));
    expect(new Set(scopes).size).toBe(2);
  });
});

describe('Form.io stylesheet element (htmlelement, tag "style")', () => {
  // As teams build it in Form.io: an HTML element whose content is the CSS.
  const sheet = { label: 'HTML', tag: 'style', attrs: [{ attr: '', value: '' }], content: '.panel-style .col-form-label{\n    color: #000000c7;\n    font-weight: 550;\n}\n.hide{\n  opacity: 0.01 !important;\n}\n.risk-select-drop-height .form-control { border-radius: 7px !important; }', refreshOnChange: false, key: 'html', type: 'htmlelement', input: false, tableView: false };

  it('becomes a scoped <style> that shows nothing and takes no place in the layout', () => {
    const { container } = render(
      <Form schema={{ components: [{ type: 'panel', key: 'p', title: 'Claim', input: false, customClass: 'panel-style', components: [sheet as never, tf('claimNo', 'Claim No'), { type: 'checkbox', key: 'ok', label: 'Agreed', input: true } as never] }] }} />,
    );
    const form = container.querySelector('form')!;
    const scope = [...form.classList].find((c) => c.startsWith('formx-scope-'))!;
    const style = form.querySelector('style[data-vf-css="html"]')!;
    expect(style.textContent).toContain(`.${scope} .panel-style .col-form-label {`);
    expect(style.textContent).toContain(`.${scope} .hide {`);
    // Nothing else is rendered for it: no text, no box.
    expect(form.querySelector('.vf-html')).toBeNull();
    expect(style.parentElement!.classList.contains('vf-panel-body')).toBe(true);
    // The Form.io class names the CSS targets are on the labels.
    expect(screen.getByText('Claim No').className).toContain('col-form-label');
    expect(screen.getByText('Agreed').closest('label')!.className).toContain('form-check-label');
  });
});
