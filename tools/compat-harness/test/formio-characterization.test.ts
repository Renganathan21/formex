import { describe, expect, it } from 'vitest';
import { createFormioAdapter } from '../src/adapters/formio.js';
import { diffSnapshots, formatDiff } from '../src/diff.js';
import { loadCases, readGolden } from '../src/fixtures.js';

/**
 * Phase 0 gate (spec section 18): the harness runs green against Form.io alone.
 *
 * Every fixture must have a recorded golden, and stock Form.io 5.2.5 must still
 * produce it. A failure here means either the harness is nondeterministic or the
 * Form.io version changed; in both cases the goldens can no longer be trusted as
 * the target FormX has to match.
 */
const formio = createFormioAdapter();
const cases = loadCases();

describe(`characterization: ${formio.name}`, () => {
  it('has fixtures to run', () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  for (const testCase of cases) {
    it(`${testCase.id}: ${testCase.description}`, async () => {
      const golden = readGolden(testCase.id, formio.name);
      expect(golden, `No golden for ${testCase.id}. Run: pnpm harness:record`).toBeDefined();

      const result = await formio.run(testCase);
      expect(result.status, result.error).toBe('ok');

      const diff = diffSnapshots(golden!, result.snapshot!);
      expect(diff, `Form.io output differs from golden:\n${formatDiff(diff)}`).toEqual([]);
    });
  }
});
