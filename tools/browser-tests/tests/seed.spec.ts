import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from './page.js';

/**
 * Phase 2 gate: "seed schemas diff clean in the browser". The jsdom test (forms-react
 * seed-parity) checks the same thing without layout; this one runs in Chromium.
 */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../fixtures/seed');
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const cases = readdirSync(ROOT).filter((d) => existsSync(join(ROOT, d, 'formio-5.2.5.snapshot.json')));

const sortKeys = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k])])) : v;

for (const id of cases) {
  test(`seed ${id} matches Form.io 5.2.5 in Chromium`, async ({ formx }) => {
    const dir = join(ROOT, id);
    const form = read(join(dir, 'form.json'));
    const submission = existsSync(join(dir, 'submission.json')) ? read(join(dir, 'submission.json')) : undefined;
    const meta = existsSync(join(dir, 'case.json')) ? read(join(dir, 'case.json')) : {};
    const golden = read(join(dir, 'formio-5.2.5.snapshot.json')) as { data: unknown; visible: string[] };

    await formx.evaluate(([f, d]) => window.formx.render(f, d, { lazyMount: false }), [form, submission?.data] as const);
    for (const e of meta.edits ?? []) {
      await formx.evaluate(([p, v]) => window.formx.setValue(p, v), [e.path, e.value] as const);
    }
    await formx.evaluate(() => new Promise((r) => setTimeout(r, 50)));
    expect(sortKeys(await formx.evaluate(() => window.formx.data()))).toEqual(golden.data);
    for (const { path, onScreen } of await formx.evaluate(() => window.formx.inputs())) {
      expect(onScreen, `${path} should ${golden.visible.includes(path) ? '' : 'not '}be on screen`).toBe(golden.visible.includes(path));
    }
  });
}
