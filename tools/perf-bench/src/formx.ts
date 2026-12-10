import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus, platform, release, totalmem } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, type CDPSession, type Page } from 'playwright';
import { expectedTotal, gridRows, gridSchema, LARGE_SCENARIOS, SCENARIOS, type Scenario } from './scenarios.js';

/**
 * Phase 3 gate: the section 13 budgets for FormX, in Chromium with a 4× CPU throttle, the
 * same scenarios and machine as the Form.io baseline (bench.ts).
 *
 *   pnpm perf:formx                      every scenario, Data Sheet and Data Grid
 *   pnpm perf:formx -- --grid sheet      one grid (sheet | datagrid)
 *   pnpm perf:formx -- edit-cell-1000    one scenario by id
 *   pnpm perf:formx -- --runs 5          runs per scenario (median reported; default 3)
 *   pnpm perf:formx -- --check           exit 1 when the Data Sheet misses a budget
 *
 * React runs its production build. Each scenario gets a fresh page; on-demand code is loaded
 * before timing starts (the Form.io bundle is loaded before its timings too).
 * Writes results/formx-<grid>.json. Set FORMX_BENCH_OUTPUT_DIR for local comparisons.
 */

const here = dirname(fileURLToPath(import.meta.url));
const CPU_THROTTLE = 4;
const TIMEOUT_MS = 60_000;
const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const RUNS = Number(opt('--runs') ?? 3);
const CHECK = args.includes('--check');
const only = args.find((a, i) => !a.startsWith('--') && !['--grid', '--runs'].includes(args[i - 1] ?? ''));
const GRIDS = { sheet: 'formxDataSheet', datagrid: 'datagrid' } as const;
type GridName = keyof typeof GRIDS;
const grids = (opt('--grid') ? [opt('--grid')] : Object.keys(GRIDS)) as GridName[];
const scenarios = [...SCENARIOS, ...LARGE_SCENARIOS].filter((s) => (!only || s.id === only) && !s.id.startsWith('render-150') && !s.id.startsWith('render-300'));
if (scenarios.length === 0) throw new Error(`Unknown FormX benchmark scenario: ${only}`);
if (!Number.isSafeInteger(RUNS) || RUNS < 1) throw new Error('--runs must be a positive integer');
if (grids.some((grid) => !Object.hasOwn(GRIDS, grid))) throw new Error('--grid must be sheet or datagrid');
if (CHECK && !grids.includes('sheet')) throw new Error('--check requires the Data Sheet benchmark');

const bundle = join(here, '..', '.out', 'formx-page.js');
await build({
  entryPoints: [join(here, 'formx-page.tsx')],
  outfile: bundle,
  bundle: true,
  format: 'esm',
  splitting: false,
  jsx: 'automatic',
  minify: true,
  logLevel: 'error',
  define: { 'process.env.NODE_ENV': '"production"' },
});

interface BenchApi {
  prepare(): Promise<void>;
  render(schema: object, data: object, expected: number, timeoutMs: number): Promise<number>;
  edit(path: string, value: unknown, expected: number, timeoutMs: number): Promise<{ ms: number; changes: number }>;
  search(text: string, timeoutMs: number): Promise<{ ms: number; status: string }>;
  domRows(): number;
}
type W = { bench: BenchApi };

async function openPage(): Promise<{ page: Page; cdp: CDPSession; close: () => Promise<void> }> {
  const channel = process.env.FORMX_BENCH_BROWSER_CHANNEL;
  const browser = await chromium.launch(channel ? { channel } : {});
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.addInitScript('window.__name = (fn) => fn;');
  const origin = 'http://bench.local';
  await page.route(`${origin}/**`, (route) => {
    if (new URL(route.request().url()).pathname === '/page.js') return route.fulfill({ contentType: 'text/javascript', path: bundle });
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><div id="form"></div><script type="module" src="/page.js"></script></body></html>' });
  });
  await page.goto(`${origin}/`);
  await page.waitForSelector('body[data-ready="true"]', { state: 'attached' });
  await page.evaluate(() => (window as unknown as W).bench.prepare());
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE });
  return { page, cdp, close: () => browser.close() };
}

type Outcome = { ms?: number; mb?: number; note?: string; error?: string };

async function once(s: Scenario, type: string): Promise<Outcome> {
  const { page, cdp, close } = await openPage();
  try {
    const pairs = s.pairs ?? 6;
    const rows = gridRows(s.rows, pairs);
    const roe = 1;
    const render = (r: typeof rows) => page.evaluate(([schema, data, expected, t]) => (window as unknown as W).bench.render(schema, data, expected, t), [gridSchema(type, pairs), { roe, lines: r }, expectedTotal(r, roe), TIMEOUT_MS] as const);
    const ms = await render(rows);
    if (ms < 0) return { error: `render did not finish in ${TIMEOUT_MS / 1000} s` };
    const dom = await page.evaluate(() => (window as unknown as W).bench.domRows());
    switch (s.kind) {
      case 'initialRender':
        return { ms, note: `${dom} rows in the DOM` };
      case 'editCell': {
        const row = Math.floor(s.rows / 2);
        const edited = rows.map((r, i) => (i === row ? { ...r, n1: 999 } : r));
        const out = await page.evaluate(([path, expected, t]) => (window as unknown as W).bench.edit(path, 999, expected, t), [`lines[${row}].n1`, expectedTotal(edited, roe), TIMEOUT_MS] as const);
        return out.ms < 0 ? { error: 'timed out' } : { ms: out.ms, note: `${out.changes} change event(s)` };
      }
      case 'bulkRoe': {
        const out = await page.evaluate(([expected, t]) => (window as unknown as W).bench.edit('roe', 2, expected, t), [expectedTotal(rows, 2), TIMEOUT_MS] as const);
        return out.ms < 0 ? { error: 'timed out' } : { ms: out.ms, note: `${out.changes} change event(s)` };
      }
      case 'filter': {
        // "7" matches about a third of the rows' text.
        const out = await page.evaluate(([t]) => (window as unknown as W).bench.search('7', t), [TIMEOUT_MS] as const);
        return out.ms < 0 ? { error: 'timed out' } : { ms: out.ms, note: out.status.trim() };
      }
      case 'memory': {
        await cdp.send('HeapProfiler.collectGarbage');
        const heap = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number };
        return { mb: Math.round((heap.usedSize / 2 ** 20) * 10) / 10, note: `JS heap after GC; ${dom} rows in the DOM` };
      }
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message.split('\n')[0] : String(e) };
  } finally {
    await close();
  }
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

let missed = 0;
let errors = 0;
for (const grid of grids) {
  console.log(`\n${grid === 'sheet' ? 'Data Sheet (formxDataSheet)' : 'Data Grid (datagrid)'}, ${CPU_THROTTLE}× CPU throttle, median of ${RUNS}`);
  const results = [];
  for (const s of scenarios) {
    process.stdout.write(`  ${s.id.padEnd(18)} `);
    const runs: Outcome[] = [];
    for (let i = 0; i < RUNS; i++) runs.push(await once(s, GRIDS[grid]));
    const failed = runs.find((r) => r.error);
    if (failed) errors++;
    const value = failed ? undefined : median(runs.map((r) => (r.ms ?? r.mb)!));
    const budget = s.targetMs ?? s.targetMb;
    const pass = value !== undefined && budget !== undefined ? value < budget : undefined;
    if (grid === 'sheet' && pass === false) missed++;
    const unit = s.targetMb ? 'MB' : 'ms';
    const shown = failed ? `error: ${failed.error}` : `${Math.round(value! * 10) / 10} ${unit}`;
    console.log(`${shown.padEnd(14)} ${(budget === undefined ? 'no budget' : `budget < ${budget} ${unit}`).padEnd(17)} ${pass === undefined ? '' : pass ? 'ok  ' : 'OVER'}  ${runs.at(-1)?.note ?? ''}   [${runs.map((r) => (r.ms ?? r.mb ?? NaN).toFixed(0)).join(', ')}]`);
    results.push({ id: s.id, label: s.label, rows: s.rows, budget: budget === undefined ? null : `< ${budget} ${unit}`, median: value, runs: runs.map((r) => r.ms ?? r.mb ?? null), pass, note: runs.at(-1)?.note, error: failed?.error });
  }
  const report = {
    engine: `formx ${grid === 'sheet' ? 'Data Sheet' : 'Data Grid'}`,
    recordedAt: new Date().toISOString(),
    cpuThrottle: CPU_THROTTLE,
    react: 'production build',
    browserChannel: process.env.FORMX_BENCH_BROWSER_CHANNEL || 'chromium',
    runsPerScenario: RUNS,
    machine: { platform: platform(), release: release(), cpu: cpus()[0]?.model, cores: cpus().length, memoryGb: Math.round(totalmem() / 2 ** 30) },
    results,
  };
  if (!only) {
    const outDir = process.env.FORMX_BENCH_OUTPUT_DIR || join(here, '..', 'results');
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, `formx-${grid}.json`), JSON.stringify(report, null, 2) + '\n');
  }
}
if (errors) console.error(`\n${errors} benchmark scenario(s) failed to measure.`);
if (CHECK && missed) console.error(`\n${missed} Data Sheet budget(s) missed.`);
if (errors || (CHECK && missed)) process.exitCode = 1;
