import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { Form, type FormHandle } from '../src/index.js';

/**
 * Phase 2 gate (spec section 18): seed schemas diff clean in the browser. Each fixture is
 * rendered by <Form>, the case's edits are applied as user edits, and the result is compared
 * with the stock Form.io golden: the same data, and exactly the golden's visible inputs on
 * screen (hidden ones absent from the DOM).
 */
const ROOT = resolve(__dirname, '../../../fixtures/seed');
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

interface Golden {
  data: Record<string, unknown>;
  visible: string[];
}

const cases = readdirSync(ROOT).filter((d) => existsSync(join(ROOT, d, 'formio-5.2.5.snapshot.json')));

const sortKeys = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k])])) : v;

afterEach(cleanup);

describe('seed schemas render and behave like Form.io 5.2.5', () => {
  for (const id of cases) {
    it(id, async () => {
      const dir = join(ROOT, id);
      const form = read(join(dir, 'form.json')) as FormSchema;
      const submission = existsSync(join(dir, 'submission.json')) ? read(join(dir, 'submission.json')) : undefined;
      const meta = existsSync(join(dir, 'case.json')) ? read(join(dir, 'case.json')) : {};
      const golden = read(join(dir, 'formio-5.2.5.snapshot.json')) as Golden;
      let handle: FormHandle | null = null;
      // Form.io puts inactive-tab / collapsed-panel fields in the page; lazyMount: false matches that.
      const { container } = render(<Form schema={form} options={{ lazyMount: false }} {...(submission ? { data: submission.data } : {})} ref={(h) => { handle = h; }} />);
      expect(handle).not.toBeNull();
      for (const e of meta.edits ?? []) {
        await act(async () => handle!.engine.setValue(e.path, e.value, { userEdit: true }));
      }
      expect(sortKeys(handle!.engine.getData())).toEqual(golden.data);

      // Every visible input in the golden is on screen; inputs Form.io hides are not.
      const onScreen = new Set(Array.from(container.querySelectorAll<HTMLElement>('[data-path]')).map((el) => el.dataset.path!));
      const tree = handle!.engine.getTree();
      // Saved editgrid rows show a summary, not inputs (Form.io row templates do the same).
      const inEditGrid = (n: (typeof tree.all)[number]) => {
        for (let p = n.parent; p; p = p.parent) if (p.type === 'editgrid') return true;
        return false;
      };
      const inputPaths = tree.all.filter((n) => n.pathStr && n.kind === 'input' && n.type !== 'hidden' && n.type !== 'button' && !inEditGrid(n)).map((n) => n.pathStr);
      for (const p of inputPaths) {
        expect(onScreen.has(p), `${p} should ${golden.visible.includes(p) ? '' : 'not '}be on screen`).toBe(golden.visible.includes(p));
      }
    });
  }
});
