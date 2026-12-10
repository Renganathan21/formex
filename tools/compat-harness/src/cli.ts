import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFormioAdapter } from './adapters/formio.js';
import { createFormXAdapter } from './adapters/formx.js';
import { diffSnapshots, formatDiff } from './diff.js';
import { loadCases, writeGolden } from './fixtures.js';
import { runCases, type CheckStatus } from './runner.js';

/**
 * Usage:
 *   pnpm harness                 run every case: Form.io vs golden, FormX vs Form.io
 *   pnpm harness -- calc         only cases whose id or tags contain "calc"
 *   pnpm harness:record          (re)record Form.io goldens; review the git diff after
 *
 * Exit code 1 when any check fails or errors. A JSON report is written to reports/.
 */

const [, , command = 'run', filter] = process.argv;
const pilotCaseIds = ['private/claims', 'private/receivable-allocation'];
const icon: Record<CheckStatus, string> = { pass: 'PASS', fail: 'FAIL', 'no-golden': 'NEW ', pending: 'TODO', error: 'ERR ' };

async function record(): Promise<number> {
  const formio = createFormioAdapter();
  const cases = loadCases(filter);
  let failures = 0;
  for (const c of cases) {
    // Run twice: a golden is only recorded when Form.io is deterministic for the case.
    const first = await formio.run(c);
    const second = await formio.run(c);
    if (first.status !== 'ok' || second.status !== 'ok' || !first.snapshot) {
      failures++;
      console.log(`ERR   ${c.id}\n${first.error ?? second.error}`);
      continue;
    }
    if (JSON.stringify(first.snapshot) !== JSON.stringify(second.snapshot)) {
      failures++;
      console.log(`FLAKY ${c.id}: two Form.io runs disagree; not recorded`);
      console.log(formatDiff(diffSnapshots(first.snapshot, second.snapshot!)));
      continue;
    }
    writeGolden(c.id, formio.name, first.snapshot);
    console.log(`REC   ${c.id}`);
  }
  console.log(`\nRecorded ${cases.length - failures}/${cases.length} goldens for ${formio.name}.`);
  return failures ? 1 : 0;
}

async function run(pilot = false): Promise<number> {
  const cases = pilot
    ? loadCases('private/').filter(({ id }) => pilotCaseIds.includes(id))
    : loadCases(filter);
  if (pilot) {
    const missing = pilotCaseIds.filter((id) => !cases.some((c) => c.id === id));
    if (missing.length) {
      console.error(`Missing pilot fixtures: ${missing.join(', ')}`);
      return 1;
    }
  }
  if (cases.length === 0) {
    console.log('No cases found under fixtures/.');
    return 1;
  }
  const baseline = createFormioAdapter();
  const candidate = createFormXAdapter();
  const summary = await runCases(cases, baseline, candidate);

  for (const r of summary.reports) {
    console.log(`${icon[r.baseline.status]} ${icon[r.candidate.status]}  ${r.id}  (${r.baseline.run.durationMs} ms)`);
    if (r.baseline.status === 'fail') console.log(`  Form.io differs from its golden:\n${formatDiff(r.baseline.diff)}`);
    if (r.baseline.status === 'error') console.log(`  Form.io error: ${r.baseline.run.error}`);
    if (r.candidate.status === 'fail') console.log(`  FormX differs from Form.io:\n${formatDiff(r.candidate.diff)}`);
    if (r.candidate.status === 'error') console.log(`  FormX error: ${r.candidate.run.error ?? 'no snapshot'}`);
  }
  const fmt = (c: Record<CheckStatus, number>) => Object.entries(c).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`).join(', ');
  console.log(`\nColumns: Form.io vs golden | FormX vs Form.io`);
  console.log(`${baseline.name} vs golden: ${fmt(summary.counts.baseline)}`);
  console.log(`${candidate.name} vs ${baseline.name}: ${fmt(summary.counts.candidate)}`);

  if (pilot) {
    const passed = summary.reports.every((r) => r.baseline.status === 'pass' && r.candidate.status === 'pass');
    if (!passed) console.error('Each pilot fixture needs a recorded Form.io golden and a passing FormX comparison.');
    return passed ? 0 : 1;
  }

  const reportDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'reports');
  mkdirSync(reportDir, { recursive: true });
  writeFileSync(join(reportDir, 'latest.json'), JSON.stringify(summary, null, 2));
  return summary.ok ? 0 : 1;
}

const code = command === 'record' ? await record() : await run(command === 'pilot');
// Form.io leaves timers running in jsdom; exit explicitly.
process.exit(code);
