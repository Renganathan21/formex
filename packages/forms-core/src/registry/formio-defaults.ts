import { BASE, TYPES } from './formio-defaults.generated.js';

export interface FormioTypeDefaults {
  /** Component.schema() defaults. */
  schema: Record<string, unknown>;
  /** instance.emptyValue */
  emptyValue: unknown;
  /** Value written to submission.data on a new form, or "absent". */
  onLoad: unknown;
}

const copy = <T>(v: T): T => (v && typeof v === 'object' ? (JSON.parse(JSON.stringify(v)) as T) : v);

/** Form.io 5.2.5 defaults per type, expanded from the packed table (shared keys stored once). */
export const FORMIO_DEFAULTS: Record<string, FormioTypeDefaults> = {};
for (const [type, [diff, omit, emptyValue, onLoad]] of Object.entries(TYPES)) {
  const schema: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(BASE)) if (!omit.includes(k)) schema[k] = copy(v);
  Object.assign(schema, diff);
  FORMIO_DEFAULTS[type] = { schema, emptyValue, onLoad };
}
