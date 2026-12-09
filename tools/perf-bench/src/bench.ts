import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { cpus, platform, release, totalmem } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from 'playwright';
import { expectedTotal, gridRows, gridSchema, SCENARIOS, type Scenario } from './scenarios.js';

/**
 * Records the section 13 baseline for stock Form.io 5.2.5.
 *
 *   pnpm perf                    all scenarios
 *   pnpm perf -- render-150      one scenario by id
 *   pnpm perf -- --timeout 60    per-scenario cap in seconds (default 120)
 *
 * Writes results/formio-5.2.5.baseline.json. Numbers depend on the machine; the
 * file records CPU and OS so later FormX runs are compared on the same machine.
 */

const FORMIO_VERSION = '5.2.5';
const CPU_THROTTLE = 4;
const args = process.argv.slice(2);
const timeoutIdx = args.indexOf('--timeout');
const TIMEOUT_MS = (timeoutIdx >= 0 ? Number(args[timeoutIdx + 1]) : 120) * 1000;
// Edit and bulk scenarios must finish the initial render first; that setup gets a longer cap.
const SETUP_TIMEOUT_MS = TIMEOUT_MS * 5;
const only = args.find((a: string, i: number) => !a.startsWith('--') && args[i - 1] !== '--timeout');

const require = createRequire(import.meta.url);
// @formio/js does not export package.json; its main entry is lib/cjs/index.js.
const formioBundle = join(dirname(require.resolve('@formio/js')), '..', '..', 'dist', 'formio.full.min.js');

/** The parts of a Form.io form the in-page scripts touch. Types only; erased before running in the page. */
interface BenchComponent {
  setValue(value: unknown, flags?: object): void;
}
interface BenchForm {
  submission?: { data?: { total?: number } };
  setSubmission(sub: object): Promise<unknown>;
  getComponent(key: string): BenchComponent & { rows: Array<Record<string, BenchComponent>> };
}
interface BenchWindow {
  Formio: { createForm(el: HTMLElement | null, schema: object, options: object): Promise<BenchForm> };
  __form: BenchForm;
}

type Outcome =
  | { status: 'ok'; ms: number }
  | { status: 'ok-mb'; mb: number }
  | { status: 'timeout'; ms: number }
  | { status: 'not-supported'; reason: string }
  | { status: 'error'; error: string };

interface Result {
  id: string;
  label: string;
  rows: number;
  target: string;
  outcome: Outcome;
}

async function openPage(): Promise<{ page: Page; close: () => Promise<void> }> {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // tsx (esbuild keepNames) wraps named functions in __name(); functions passed to
  // page.evaluate carry that call into the browser, so define it there as a no-op.
  await page.addInitScript('window.__name = (fn) => fn;');
  // Form.io reads document.cookie (Formio.getUser), which about:blank forbids, so the
  // page is served from a routed http origin instead of setContent.
  const origin = 'http://bench.local';
  await page.route(`${origin}/**`, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body><div id="form"></div></body></html>' }),
  );
  await page.goto(`${origin}/`);
  await page.addScriptTag({ path: formioBundle });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE });
  return { page, close: () => browser.close() };
}

/**
 * Runs inside the page. Creates the form, loads the submission and resolves once
 * `data.total` equals the expected value. Returns elapsed ms or -1 on timeout.
 */
async function renderInPage(page: Page, schema: object, data: object, total: number, timeoutMs: number): Promise<number> {
  return page.evaluate(
    async ({ schema, data, total, timeoutMs }) => {
      const w = window as unknown as BenchWindow;
      const t0 = performance.now();
      const form = await w.Formio.createForm(document.getElementById('form'), schema, { noAlerts: true });
      w.__form = form;
      await form.setSubmission({ data });
      return await new Promise<number>((resolve) => {
        const tick = () => {
          const now = performance.now();
          if (form.submission?.data?.total === total) return resolve(now - t0);
          if (now - t0 > timeoutMs) return resolve(-1);
          setTimeout(tick, 20);
        };
        tick();
      });
    },
    { schema, data, total, timeoutMs },
  );
}

/** Runs inside the page after renderInPage: applies a change, waits for `total` to reach the expected value. */
async function changeInPage(page: Page, change: { kind: 'cell' | 'roe'; row?: number; value: number }, total: number, timeoutMs: number): Promise<number> {
  return page.evaluate(
    async ({ change, total, timeoutMs }) => {
      const form = (window as unknown as BenchWindow).__form;
      const t0 = performance.now();
      if (change.kind === 'roe') {
        form.getComponent('roe').setValue(change.value, { modified: true });
      } else {
        const grid = form.getComponent('lines');
        grid.rows[change.row!]!.n1!.setValue(change.value, { modified: true });
      }
      return await new Promise<number>((resolve) => {
        const tick = () => {
          const now = performance.now();
          if (form.submission?.data?.total === total) return resolve(now - t0);
          if (now - t0 > timeoutMs) return resolve(-1);
          setTimeout(tick, 5);
        };
        tick();
      });
    },
    { change, total, timeoutMs },
  );
}

async function runScenario(s: Scenario): Promise<Outcome> {
  if (s.kind === 'filter') return { status: 'not-supported', reason: 'Stock Form.io datagrid has no filter.' };
  if (s.kind === 'memory') return { status: 'not-supported', reason: 'Not measured for stock Form.io: 5,000 rows does not finish rendering (see render curve).' };

  const { page, close } = await openPage();
  try {
    const rows = gridRows(s.rows);
    const roe = 1;
    const renderCap = s.kind === 'initialRender' ? TIMEOUT_MS : SETUP_TIMEOUT_MS;
    const ms = await renderInPage(page, gridSchema(), { roe, lines: rows }, expectedTotal(rows, roe), renderCap);
    if (s.kind === 'initialRender') return ms < 0 ? { status: 'timeout', ms: TIMEOUT_MS } : { status: 'ok', ms };
    if (ms < 0) return { status: 'error', error: `Setup render did not finish within ${SETUP_TIMEOUT_MS / 1000} s` };

    if (s.kind === 'editCell') {
      const row = Math.floor(s.rows / 2);
      const edited = rows.map((r, i) => (i === row ? { ...r, n1: 999 } : r));
      const t = await changeInPage(page, { kind: 'cell', row, value: 999 }, expectedTotal(edited, roe), TIMEOUT_MS);
      return t < 0 ? { status: 'timeout', ms: TIMEOUT_MS } : { status: 'ok', ms: t };
    }
    // bulkRoe: every calculated cell in every row depends on data.roe.
    const t = await changeInPage(page, { kind: 'roe', value: 2 }, expectedTotal(rows, 2), TIMEOUT_MS);
    return t < 0 ? { status: 'timeout', ms: TIMEOUT_MS } : { status: 'ok', ms: t };
  } catch (err) {
    return { status: 'error', error: err instanceof Error ? err.message : String(err) };
  } finally {
    await close();
  }
}

function describeOutcome(o: Outcome): string {
  switch (o.status) {
    case 'ok':
      return `${Math.round(o.ms).toLocaleString()} ms`;
    case 'ok-mb':
      return `${o.mb} MB`;
    case 'timeout':
      return `> ${o.ms / 1000} s (timed out)`;
    case 'not-supported':
      return `n/a (${o.reason})`;
    case 'error':
      return `error: ${o.error}`;
  }
}

const results: Result[] = [];
for (const s of SCENARIOS.filter((x) => !only || x.id === only)) {
  process.stdout.write(`${s.id.padEnd(16)} ${s.label} … `);
  const outcome = await runScenario(s);
  const target = s.targetMs ? `< ${s.targetMs} ms` : s.targetMb ? `< ${s.targetMb} MB` : '—';
  results.push({ id: s.id, label: s.label, rows: s.rows, target, outcome });
  console.log(`${describeOutcome(outcome)}   (target ${target})`);
}

const report = {
  engine: `formio-${FORMIO_VERSION}`,
  recordedAt: new Date().toISOString(),
  cpuThrottle: CPU_THROTTLE,
  timeoutMs: TIMEOUT_MS,
  setupTimeoutMs: SETUP_TIMEOUT_MS,
  machine: { platform: platform(), release: release(), cpu: cpus()[0]?.model, cores: cpus().length, memoryGb: Math.round(totalmem() / 2 ** 30) },
  browser: `chromium (playwright)`,
  results,
};
const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'results');
mkdirSync(outDir, { recursive: true });
const file = join(outDir, only ? `formio-${FORMIO_VERSION}.${only}.json` : `formio-${FORMIO_VERSION}.baseline.json`);
writeFileSync(file, JSON.stringify(report, null, 2) + '\n');
console.log(`\nWrote ${file}`);
