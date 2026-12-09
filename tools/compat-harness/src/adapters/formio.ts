import '../network.js';
import { installDom } from '../dom.js';
import { normalizeSnapshot } from '../normalize.js';
import type { EngineAdapter, EngineRunResult, HarnessCase, SnapshotError } from '../types.js';

/**
 * Drives stock @formio/js 5.2.5 (the baseline being replaced, spec section 1) under jsdom.
 *
 * The run is: createForm → setSubmission → settle → apply edits (each followed by a
 * settle) → checkValidity as at submit time → collect data, errors, visible set.
 */

// Minimal structural types for the parts of Form.io the harness touches.
interface FormioComponent {
  key: string;
  path?: string;
  paths?: { fullPath?: string };
  type: string;
  visible: boolean;
  component: { input?: boolean };
  setValue(value: unknown, flags?: Record<string, unknown>): boolean;
}
interface FormioError {
  message: string;
  ruleName?: string;
  formattedKeyOrPath?: string;
  context?: { path?: string; validator?: string };
}
interface FormioForm {
  submission: { data: unknown };
  submissionReady: Promise<unknown>;
  ready: Promise<unknown>;
  errors: FormioError[];
  setSubmission(sub: unknown): Promise<unknown>;
  checkValidity(data: unknown, dirty: boolean, row: unknown, silent: boolean): boolean;
  everyComponent(fn: (c: FormioComponent) => void): void;
  getComponent(path: string): FormioComponent | undefined;
  destroy(all?: boolean): void;
}
interface FormioStatic {
  createForm(el: HTMLElement, schema: unknown, options: unknown): Promise<FormioForm>;
}

export const FORMIO_VERSION = '5.2.5';

let formioPromise: Promise<FormioStatic> | undefined;

async function loadFormio(): Promise<FormioStatic> {
  installDom();
  formioPromise ??= import('@formio/js').then((mod) => {
    const m = mod as unknown as { Formio?: FormioStatic; default?: { Formio?: FormioStatic } };
    const formio = m.Formio ?? m.default?.Formio;
    if (!formio) throw new Error('@formio/js did not export Formio');
    return formio;
  });
  return formioPromise;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Form.io and its widgets throw from timers and promise callbacks. Those errors
 * would kill the process; instead they are collected and fail the current case.
 */
const asyncErrors: string[] = [];
let trapInstalled = false;
function installAsyncErrorTrap(): void {
  if (trapInstalled) return;
  trapInstalled = true;
  const record = (err: unknown) => asyncErrors.push(err instanceof Error ? err.stack ?? err.message : String(err));
  process.on('uncaughtException', record);
  process.on('unhandledRejection', record);
}

/**
 * Waits until submission.data and the visible set both stop changing. Form.io
 * debounces change cycles (triggerChange, conditional redraws), so visibility can
 * settle after the data does, and a single await is not enough.
 */
async function settle(form: FormioForm, { intervalMs = 50, stableSamples = 8, maxMs = 10000 } = {}): Promise<void> {
  await form.ready;
  const start = Date.now();
  let last = '';
  let stable = 0;
  while (Date.now() - start < maxMs) {
    await sleep(intervalMs);
    const now = JSON.stringify(form.submission.data) + '\u0000' + collectVisible(form).join(',');
    stable = now === last ? stable + 1 : 0;
    last = now;
    if (stable >= stableSamples) return;
  }
  throw new Error(`Form.io did not settle within ${maxMs} ms`);
}

function collectErrors(form: FormioForm): SnapshotError[] {
  return (form.errors ?? []).map((e) => ({
    path: e.context?.path ?? e.formattedKeyOrPath ?? '',
    ruleName: e.ruleName ?? e.context?.validator ?? '',
    message: e.message,
  }));
}

function collectVisible(form: FormioForm): string[] {
  const out: string[] = [];
  form.everyComponent((c) => {
    if (!c.visible) return;
    // Layout components (panel, columns, tabs…) have an empty data path in Form.io 5;
    // they are recorded by full layout path so a hidden panel still shows as a diff.
    out.push(c.path ? c.path : `layout:${c.paths?.fullPath ?? c.key}`);
  });
  return out;
}

export function createFormioAdapter(): EngineAdapter {
  return {
    name: `formio-${FORMIO_VERSION}`,
    async run(testCase: HarnessCase): Promise<EngineRunResult> {
      const started = Date.now();
      const engine = this.name;
      let form: FormioForm | undefined;
      installAsyncErrorTrap();
      asyncErrors.length = 0;
      try {
        const Formio = await loadFormio();
        const el = document.createElement('div');
        document.body.appendChild(el);
        const { mode: _formxOnly, ...options } = testCase.options;
        form = await Formio.createForm(el, structuredClone(testCase.form), { noAlerts: true, ...options });
        if (testCase.submission) {
          await form.setSubmission(structuredClone(testCase.submission));
          await form.submissionReady;
        }
        await settle(form);

        for (const edit of testCase.edits) {
          const comp = form.getComponent(edit.path);
          if (!comp) throw new Error(`Edit target not found: ${edit.path}`);
          comp.setValue(structuredClone(edit.value), { modified: true });
          await settle(form);
        }

        // Errors as they would be at submit time: every component treated as dirty.
        form.checkValidity(null, true, null, false);
        if (asyncErrors.length) throw new Error(`Form.io threw asynchronously:\n${asyncErrors.join('\n')}`);
        const snapshot = normalizeSnapshot({
          data: form.submission.data,
          errors: collectErrors(form),
          visible: collectVisible(form),
        });
        return { engine, status: 'ok', snapshot, durationMs: Date.now() - started };
      } catch (err) {
        return { engine, status: 'error', error: err instanceof Error ? err.stack ?? err.message : String(err), durationMs: Date.now() - started };
      } finally {
        try {
          form?.destroy(true);
        } catch {
          // A failed destroy must not hide the run result.
        }
        document.body.innerHTML = '';
      }
    },
  };
}
