import AxeBuilder from '@axe-core/playwright';
import type { CodeBlockSchema } from '@formx/forms-core';
import { approveCodeBlock, prepareCodeBlock } from '../../../packages/forms-builder/src/code-compile.js';
import { expect, test } from './page.js';

/**
 * Phase 4 gate, pages half (spec section 18): the payment-done page of 15.8 runs end to end in
 * the iframe sandbox; an unapproved code hash is refused outside preview. Plus the acceptance
 * checks of section 18 for code blocks: a block cannot read cookies, the parent DOM or data
 * outside its reads; a write outside its writes is refused and logged; a block that throws
 * shows its fallback; reduced motion turns effects into instant ones.
 */

const RECEIPT = `import { motion } from 'motion';
export default function Receipt({ amount, currency, txnId, emit }) {
  return (
    <motion.div className="receipt" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
      <h2>Paid {currency} {amount}</h2>
      <p>Ref {txnId}</p>
      <button onClick={() => emit('download', { txnId })}>Download receipt</button>
    </motion.div>
  );
}`;

const receiptBlock = (): CodeBlockSchema => ({
  type: 'formxReact',
  key: 'receipt',
  label: 'Receipt',
  input: false,
  source: RECEIPT,
  css: '.receipt { border-radius: 16px; padding: 24px; background: #f4f8ff; font-family: system-ui; } h2 { margin: 0 0 4px; }',
  props: { amount: { bind: 'page.payment.amount' }, currency: { bind: 'page.payment.currency' }, txnId: { bind: 'data.txnId' } },
  reads: ['page.payment', 'data.txnId'],
  writes: [],
  emits: ['download'],
  sandbox: 'iframe',
});

const state = (s: string) => ({ '==': [{ var: 'page.state' }, s] });

/** The payment-done page (15.8), built from blocks: data source, animations, panels, actions. */
function paymentPage(receipt: CodeBlockSchema) {
  return {
    display: 'page',
    components: [
      {
        type: 'formxDataSource', key: 'paymentStatus', input: false,
        formx: {
          source: {
            request: { method: 'GET', url: '/api/payments/{{ data.txnId }}/status', into: 'page.payment' },
            every: 1, until: "{{ page.payment.status !== 'PENDING' }}", maxSeconds: 90,
            after: [
              { type: 'when', if: "{{ page.payment.status === 'SUCCESS' }}", then: [{ type: 'set', path: 'page.state', value: 'success' }, { type: 'event', name: 'payment.completed', payload: '{{ data.txnId }}' }] },
              { type: 'when', if: "{{ page.payment.status === 'FAILED' }}", then: [{ type: 'set', path: 'page.state', value: 'failed' }] },
            ],
            onTimeout: [{ type: 'set', path: 'page.state', value: 'failed' }],
          },
        },
      },
      {
        type: 'panel', key: 'processing', title: 'Payment', input: false,
        conditional: { json: { or: [{ '!': { var: 'page.state' } }, state('processing')] } },
        components: [
          { type: 'formxAnimation', key: 'ring', input: false, formx: { animation: { preset: 'progressRing', label: 'Confirming your payment…' } } },
        ],
      },
      {
        type: 'panel', key: 'success', title: 'Payment received', input: false,
        conditional: { json: state('success') },
        formx: { motion: { enter: { preset: 'scaleIn' } } },
        components: [
          { type: 'formxAnimation', key: 'done', input: false, formx: { animation: { preset: 'checkmarkDraw', label: 'Payment received' } } },
          { type: 'formxAnimation', key: 'confetti', input: false, formx: { animation: { preset: 'confetti' } } },
          { type: 'formxAnimation', key: 'amount', input: false, formx: { animation: { preset: 'countUp', value: '{{ page.payment.amount }}', currency: 'INR' } } },
          receipt,
          { type: 'button', key: 'back', label: 'Back to policy', input: false, action: 'actions', formx: { actions: [{ type: 'event', name: 'backToPolicy' }] } },
        ],
      },
      {
        type: 'panel', key: 'failed', title: 'Payment not confirmed', input: false,
        conditional: { json: state('failed') },
        formx: { motion: { enter: { preset: 'shake' } } },
        components: [
          { type: 'htmlelement', key: 'reason', input: false, tag: 'p', content: "We could not confirm the payment. {{ page.payment.reason || 'It took too long.' }}" },
          { type: 'button', key: 'retry', label: 'Retry payment', input: false, action: 'actions', formx: { actions: [{ type: 'set', path: 'page.state', value: 'processing' }, { type: 'event', name: 'source:paymentStatus' }] } },
        ],
      },
    ],
  };
}

const CODE = { enabled: true, runtimeUrl: '/sandbox-runtime.js' };

test('payment-done page (15.8): polls, moves to success, the approved React receipt runs in the sandbox', async ({ formx }) => {
  let calls = 0;
  await formx.route('**/api/payments/T-1001/status', (route) => {
    calls++;
    const body = calls < 3 ? { status: 'PENDING' } : { status: 'SUCCESS', amount: 1250, currency: 'INR' };
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
  });
  const receipt = await approveCodeBlock((await prepareCodeBlock(receiptBlock())).block, 'admin@client.test');
  await formx.evaluate(([s, o]) => window.formx.render(s as never, { txnId: 'T-1001' }, { code: o }), [paymentPage(receipt), CODE] as const);
  await formx.evaluate(() => window.formx.listen('payment.completed', 'download'));
  await expect(formx.getByText('Confirming your payment…')).toBeVisible();
  await expect(formx.getByRole('progressbar')).toBeVisible();

  // Pending twice, then success: the receipt card renders inside its sandboxed frame.
  const frame = formx.frameLocator('iframe[title="Receipt"]');
  await expect(frame.getByRole('heading', { name: 'Paid INR 1250' })).toBeVisible({ timeout: 10_000 });
  await expect(frame.getByText('Ref T-1001')).toBeVisible();
  await expect(formx.getByText('Payment received', { exact: true }).last()).toBeVisible();
  await expect(formx.getByText('Confirming your payment…')).toHaveCount(0);
  expect(await formx.locator('iframe[title="Receipt"]').getAttribute('sandbox')).toBe('allow-scripts');
  expect(calls).toBe(3); // polling stopped at the "until" condition
  await formx.waitForTimeout(1500);
  expect(calls).toBe(3);

  // The block's event reaches the app; the page's own event was sent once.
  await frame.getByRole('button', { name: 'Download receipt' }).click();
  await expect.poll(() => formx.evaluate(() => window.formx.log.map((e) => e.name))).toEqual(['payment.completed', 'download']);
  const log = await formx.evaluate(() => window.formx.log);
  expect(log[1]!.payload).toMatchObject({ payload: { txnId: 'T-1001' } });

  const axe = await new AxeBuilder({ page: formx }).withTags(['wcag2a', 'wcag2aa']).include('#root').analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});

test('payment-done page: a failure shows the reason and Retry runs the source again', async ({ formx }) => {
  let calls = 0;
  await formx.route('**/api/payments/T-2/status', (route) => {
    calls++;
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(calls === 1 ? { status: 'FAILED', reason: 'The bank declined it.' } : { status: 'SUCCESS', amount: 10, currency: 'INR' }) });
  });
  const receipt = await approveCodeBlock((await prepareCodeBlock(receiptBlock())).block, 'admin@client.test');
  await formx.evaluate(([s, o]) => window.formx.render(s as never, { txnId: 'T-2' }, { code: o }), [paymentPage(receipt), CODE] as const);
  await expect(formx.getByText('We could not confirm the payment. The bank declined it.')).toBeVisible({ timeout: 10_000 });
  await formx.getByRole('button', { name: 'Retry payment' }).click();
  await expect(formx.frameLocator('iframe[title="Receipt"]').getByRole('heading', { name: 'Paid INR 10' })).toBeVisible({ timeout: 10_000 });
});

test('an unapproved or changed code hash is refused outside preview, and runs (marked) in preview', async ({ formx }) => {
  await formx.route('**/api/payments/T-3/status', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 'SUCCESS', amount: 5, currency: 'INR' }) }));
  const approved = await approveCodeBlock((await prepareCodeBlock(receiptBlock())).block, 'admin@client.test');
  // Someone edits the JSON after approval: the compiled code no longer matches the approved hash.
  const tampered = { ...approved, compiled: { ...approved.compiled!, js: approved.compiled!.js.replace('Paid ', 'Send money to ') } };
  await formx.evaluate(([s, o]) => window.formx.render(s as never, { txnId: 'T-3' }, { code: o }), [paymentPage(tampered), CODE] as const);
  await expect(formx.getByText('This block changed after it was approved; it needs approval again.')).toBeVisible({ timeout: 10_000 });
  await expect(formx.locator('iframe')).toHaveCount(0);
  await expect(formx.getByText('Payment received', { exact: true }).last()).toBeVisible(); // the rest of the page works

  const draft = (await prepareCodeBlock(receiptBlock())).block;
  await formx.evaluate(([s, o]) => window.formx.render(s as never, { txnId: 'T-3' }, { code: o }), [paymentPage(draft), CODE] as const);
  await expect(formx.getByText('This block is waiting for approval.')).toBeVisible({ timeout: 10_000 });
  await formx.evaluate(([s, o]) => window.formx.render(s as never, { txnId: 'T-3' }, { code: { ...o, preview: true } }), [paymentPage(draft), CODE] as const);
  await expect(formx.getByText('Preview · not approved')).toBeVisible({ timeout: 10_000 });
  await expect(formx.frameLocator('iframe[title="Receipt"]').getByRole('heading', { name: 'Paid INR 5' })).toBeVisible();
});

test('sandbox: no cookies, parent DOM, storage, network or top navigation; only declared data; writes checked', async ({ formx }) => {
  await formx.evaluate(() => {
    document.cookie = 'session=top-secret';
  });
  const js = `function mount(el, ctx) {
    const out = {};
    const tryIt = (name, fn) => { try { out[name] = 'open: ' + String(fn()); } catch (e) { out[name] = 'blocked'; } };
    tryIt('cookie', () => document.cookie);
    tryIt('parentDom', () => window.parent.document.body.innerHTML.length);
    tryIt('topLocation', () => window.top.location.href);
    tryIt('storage', () => localStorage.getItem('x'));
    out.seesSsn = String(ctx.data.ssn);
    out.seesName = String(ctx.data.name);
    const done = (net) => { out.network = net; ctx.setValue('data.result', JSON.stringify(out)); ctx.setValue('data.ssn', 'stolen'); };
    fetch('/api/anything').then(() => done('open'), () => done('blocked'));
    try { window.top.location.href = 'https://evil.example/'; } catch (e) {}
  }`;
  const block: CodeBlockSchema = { type: 'formxCode', key: 'probe', label: 'Probe', input: false, html: '<p>probe</p>', js, reads: ['data.name'], writes: ['data.result'], emits: [], sandbox: 'iframe' };
  const approved = await approveCodeBlock(block, 'admin@client.test');
  const warnings: string[] = [];
  formx.on('console', (m) => m.type() === 'warning' && warnings.push(m.text()));
  const form = { components: [{ type: 'textfield', key: 'name', label: 'Name', input: true }, { type: 'textfield', key: 'ssn', label: 'SSN', input: true }, { type: 'textfield', key: 'result', label: 'Result', input: true }, approved] };
  await formx.evaluate(([s]) => window.formx.render(s as never, { name: 'Asha', ssn: '999-00-1234' }, { code: { enabled: true } }), [form] as const);
  await expect.poll(() => formx.evaluate(() => String(window.formx.data().result ?? '')), { timeout: 10_000 }).toContain('network');
  const result = JSON.parse(await formx.evaluate(() => String(window.formx.data().result))) as Record<string, string>;
  expect(result).toEqual({ cookie: 'blocked', parentDom: 'blocked', topLocation: 'blocked', storage: 'blocked', seesSsn: 'undefined', seesName: 'Asha', network: 'blocked' });
  expect(await formx.evaluate(() => window.formx.data().ssn)).toBe('999-00-1234');
  expect(warnings.some((w) => w.includes('tried to write outside its writes list'))).toBe(true);
  expect(formx.url()).toBe('http://formx.test/');
});

test('a block that throws shows its fallback; the rest of the page works', async ({ formx }) => {
  const block: CodeBlockSchema = { type: 'formxCode', key: 'bad', label: 'Bad', input: false, html: '', js: 'function mount() { throw new Error("broken block"); }', sandbox: 'iframe' };
  const form = { components: [block, { type: 'textfield', key: 'after', label: 'After', input: true }] };
  await formx.evaluate(([s]) => window.formx.render(s as never, {}, { code: { enabled: true, preview: true } }), [form] as const);
  await expect(formx.getByText(/This block stopped with an error: .*broken block/)).toBeVisible({ timeout: 10_000 });
  await formx.getByLabel('After').fill('still works');
  await expect(formx.getByLabel('After')).toHaveValue('still works');
});

test('motion: effects play normally; with reduced motion they are instant and confetti does not fall', async ({ formx }) => {
  const page = { components: [{ type: 'formxAnimation', key: 'c', input: false, formx: { animation: { preset: 'confetti' } } }, { type: 'textfield', key: 'x', label: 'X', input: true, formx: { motion: { enter: { preset: 'fadeUp', durationMs: 400 } } } }] };
  await formx.emulateMedia({ reducedMotion: 'no-preference' });
  await formx.evaluate(([s]) => window.formx.render(s as never), [page] as const);
  expect(await formx.locator('.vp-anim-confetti i').count()).toBeGreaterThan(10);
  const normal = await formx.locator('.vf-motion').evaluate((el) => el.getAnimations().map((a) => (a.effect as KeyframeEffect).getTiming().duration));
  expect(normal).toEqual([400]);

  await formx.emulateMedia({ reducedMotion: 'reduce' });
  await formx.evaluate(([s]) => window.formx.render(s as never), [page] as const);
  expect(await formx.locator('.vp-anim-confetti i').count()).toBe(0);
  const reduced = await formx.locator('.vf-motion').evaluate((el) => el.getAnimations().map((a) => (a.effect as KeyframeEffect).getTiming().duration));
  expect(reduced.every((d) => Number(d) <= 1)).toBe(true);
});
