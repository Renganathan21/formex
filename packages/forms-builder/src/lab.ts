/**
 * The builder's test lab, headless part (spec section 10, "Live preview and test lab"): saved
 * scenarios (named data sets with API mocks) and behaviour tests (a scenario's data, steps, and
 * expectations) that run in the core engine in milliseconds. They are builder metadata, kept
 * beside the form and never inside the published schema.
 */
import { createFormEngine, deepEqual, formatPath, getIn, parsePath, type ComponentSchema, type FormEngine, type FormSchema, type RenderMode } from '@formx/forms-core';
import { GRIDS, walk, type WalkEntry } from './model.js';
import type { LabMock } from './preview-fetch.js';

export { findMock, previewFetch, type LabMock, type PreviewCall } from './preview-fetch.js';


export interface LabScenario {
  id: string;
  name: string;
  data: Record<string, unknown>;
  mode?: RenderMode;
  mocks?: LabMock[];
}

export type LabStep =
  | { do: 'set'; path: string; value: unknown }
  | { do: 'addRow'; path: string; row?: Record<string, unknown> }
  | { do: 'removeRow'; path: string; index: number }
  | { do: 'mode'; mode: RenderMode };

export type LabCheck = 'equals' | 'visible' | 'hidden' | 'required' | 'optional' | 'disabled' | 'enabled' | 'error' | 'valid';

export type LabExpectation = { path: string; is: LabCheck; value?: unknown } | { is: 'payload'; value: unknown };

export interface LabTest {
  id: string;
  name: string;
  /** Scenario the data comes from; none = an empty form. */
  scenario?: string;
  steps: LabStep[];
  expect: LabExpectation[];
}

/** Everything the lab keeps for a form. */
export interface BuilderLab {
  scenarios: LabScenario[];
  tests: LabTest[];
}

export interface LabResult {
  id: string;
  name: string;
  pass: boolean;
  /** One line per failed expectation (or the error that stopped the test). */
  failures: string[];
  ms: number;
}

export const EMPTY_LAB: BuilderLab = { scenarios: [], tests: [] };

const show = (v: unknown) => (v === undefined ? 'nothing' : JSON.stringify(v));

/** Describes one expectation in words, for the lab list and failure messages. */
export function describeExpectation(e: LabExpectation): string {
  if (e.is === 'payload') return 'the submitted data equals the expected payload';
  if (e.is === 'equals') return `${e.path} equals ${show(e.value)}`;
  if (e.is === 'error') return `${e.path} has an error${e.value ? ` "${String(e.value)}"` : ''}`;
  if (e.is === 'valid') return `${e.path} has no error`;
  return `${e.path} is ${e.is}`;
}

export function describeStep(s: LabStep): string {
  if (s.do === 'set') return `set ${s.path} to ${show(s.value)}`;
  if (s.do === 'addRow') return `add a row to ${s.path}`;
  if (s.do === 'removeRow') return `remove row ${s.index + 1} of ${s.path}`;
  return `switch to ${s.mode} mode`;
}

/** Runs one test against the form in the headless engine. */
export function runLabTest(form: FormSchema, test: LabTest, scenarios: LabScenario[] = []): LabResult {
  const t0 = performance.now();
  const failures: string[] = [];
  try {
    const sc = test.scenario ? scenarios.find((s) => s.id === test.scenario) : undefined;
    if (test.scenario && !sc) throw new Error(`scenario "${test.scenario}" no longer exists`);
    let mode: RenderMode = sc?.mode ?? 'create';
    const make = (data: Record<string, unknown>) => createFormEngine(form, { data: structuredClone(data), mode, onExpressionError: () => undefined });
    let engine: FormEngine = make(sc?.data ?? {});
    for (const step of test.steps) {
      if (step.do === 'set') engine.setValue(step.path, structuredClone(step.value), { userEdit: true });
      else if (step.do === 'addRow') engine.addRow(step.path, step.row ? structuredClone(step.row) : undefined);
      else if (step.do === 'removeRow') engine.removeRow(step.path, step.index);
      else if (step.do === 'mode') {
        mode = step.mode;
        engine = make(engine.getData());
      }
    }
    const needsErrors = test.expect.some((e) => e.is === 'error' || e.is === 'valid');
    const errors = needsErrors ? engine.validate({ all: true }) : [];
    for (const e of test.expect) {
      if (e.is === 'payload') {
        const payload = engine.submit().submission.data;
        if (!deepEqual(payload, e.value)) failures.push(`the submitted data is ${show(payload)}`);
        continue;
      }
      const field = engine.getField(e.path);
      if (!field && e.is !== 'equals') {
        failures.push(`${e.path}: no such field`);
        continue;
      }
      const mine = errors.filter((x) => x.context.path === e.path || formatPath(x.path) === e.path);
      const fail = (actual: string) => failures.push(`expected ${describeExpectation(e)}, but ${actual}`);
      switch (e.is) {
        case 'equals': {
          const v = engine.getValue(e.path);
          if (!deepEqual(v, e.value)) fail(`it is ${show(v)}`);
          break;
        }
        case 'visible':
        case 'hidden':
          if (field!.visible !== (e.is === 'visible')) fail(`it is ${field!.visible ? 'visible' : 'hidden'}`);
          break;
        case 'required':
        case 'optional':
          if (field!.required !== (e.is === 'required')) fail(`it is ${field!.required ? 'required' : 'optional'}`);
          break;
        case 'disabled':
        case 'enabled':
          if (field!.disabled !== (e.is === 'disabled')) fail(`it is ${field!.disabled ? 'disabled' : 'enabled'}`);
          break;
        case 'error':
          if (!mine.length) fail('it has no error');
          else if (e.value && !mine.some((x) => x.message.includes(String(e.value)))) fail(`its errors are ${mine.map((x) => `"${x.message}"`).join(', ')}`);
          break;
        case 'valid':
          if (mine.length) fail(`it has ${mine.map((x) => `"${x.message}"`).join(', ')}`);
          break;
      }
    }
  } catch (err) {
    failures.push(`the test stopped: ${err instanceof Error ? err.message : String(err)}`);
  }
  return { id: test.id, name: test.name, pass: !failures.length, failures, ms: performance.now() - t0 };
}

export function runLabTests(form: FormSchema, lab: BuilderLab): LabResult[] {
  return lab.tests.map((t) => runLabTest(form, t, lab.scenarios));
}

/**
 * The tests as a Vitest file for CI: it imports the form JSON and runs each test through
 * @formx/forms-builder/headless, so CI and the builder use the same runner.
 */
export function labToVitest(lab: BuilderLab, formImport = './form.json'): string {
  return [
    `import { describe, expect, it } from 'vitest';`,
    `import { runLabTest, type BuilderLab } from '@formx/forms-builder/headless';`,
    `import form from '${formImport}';`,
    ``,
    `const lab: BuilderLab = ${JSON.stringify(lab, null, 2)};`,
    ``,
    `describe('behaviour tests', () => {`,
    `  for (const test of lab.tests) {`,
    `    it(test.name, () => {`,
    `      const result = runLabTest(form, test, lab.scenarios);`,
    `      expect(result.failures).toEqual([]);`,
    `    });`,
    `  }`,
    `});`,
    ``,
  ].join('\n');
}

/**
 * Record mode: a test from what was done in the preview. The steps are the edits from the
 * scenario's data to the preview's data (input fields only, rows added and removed included);
 * the expectations are the values the calculated fields have now.
 */
export function recordTest(form: FormSchema, start: Record<string, unknown>, now: Record<string, unknown>, opts: { name: string; scenario?: string; maxExpectations?: number }): LabTest {
  const steps: LabStep[] = [];
  const expect: LabExpectation[] = [];
  const max = opts.maxExpectations ?? 50;
  const isCalc = (c: ComponentSchema) => !!(c.formx?.calculateValue ?? c.calculateValue);
  const inputOf = (cols: WalkEntry[], row: Record<string, unknown> | undefined) => {
    const out: Record<string, unknown> = {};
    for (const c of cols) if (!isCalc(c.c) && row?.[c.c.key] !== undefined) out[c.c.key] = structuredClone(row[c.c.key]);
    return out;
  };
  const all = walk(form);
  for (const e of all) {
    if (!e.path || e.grid || NO_STEPS.has(e.c.type)) continue;
    // Top-level grids: row by row (only grids at the top data level are recorded row-wise).
    if (GRIDS.has(e.c.type)) {
      if (e.path.includes('.')) continue;
      const cols = all.filter((x) => x.grid === e.c && x.path && !x.path.includes('.'));
      const before = (getIn(start, [e.path]) as Array<Record<string, unknown>> | undefined) ?? [];
      const after = (getIn(now, [e.path]) as Array<Record<string, unknown>> | undefined) ?? [];
      for (let i = before.length - 1; i >= after.length; i--) steps.push({ do: 'removeRow', path: e.path, index: i });
      for (let i = 0; i < after.length; i++) {
        if (i >= before.length) {
          steps.push({ do: 'addRow', path: e.path, row: inputOf(cols, after[i]) });
          continue;
        }
        for (const c of cols) {
          if (isCalc(c.c)) continue;
          const a = before[i]?.[c.c.key];
          const b = after[i]?.[c.c.key];
          if (!deepEqual(a, b)) steps.push({ do: 'set', path: `${e.path}[${i}].${c.c.key}`, value: structuredClone(b) });
        }
      }
      for (let i = 0; i < after.length; i++)
        for (const c of cols) if (isCalc(c.c) && expect.length < max) expect.push({ path: `${e.path}[${i}].${c.c.key}`, is: 'equals', value: structuredClone(after[i]?.[c.c.key]) });
      continue;
    }
    if (all.some((x) => x !== e && GRIDS.has(x.c.type) && e.path.startsWith(`${x.path}.`))) continue;
    const a = getIn(start, parsePath(e.path));
    const b = getIn(now, parsePath(e.path));
    if (isCalc(e.c)) {
      if (expect.length < max) expect.push({ path: e.path, is: 'equals', value: structuredClone(b) });
    } else if (!deepEqual(a, b)) steps.push({ do: 'set', path: e.path, value: structuredClone(b) });
  }
  return { id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name: opts.name, ...(opts.scenario ? { scenario: opts.scenario } : {}), steps, expect };
}

/** Types that hold no input to record. */
const NO_STEPS = new Set(['button', 'htmlelement', 'content', 'container', 'panel', 'fieldset', 'well', 'columns', 'tabs', 'table']);
