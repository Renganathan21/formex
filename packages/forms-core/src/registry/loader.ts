import type { ComponentSchema, FormSchema } from '../types.js';
import { cloneJson, deepEqual as isEqual, isPlainObject } from '../utils/equal.js';
import { defaultRegistry, type ComponentRegistry } from './registry.js';

/**
 * Schema loading (spec section 4, "Rule for the loader"):
 *   fastCloneDeep(schema) then defaultsDeep(schema, definition.schema)
 * Form.io strips keys equal to their default on save, so the loader must put them back.
 * The untouched input is kept so the builder can save without leaking defaults.
 */

export interface LoadedForm {
  /** Schema with defaults filled in. Never mutate; the engine treats it as read-only. */
  form: FormSchema;
  /** The input exactly as given. */
  pristine: FormSchema;
}

/** Visits every component in render order, including tabs, columns and table cells. */
export function eachComponent(
  components: ComponentSchema[],
  fn: (component: ComponentSchema, parent: ComponentSchema | undefined) => void | boolean,
  registry: ComponentRegistry = defaultRegistry,
  parent?: ComponentSchema,
): void {
  for (const component of components ?? []) {
    if (!component || typeof component !== 'object') continue;
    const stop = fn(component, parent);
    if (stop === true) continue;
    const def = registry.get(component.type);
    for (const list of def.children?.(component) ?? []) eachComponent(list, fn, registry, component);
  }
}

/**
 * lodash defaultsDeep semantics without cloning the whole defaults object per component:
 * a key is filled only when undefined; plain objects merge recursively; arrays merge index
 * by index (as lodash does); only the values actually copied in are cloned.
 */
export function fillDefaults(target: Record<string, unknown> | unknown[], source: Record<string, unknown> | unknown[]): void {
  const t = target as Record<string, unknown>;
  for (const [key, sv] of Object.entries(source)) {
    const tv = t[key];
    if (tv === undefined) {
      t[key] = sv !== null && typeof sv === 'object' ? cloneJson(sv) : sv;
    } else if ((isPlainObject(tv) && isPlainObject(sv)) || (Array.isArray(tv) && Array.isArray(sv))) {
      fillDefaults(tv as Record<string, unknown>, sv as Record<string, unknown>);
    }
  }
}

function withDefaults(component: ComponentSchema, registry: ComponentRegistry): ComponentSchema {
  const def = registry.get(component.type);
  // Children are defaulted separately below so each gets its own type's defaults.
  fillDefaults(component as Record<string, unknown>, def.schema);
  const merged = component;
  if (def.kind === 'layout' && component.type === 'tabs') {
    merged.components = (merged.components as unknown as Array<{ components?: ComponentSchema[] }>).map((tab) => ({
      ...tab,
      components: (tab.components ?? []).map((c) => withDefaults(c, registry)),
    })) as unknown as ComponentSchema[];
  } else if (component.type === 'columns') {
    merged.columns = (merged.columns ?? []).map((col) => ({ ...col, components: (col.components ?? []).map((c) => withDefaults(c, registry)) }));
  } else if (component.type === 'table') {
    merged.rows = (merged.rows ?? []).map((row) => row.map((cell) => ({ ...cell, components: (cell.components ?? []).map((c) => withDefaults(c, registry)) })));
  } else if (component.type === 'datamap' && merged.valueComponent) {
    merged.valueComponent = withDefaults(merged.valueComponent, registry);
  } else if (Array.isArray(merged.components)) {
    merged.components = merged.components.map((c) => withDefaults(c, registry));
  }
  return merged;
}

export function loadForm(schema: FormSchema, registry: ComponentRegistry = defaultRegistry): LoadedForm {
  const pristine = cloneJson(schema);
  const form = cloneJson(schema);
  if (form.display === 'pdf') {
    // PDF forms are out of scope for v1 (spec section 3): render as a plain form and warn.
    console.warn('[formx] display "pdf" is not supported in v1; rendering as "form".');
  }
  form.components = (form.components ?? []).map((c) => withDefaults(c, registry));
  return { form, pristine };
}

/**
 * Form.io's getModifiedSchema: the keys of `schema` that differ from `defaults`.
 * type, key, label, input and tableView are always kept at the top level.
 */
export function getModifiedSchema(schema: Record<string, unknown>, defaults: Record<string, unknown>, recursion = false): Record<string, unknown> {
  const modified: Record<string, unknown> = {};
  if (!defaults) return schema;
  for (const [key, val] of Object.entries(schema)) {
    if (!Array.isArray(val) && isPlainObject(val) && Object.prototype.hasOwnProperty.call(defaults, key)) {
      const sub = getModifiedSchema(val, (defaults[key] ?? {}) as Record<string, unknown>, true);
      if (Object.keys(sub).length) modified[key] = sub;
    } else if (Array.isArray(val)) {
      if (val.length !== 0 && !isEqual(val, defaults[key])) modified[key] = val;
    } else if (
      (!recursion && ['type', 'key', 'label', 'input', 'tableView'].includes(key)) ||
      (val !== '' && !Object.prototype.hasOwnProperty.call(defaults, key)) ||
      (val !== '' && val !== defaults[key]) ||
      (defaults[key] && val !== defaults[key])
    ) {
      modified[key] = val;
    }
  }
  return modified;
}

/** Strips defaults from every component, recursively, for saving (builder save path). */
export function stripDefaults(schema: FormSchema, registry: ComponentRegistry = defaultRegistry): FormSchema {
  const strip = (c: ComponentSchema): ComponentSchema => {
    const def = registry.get(c.type);
    const out = getModifiedSchema(c as Record<string, unknown>, def.schema) as ComponentSchema;
    if (c.type === 'tabs') {
      out.components = ((c.components ?? []) as unknown as Array<{ components?: ComponentSchema[] }>).map((t) => ({ ...t, components: (t.components ?? []).map(strip) })) as unknown as ComponentSchema[];
    } else if (c.type === 'columns' && c.columns) {
      out.columns = c.columns.map((col) => ({ ...col, components: (col.components ?? []).map(strip) }));
    } else if (c.type === 'table' && c.rows) {
      out.rows = c.rows.map((r) => r.map((cell) => ({ ...cell, components: (cell.components ?? []).map(strip) })));
    } else if (Array.isArray(c.components)) {
      out.components = c.components.map(strip);
    }
    return out;
  };
  return { ...schema, components: schema.components.map(strip) };
}
