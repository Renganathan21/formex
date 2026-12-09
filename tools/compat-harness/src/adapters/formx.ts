import '../network.js';
import { createFormEngine, loadFormLibs, type FormSchema } from '@formx/forms-core';
import { normalizeSnapshot } from '../normalize.js';
import type { EngineAdapter, EngineRunResult, HarnessCase } from '../types.js';

/**
 * Runs a case through @formx/forms-core headlessly, mirroring the Form.io adapter:
 * load → apply edits as user edits → validate as at submit → collect the snapshot.
 *
 * `options.mode` defaults to "create", which is stock Form.io behaviour and what the
 * goldens record. Edit / view mode cases compare against their own expectations.
 */
export function createFormXAdapter(): EngineAdapter {
  return {
    name: 'formx',
    async run(testCase: HarnessCase): Promise<EngineRunResult> {
      const started = Date.now();
      try {
        const { mode, disableCalculation, readOnly } = testCase.options;
        await loadFormLibs();
        const engine = createFormEngine(structuredClone(testCase.form) as unknown as FormSchema, {
          data: structuredClone(testCase.submission?.data ?? {}) as Record<string, unknown>,
          ...(mode ? { mode } : {}),
          ...(disableCalculation ? { disableCalculation } : {}),
          ...(readOnly ? { readOnly } : {}),
          onExpressionError: () => undefined,
        });
        for (const edit of testCase.edits) engine.setValue(edit.path, structuredClone(edit.value), { userEdit: true });
        const errors = engine.validate({ all: true });
        const snapshot = normalizeSnapshot({
          data: engine.getData(),
          errors: errors.map((e) => ({ path: e.context.path, ruleName: e.ruleName, message: e.message })),
          visible: engine.visiblePaths(),
        });
        return { engine: 'formx', status: 'ok', snapshot, durationMs: Date.now() - started };
      } catch (err) {
        return { engine: 'formx', status: 'error', error: err instanceof Error ? err.stack ?? err.message : String(err), durationMs: Date.now() - started };
      }
    },
  };
}
