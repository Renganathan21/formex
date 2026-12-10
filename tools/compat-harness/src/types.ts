/**
 * Contract shared by every engine the harness drives (spec section 18, phase 0).
 *
 * A case is one form schema, an optional starting submission and optional user edits.
 * Each engine turns a case into a Snapshot; the harness diffs snapshots.
 */

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

/** One simulated user edit, applied after the submission loads. */
export interface CaseEdit {
  /** Data path, e.g. "a" or "lines[1].qty". */
  path: string;
  value: JsonValue;
}

/** Form view options the harness passes through (Form.io names; FormX adds `mode`). */
export interface CaseOptions {
  readOnly?: boolean;
  /** FormX only (spec 8.7). Ignored by the Form.io adapter. */
  mode?: 'create' | 'edit' | 'view';
  /** Patched-Form.io option, kept by FormX (spec 8.7). Stock Form.io ignores it. */
  disableCalculation?: boolean;
  [key: string]: JsonValue | undefined;
}

export interface HarnessCase {
  /** Folder name under fixtures/, e.g. "seed/calc-basic". */
  id: string;
  description: string;
  form: JsonObject;
  submission?: { data: JsonObject };
  edits: CaseEdit[];
  options: CaseOptions;
  /** Free-form tags for filtering runs, e.g. ["calc", "datagrid"]. */
  tags: string[];
}

/** A validation error reduced to the fields that must match across engines (spec section 9). */
export interface SnapshotError {
  path: string;
  ruleName: string;
  message: string;
}

/** What the harness compares. Everything is sorted so order differences never show as diffs. */
export interface Snapshot {
  data: JsonObject;
  errors: SnapshotError[];
  /** Data path of every visible component instance; layout components as "layout:<full path>". */
  visible: string[];
}

export interface EngineRunResult {
  engine: string;
  status: 'ok' | 'not-implemented' | 'error';
  snapshot?: Snapshot;
  error?: string;
  durationMs: number;
}

export interface EngineAdapter {
  /** Stable name used in reports and golden file names, e.g. "formio-5.2.5". */
  readonly name: string;
  run(testCase: HarnessCase): Promise<EngineRunResult>;
  dispose?(): Promise<void>;
}
