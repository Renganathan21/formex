import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { builtInComponents, createReactRegistry, createRequestManager, Form, FORMX_FORMS_CSS, type FormHandle } from '@formx/forms-react';
import { dataSheetComponent } from '@formx/forms-grid';
import type { ComponentSchema, FormSchema } from '@formx/forms-core';

/**
 * Performance benchmark (Phase 0.1). A large form — panels of plain fields with calculation
 * chains, tabs, API dropdowns, a classic datagrid and a Data Sheet — and a Run button that
 * measures load, typing latency, React work, API calls and memory.
 *
 * Query: ?fields=300 &selects=20 &grid=50 &rows=400 &auto=1 (runs on load).
 * Results: shown on the page and in window.__bench (for Playwright / CI).
 */

const params = new URLSearchParams(location.search);
const N_FIELDS = Number(params.get('fields') ?? 300);
const N_SELECTS = Number(params.get('selects') ?? 20);
const N_GRID = Number(params.get('grid') ?? 50);
const N_ROWS = Number(params.get('rows') ?? 400);
const PAGE_START = performance.now();
/** When the last deferred section was built (watched from the start). */
let builtAt: number | null = null;
new MutationObserver((_, mo) => {
  if (document.querySelector('#root form') && !document.querySelector('.vf-deferred')) {
    builtAt = performance.now() - PAGE_START;
    mo.disconnect();
  }
}).observe(document.documentElement, { childList: true, subtree: true });

// ------------------------------------------------------------------ mock API (counts calls, 40 ms latency)

const api = { calls: 0, urls: [] as string[] };
const realFetch = window.fetch.bind(window);
window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.includes('/mock-api/')) return realFetch(input, init);
  api.calls++;
  api.urls.push(url);
  await new Promise((r) => setTimeout(r, 40));
  const items = Array.from({ length: 50 }, (_, i) => ({ value: `v${i}`, label: `Option ${i}` }));
  return new Response(JSON.stringify(items), { status: 200, headers: { 'Content-Type': 'application/json' } });
}) as typeof fetch;

// ------------------------------------------------------------------ the form

const PER_PANEL = 30;
const panels: ComponentSchema[] = [];
for (let p = 0; p * PER_PANEL < N_FIELDS; p++) {
  const comps: ComponentSchema[] = [];
  for (let i = p * PER_PANEL; i < Math.min(N_FIELDS, (p + 1) * PER_PANEL); i++) {
    if (i % 3 === 0) comps.push({ type: 'textfield', key: `t${i}`, label: `Text ${i}`, input: true, validate: { required: i % 9 === 0 } });
    else if (i % 3 === 1) comps.push({ type: 'number', key: `n${i}`, label: `Number ${i}`, input: true, defaultValue: i });
    // A calculation chain: each calc reads the number before it and the first text field.
    else comps.push({ type: 'number', key: `c${i}`, label: `Calc ${i}`, input: true, disabled: true, calculateValue: `value = (data.n${i - 1} || 0) * 2 + String(data.t0 || '').length;`, customConditional: `show = data.t0 !== 'hide';` });
  }
  panels.push({ type: 'panel', key: `panel${p}`, title: `Section ${p + 1}`, input: false, collapsible: true, collapsed: p >= 3, components: comps });
}

const selects: ComponentSchema[] = Array.from({ length: N_SELECTS }, (_, i) => ({
  type: 'select', key: `s${i}`, label: `API dropdown ${i}`, input: true, dataSrc: 'url',
  // Half share one list (dedupe/cache), half have their own.
  data: { url: `${location.origin}/mock-api/list/${i % 2 === 0 ? 'shared' : `own-${i}`}` }, valueProperty: 'value', template: '<span>{{ item.label }}</span>',
}));

const tabs: ComponentSchema = {
  type: 'tabs', key: 'tabs', input: false,
  components: Array.from({ length: 3 }, (_, t) => ({
    key: `tab${t}`, label: `Tab ${t + 1}`,
    components: Array.from({ length: 20 }, (_, i) => ({ type: 'textfield', key: `tab${t}f${i}`, label: `Tab ${t + 1} field ${i}`, input: true })),
  })) as unknown as ComponentSchema[],
};

const datagrid: ComponentSchema = {
  type: 'datagrid', key: 'lines', label: `Data Grid (${N_GRID} rows)`, input: true,
  components: [
    { type: 'textfield', key: 'desc', label: 'Description', input: true },
    { type: 'number', key: 'qty', label: 'Qty', input: true },
    { type: 'number', key: 'price', label: 'Price', input: true },
    { type: 'number', key: 'line', label: 'Line total', input: true, disabled: true, calculateValue: 'value = (row.qty || 0) * (row.price || 0);' },
  ],
};

const sheet: ComponentSchema = {
  type: 'formxDataSheet', key: 'sheet', label: `Data Sheet (${N_ROWS} rows)`, input: true,
  formx: { sheet: { height: 400 } },
  components: [
    { type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true } },
    { type: 'number', key: 'orig', label: 'Orig', input: true },
    { type: 'number', key: 'roe', label: 'ROE', input: true },
    { type: 'number', key: 'usd', label: 'USD', input: true, disabled: true, calculateValue: 'value = row.roe ? Number((row.orig / row.roe).toFixed(2)) : 0;' },
  ],
};

const form: FormSchema = {
  components: [
    ...panels,
    { type: 'panel', key: 'apiPanel', title: 'API dropdowns', input: false, components: selects },
    tabs,
    datagrid,
    sheet,
    { type: 'number', key: 'total', label: 'Grand total', input: true, disabled: true, calculateValue: "value = _.sumBy(data.lines, 'line') + _.sumBy(data.sheet, 'usd');" },
  ],
};

const data = {
  lines: Array.from({ length: N_GRID }, (_, i) => ({ desc: `Line ${i}`, qty: i % 7, price: 10 + (i % 5) })),
  // Every 10th sheet row has no name: a required error that is always present.
  sheet: Array.from({ length: N_ROWS }, (_, i) => ({ name: i % 10 === 0 ? '' : `Row ${i}`, orig: 1000 + i, roe: 1 + (i % 5) / 10 })),
};

const registry = createReactRegistry();
registry.register([...builtInComponents, dataSheetComponent]);
const requests = createRequestManager();

// ------------------------------------------------------------------ measuring

/**
 * Waits until the work a keystroke started is done: React flushes input events synchronously,
 * then a task yield lets effects and microtasks run. Not requestAnimationFrame: hidden or
 * background tabs throttle frames to 1 per second, which would measure the browser, not us.
 */
const nextFrame = () =>
  new Promise<void>((r) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => r();
    ch.port2.postMessage(0);
  });
const stats = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
  return { median: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), max: +(s[s.length - 1] ?? 0).toFixed(2) };
};

/** Types into an input the way a user does (native setter + input event), timing each keystroke's work. */
async function typeInto(el: HTMLInputElement, text: string): Promise<number[]> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  const times: number[] = [];
  el.focus();
  for (const ch of text) {
    const t = performance.now();
    setter.call(el, el.value + ch);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await nextFrame();
    times.push(performance.now() - t);
  }
  return times;
}

/** The input of the field labelled `label` (exact text). */
function byLabel(label: string): HTMLInputElement {
  const l = [...document.querySelectorAll('label')].find((x) => x.textContent?.replace(/\*/g, '').trim() === label);
  const el = l?.htmlFor ? (document.getElementById(l.htmlFor) as HTMLInputElement | null) : null;
  if (!el) throw new Error(`No input labelled "${label}"`);
  return el;
}

type Stats = ReturnType<typeof stats>;

interface BenchResult {
  config: { fields: number; selects: number; grid: number; rows: number };
  /** First paint. */
  loadMs: number;
  /** Every section built (long forms build the rest in the background). */
  fullyBuiltMs: number;
  domNodes: number;
  fieldsMounted: number;
  apiCallsOnLoad: number;
  apiCallsAfterFocusingAll: number;
  /** Typing: a field nothing depends on; one calculation depends on; 200 calculations / conditions depend on; a datagrid cell. */
  typing: { independent: Stats; oneDependant: Stats; fanOut200: Stats; gridCell: Stats };
  /** engine.setValue alone (no React), same three fields. */
  engine: { independent: Stats; oneDependant: Stats; fanOut200: Stats };
  heapMB?: number;
}

/** Resolves once the main thread has had no task longer than 50 ms for quietMs (load work done). */
function settled(quietMs = 1000, maxMs = 15000): Promise<void> {
  return new Promise((resolve) => {
    let last = performance.now();
    const start = last;
    const po = new PerformanceObserver(() => {
      last = performance.now();
    });
    try {
      po.observe({ type: 'longtask', buffered: false });
    } catch {
      // longtask not supported: fall back to the fixed quiet period
    }
    const check = () => {
      const now = performance.now();
      if (now - last >= quietMs || now - start >= maxMs) {
        po.disconnect();
        resolve();
      } else setTimeout(check, 100);
    };
    setTimeout(check, 100);
  });
}

async function run(handle: FormHandle, loadMs: number): Promise<BenchResult> {
  // Typing is measured on a settled page, after a short warm-up (JIT, first-use caches).
  await settled();
  while (document.querySelector('.vf-deferred')) await new Promise((r) => setTimeout(r, 20));
  const fullyBuiltMs = builtAt ?? performance.now() - PAGE_START;
  const apiCallsOnLoad = api.calls;
  await typeInto(byLabel('Text 6'), 'warm');

  const typing = {
    independent: stats(await typeInto(byLabel('Text 3'), 'performance')),
    oneDependant: stats(await typeInto(byLabel('Number 4'), '123456')),
    fanOut200: stats(await typeInto(byLabel('Text 0'), 'abcdef')),
    gridCell: stats(await typeInto(document.querySelector<HTMLInputElement>('.vf-datagrid input:not([inputmode]), table input:not([inputmode])')!, 'abcdef')),
  };

  const engineTimes = (path: string, v: (i: number) => unknown) => {
    const xs: number[] = [];
    for (let i = 0; i < 20; i++) {
      const t = performance.now();
      handle.engine.setValue(path, v(i));
      xs.push(performance.now() - t);
    }
    return stats(xs);
  };
  const engine = {
    independent: engineTimes('t3', (i) => `x${i}`),
    oneDependant: engineTimes('n4', (i) => i),
    fanOut200: engineTimes('t0', (i) => `y${i}`),
  };
  await nextFrame();

  for (const s of document.querySelectorAll<HTMLSelectElement>('select.vf-select')) s.focus();
  await new Promise((r) => setTimeout(r, 300));

  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return {
    config: { fields: N_FIELDS, selects: N_SELECTS, grid: N_GRID, rows: N_ROWS },
    loadMs: +loadMs.toFixed(1),
    fullyBuiltMs: +fullyBuiltMs.toFixed(1),
    domNodes: document.getElementsByTagName('*').length,
    fieldsMounted: document.querySelectorAll('input, select, textarea').length,
    apiCallsOnLoad,
    apiCallsAfterFocusingAll: api.calls,
    typing,
    engine,
    ...(mem ? { heapMB: +(mem.usedJSHeapSize / 1048576).toFixed(1) } : {}),
  };
}

function App() {
  const [handle, setHandle] = useState<FormHandle | null>(null);
  const [loadMs, setLoadMs] = useState<number | null>(null);
  const [result, setResult] = useState<BenchResult | null>(null);
  const [running, setRunning] = useState(false);

  const runWith = async (h: FormHandle, ms: number) => {
    setRunning(true);
    const r = await run(h, ms);
    (window as unknown as { __bench?: BenchResult }).__bench = r;
    setResult(r);
    setRunning(false);
  };

  useEffect(() => {
    requestAnimationFrame(() =>
      setTimeout(() => {
        const ms = performance.now() - PAGE_START;
        setLoadMs(ms);
        // ?auto=1: run once the form handle exists (set by the Form ref on first commit).
        const h = (window as unknown as { __handle?: FormHandle | null }).__handle;
        if (params.get('auto') && h) void runWith(h, ms);
      }, 0),
    );
    // Runs once on mount; runWith only uses setters and module values.
  }, []);

  const start = () => {
    if (handle && loadMs !== null) void runWith(handle, loadMs);
  };

  return (
    <>
      <style>{FORMX_FORMS_CSS}</style>
      <div className="bench-bar">
        <b>FormX benchmark</b>
        <span>{N_FIELDS} fields · {N_SELECTS} API dropdowns · grid {N_GRID} rows · sheet {N_ROWS} rows</span>
        <span>load {loadMs === null ? '…' : `${loadMs.toFixed(0)} ms`}</span>
        <button type="button" onClick={start} disabled={running || !handle}>{running ? 'Running…' : 'Run benchmark'}</button>
      </div>
      {result && <pre className="bench-out" aria-label="Benchmark results">{JSON.stringify(result, null, 2)}</pre>}
      <Form registry={registry} schema={form} data={data} options={{ requests }} ref={(h) => { setHandle(h); (window as unknown as { __handle?: FormHandle | null }).__handle = h; }} />
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
