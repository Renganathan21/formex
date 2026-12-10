import { createElement, useCallback, useMemo, useSyncExternalStore, type ComponentType } from 'react';
import type { CascadeConfig, CascadeParent, ComponentSchema, Node } from '@formx/forms-core';
import { useFormContext } from '../context.js';
import type { ComponentRenderProps } from '../registry.js';

/**
 * Cascading selects (formx.cascade): a select whose options depend on other fields. Each
 * dropdown stays its own component; this hook reads its parents' values (the same grid row
 * first) and returns the schema to render with:
 *
 * - a required parent is empty: no options, disabled, "Choose Country first";
 * - URL source: each parent's value is sent as a query parameter (param, default the key), or
 *   fills {{ cascade.<param> }} in the URL or body;
 * - values / JSON source: only options whose `match` property (default "parent") equals the
 *   parent's value are listed; options without that property are listed for every parent.
 *
 * Clearing the value when a parent changes is the engine's job (it treats the parents as
 * refresh triggers), so it also happens without a form view and runs down the whole chain.
 */

export interface CascadeState {
  /** The schema to render with (filtered list, parameters added, or empty while waiting). */
  schema: ComponentSchema;
  /** A required parent has no value yet. */
  waiting: boolean;
}

const none = () => () => undefined;
const isEmpty = (v: unknown) => v === '' || v === null || v === undefined || (Array.isArray(v) && v.length === 0);

/** The value a parent sends: arrays joined by commas, objects by id / value. */
function scalar(v: unknown): string {
  if (Array.isArray(v)) return v.map(scalar).join(',');
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return scalar(o.id ?? o.value ?? o._id ?? JSON.stringify(o));
  }
  // A value never becomes a template.
  return v === null || v === undefined ? '' : String(v).replace(/\{\{|\}\}/g, '');
}

const paramOf = (p: CascadeParent) => p.param || p.field.split('.').pop() || p.field;

/** Whether an option item belongs to the parent's value (any of them for a multiple parent). */
function belongs(item: unknown, prop: string, parent: unknown): boolean {
  const own = item && typeof item === 'object' ? (item as Record<string, unknown>)[prop] : undefined;
  if (isEmpty(own)) return true;
  const wanted = (Array.isArray(parent) ? parent : [parent]).map(scalar);
  const mine = (Array.isArray(own) ? own : [own]).map(scalar);
  return mine.some((m) => wanted.includes(m));
}

const fill = (text: string, vars: Record<string, string>, encode: boolean) =>
  text.replace(/\{\{\s*cascade\.([\w$]+)\s*\}\}/g, (_m, name: string) => {
    const v = vars[name] ?? '';
    return encode ? encodeURIComponent(v) : v;
  });

export function useCascade(node: Node, schema: ComponentSchema): CascadeState | null {
  const { engine, translator } = useFormContext();
  const cfg = schema.formx?.cascade as CascadeConfig | undefined;
  const parents = useMemo(() => (Array.isArray(cfg?.dependsOn) ? cfg.dependsOn.filter((p) => p && typeof p.field === 'string' && p.field !== '') : []), [cfg]);
  // The parents' paths and values; a new string only when one of them changes.
  const get = useCallback(() => (parents.length ? JSON.stringify(parents.map((p) => engine.lookup(node.id, p.field))) : ''), [parents, engine, node.id]);
  const snapshot = useSyncExternalStore(parents.length ? engine.subscribe : none, get, get);

  return useMemo((): CascadeState | null => {
    if (!snapshot) return null;
    const found = JSON.parse(snapshot) as Array<{ path: string; value: unknown }>;
    const missing = parents.findIndex((p, i) => !p.optional && isEmpty(found[i]?.value));
    if (missing >= 0) {
      const parentLabel = String(engine.getNode(found[missing]!.path)?.schema.label ?? parents[missing]!.field);
      const text = cfg?.waitText ? engine.interpolate(cfg.waitText, node.id, { parent: translator.t(parentLabel) }) : `${translator.t('Choose')} ${translator.t(parentLabel)} ${translator.t('first')}`;
      return { waiting: true, schema: { ...schema, dataSrc: 'values', data: { values: [] }, values: [], placeholder: text } };
    }
    const src = String(schema.dataSrc ?? 'values');
    const data = (schema.data ?? {}) as Record<string, unknown>;
    if (src === 'url') {
      const vars: Record<string, string> = {};
      parents.forEach((p, i) => {
        if (!isEmpty(found[i]?.value)) vars[paramOf(p)] = scalar(found[i]!.value);
      });
      const url = String(data.url ?? '');
      const request = (schema.formx?.request ?? {}) as { params?: Array<{ key: string; value: string }>; body?: string };
      const body = typeof request.body === 'string' ? request.body : undefined;
      const inline = `${url} ${body ?? ''}`;
      // Parents not placed in the URL or body go as query parameters.
      const params = Object.entries(vars)
        .filter(([k]) => !new RegExp(`\\{\\{\\s*cascade\\.${k.replace(/[$]/g, '\\$')}\\s*\\}\\}`).test(inline))
        .map(([key, value]) => ({ key, value }));
      return {
        waiting: false,
        schema: {
          ...schema,
          data: { ...data, url: fill(url, vars, true) },
          formx: { ...schema.formx, request: { ...request, params: [...(request.params ?? []), ...params], ...(body !== undefined ? { body: fill(body, vars, false) } : {}) } },
        },
      };
    }
    if (src === 'values' || src === 'json') {
      const keep = (item: unknown) => parents.every((p, i) => p.optional && isEmpty(found[i]?.value) ? true : belongs(item, p.match || 'parent', found[i]?.value));
      if (src === 'values') return { waiting: false, schema: { ...schema, data: { ...data, values: ((data.values as unknown[]) ?? []).filter(keep) } } };
      let items: unknown = data.json;
      if (typeof items === 'string') {
        try {
          items = JSON.parse(items);
        } catch {
          items = [];
        }
      }
      return { waiting: false, schema: { ...schema, data: { ...data, json: (Array.isArray(items) ? items : []).filter(keep) } } };
    }
    // Custom options read the data themselves.
    return { waiting: false, schema };
  }, [snapshot, parents, schema, cfg, engine, node.id, translator]);
}

/**
 * A select with formx.cascade: renders `render` (the select itself) with the cascade's schema,
 * disabled while a parent is empty. Loaded only by forms that use cascading selects.
 */
export function CascadeSelect({ render, ...props }: ComponentRenderProps & { render: ComponentType<ComponentRenderProps> }) {
  const cascade = useCascade(props.node, props.state.schema);
  return createElement(render, cascade ? { node: props.node, state: { ...props.state, schema: cascade.schema, disabled: props.state.disabled || cascade.waiting } } : props);
}
