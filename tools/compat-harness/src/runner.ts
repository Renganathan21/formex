import { diffSnapshots, type DiffEntry } from './diff.js';
import { readGolden } from './fixtures.js';
import type { EngineAdapter, EngineRunResult, HarnessCase } from './types.js';

/**
 * Outcome per case:
 *  - baseline: Form.io's output against its recorded golden. Catches harness
 *    nondeterminism and accidental Form.io upgrades.
 *  - candidate: FormX's output against Form.io's. "pending" until phase 1 lands.
 */
export type CheckStatus = 'pass' | 'fail' | 'no-golden' | 'pending' | 'error';

export interface CaseReport {
  id: string;
  description: string;
  baseline: { status: CheckStatus; run: EngineRunResult; diff: DiffEntry[] };
  candidate: { status: CheckStatus; run: EngineRunResult; diff: DiffEntry[] };
}

export interface RunSummary {
  reports: CaseReport[];
  counts: Record<'baseline' | 'candidate', Record<CheckStatus, number>>;
  /** True when no check failed or errored. "pending" and "no-golden" do not fail the run. */
  ok: boolean;
}

function emptyCounts(): Record<CheckStatus, number> {
  return { pass: 0, fail: 0, 'no-golden': 0, pending: 0, error: 0 };
}

export async function runCases(cases: HarnessCase[], baseline: EngineAdapter, candidate: EngineAdapter): Promise<RunSummary> {
  const reports: CaseReport[] = [];
  for (const testCase of cases) {
    const base = await baseline.run(testCase);
    let baseStatus: CheckStatus = 'error';
    let baseDiff: DiffEntry[] = [];
    if (base.status === 'ok' && base.snapshot) {
      const golden = readGolden(testCase.id, baseline.name);
      if (!golden) baseStatus = 'no-golden';
      else {
        baseDiff = diffSnapshots(golden, base.snapshot);
        baseStatus = baseDiff.length === 0 ? 'pass' : 'fail';
      }
    }

    const cand = await candidate.run(testCase);
    let candStatus: CheckStatus;
    let candDiff: DiffEntry[] = [];
    if (cand.status === 'not-implemented') candStatus = 'pending';
    else if (cand.status !== 'ok' || !cand.snapshot) candStatus = 'error';
    else if (!base.snapshot) candStatus = 'error';
    else {
      candDiff = diffSnapshots(base.snapshot, cand.snapshot);
      candStatus = candDiff.length === 0 ? 'pass' : 'fail';
    }

    reports.push({
      id: testCase.id,
      description: testCase.description,
      baseline: { status: baseStatus, run: base, diff: baseDiff },
      candidate: { status: candStatus, run: cand, diff: candDiff },
    });
  }

  const counts = { baseline: emptyCounts(), candidate: emptyCounts() };
  for (const r of reports) {
    counts.baseline[r.baseline.status]++;
    counts.candidate[r.candidate.status]++;
  }
  const failed = (c: Record<CheckStatus, number>) => c.fail + c.error > 0;
  return { reports, counts, ok: !failed(counts.baseline) && !failed(counts.candidate) };
}
