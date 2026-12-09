import { createFormEngine, type EngineOptions } from './engine/engine.js';
import type { ComponentSchema, FormError, FormSchema } from './types.js';

/**
 * Headless processing, the equivalent of @formio/core process() (spec section 9):
 * runs defaults, calculations, conditions, logic and validation with no DOM, so the
 * same rules run in Node, a Web Worker or a Server Component.
 */
export interface ProcessInput extends Omit<EngineOptions, 'data'> {
  form?: FormSchema;
  components?: ComponentSchema[];
  data?: Record<string, unknown>;
  /** Simulated user edits applied after load, in order. */
  edits?: Array<{ path: string; value: unknown }>;
  /** Validate every field (submit) instead of dirty fields only. Default true. */
  validateAll?: boolean;
}

export interface ProcessResult {
  data: Record<string, unknown>;
  errors: FormError[];
  /** Data paths of visible components; layout components as "layout:<fullPath>". */
  visible: string[];
}

export function process(input: ProcessInput): ProcessResult {
  const { form, components, data, edits = [], validateAll = true, ...options } = input;
  const schema: FormSchema = form ?? { components: components ?? [] };
  const engine = createFormEngine(schema, { ...options, ...(data ? { data } : {}) });
  for (const e of edits) engine.setValue(e.path, e.value, { userEdit: true });
  const errors = engine.validate({ all: validateAll });
  return { data: engine.getData(), errors, visible: engine.visiblePaths() };
}
