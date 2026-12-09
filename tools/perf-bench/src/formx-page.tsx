/**
 * The page the FormX benchmark runs in (bundled by formx.ts with React's production build).
 * Every measurement starts on the page's own clock and stops after the browser has painted
 * the result: a timer callback after the next animation frame.
 */
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { FormSchema } from '@formx/forms-core';
import { createDefaultRegistry, Form, loadFormLibs, preloadComponents, preloadSchemaFeatures, type FormHandle } from '@formx/forms-react';
import { registerDataSheet } from '@formx/forms-grid';

const registry = createDefaultRegistry();
registerDataSheet(registry);

let root: Root | null = null;
let handle: FormHandle | null = null;
let changes = 0;

/** Resolves after the next paint. */
const painted = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));

/** Waits (frame by frame) until `ok()` holds, then for the paint. -1 after `timeoutMs`. */
async function until(t0: number, ok: () => boolean, timeoutMs: number): Promise<number> {
  while (!ok()) {
    if (performance.now() - t0 > timeoutMs) return -1;
    await new Promise((r) => requestAnimationFrame(r));
  }
  await painted();
  return performance.now() - t0;
}

const total = () => handle?.engine.getValue('total');

const api = {
  /** Loads on-demand code (lodash for `_.sumBy`, grid chunks) before any timing, like the Form.io bundle is. */
  async prepare(): Promise<void> {
    await Promise.all([loadFormLibs(), preloadComponents(registry), preloadSchemaFeatures()]);
  },
  /** Renders the form; done when the total is right and the grid's rows are on screen. */
  async render(schema: FormSchema, data: Record<string, unknown>, expected: number, timeoutMs: number): Promise<number> {
    root?.unmount();
    handle = null;
    changes = 0;
    document.getElementById('form')!.innerHTML = '';
    const t0 = performance.now();
    root = createRoot(document.getElementById('form')!);
    flushSync(() =>
      root!.render(
        <Form
          schema={schema}
          registry={registry}
          data={data}
          onChange={() => changes++}
          ref={(h) => {
            handle = h;
          }}
        />,
      ),
    );
    return until(t0, () => total() === expected && !!document.querySelector('[role="grid"] [role="row"] input, [role="grid"] [role="gridcell"], table input'), timeoutMs);
  },
  /** A user edit of one cell; done when the footer total shows the new sum. */
  async edit(path: string, value: unknown, expected: number, timeoutMs: number): Promise<{ ms: number; changes: number }> {
    changes = 0;
    const t0 = performance.now();
    handle!.engine.setValue(path, value, { userEdit: true });
    const ms = await until(t0, () => total() === expected, timeoutMs);
    return { ms, changes };
  },
  /** Types into the grid's search box; done when the row count shows the filtered result. */
  async search(text: string, timeoutMs: number): Promise<{ ms: number; status: string }> {
    const box = document.querySelector<HTMLInputElement>('input[type="search"], [role="searchbox"]')!;
    const status = () => document.querySelector('.vf-sheet-status, .vf-sheet-muted[aria-live="polite"]')?.textContent ?? '';
    const before = status();
    const t0 = performance.now();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(box, text);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    const ms = await until(t0, () => status() !== before, timeoutMs);
    return { ms, status: status() };
  },
  /** Rows in the DOM (virtualised grids keep only the visible window). */
  domRows: () => document.querySelectorAll('[role="row"], tr').length,
};

declare global {
  interface Window {
    bench: typeof api;
  }
}
window.bench = api;
document.body.dataset.ready = 'true';
