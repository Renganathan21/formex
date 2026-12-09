import { useCallback, useEffect, useRef, useSyncExternalStore, useContext } from 'react';
import type { FieldState, FormError, Node, RenderMode } from '@formx/forms-core';
import { NodeContext, RowContext, useFormContext, type FormContextValue } from './context.js';

/**
 * Hooks for components (spec section 7: useField replaces this.dataValue / setValue,
 * useForm / useRow / useScope replace this.root / this.row). Every hook reads the
 * headless store through useSyncExternalStore with a per-node selector, so a change
 * re-renders only the fields whose state changed.
 */

const EMPTY_STATE: FieldState = { schema: { type: 'unknown', key: '' }, value: undefined, visible: false, disabled: true, required: false, errors: [], dirty: false };

export function useForm(): FormContextValue {
  return useFormContext();
}

/** State of one component instance, by node (preferred) or by path / key. */
export function useNodeState(nodeOrPath: Node | string): FieldState {
  const { engine } = useFormContext();
  const id = typeof nodeOrPath === 'string' ? nodeOrPath : nodeOrPath.id;
  const get = useCallback(() => engine.getField(id) ?? EMPTY_STATE, [engine, id]);
  return useSyncExternalStore(engine.subscribe, get, get);
}

export interface UseFieldResult extends FieldState {
  setValue(value: unknown): void;
  /** Marks the field touched (validateOn: "blur"). */
  touch(): void;
  error: string | undefined;
  schema: FieldState['schema'];
  path: string;
}

/**
 * The field a custom component renders. Inside a definition's render function, call it
 * with no argument; elsewhere pass a path or key.
 */
export function useField(pathOrNode?: string | Node): UseFieldResult {
  const ctx = useFormContext();
  const ownNode = useContext(NodeContext);
  const node = pathOrNode === undefined ? ownNode : typeof pathOrNode === 'string' ? (ctx.engine.getNode(pathOrNode) ?? null) : pathOrNode;
  const id = node?.id ?? (typeof pathOrNode === 'string' ? pathOrNode : '');
  const state = useNodeState(id);
  const path = node?.pathStr ?? id;
  const validateOn = (state.schema.validateOn as string | undefined) ?? ctx.options.validateOn ?? 'change';
  const setValue = useCallback(
    (value: unknown) => ctx.engine.setValue(path, value, { userEdit: true, markDirty: validateOn !== 'blur' }),
    [ctx.engine, path, validateOn],
  );
  const touch = useCallback(() => ctx.engine.touch(path), [ctx.engine, path]);
  return { ...state, setValue, touch, error: state.errors[0]?.message, path };
}

/** The data object of the closest row (datagrid / editgrid row, container), or root data. */
export function useRow(): Record<string, unknown> {
  const { engine } = useFormContext();
  const node = useContext(RowContext);
  const get = useCallback(() => {
    const data = engine.getData();
    const scope = node?.rowScopes[0];
    if (!scope?.length) return data;
    let cur: unknown = data;
    for (const s of scope) cur = (cur as Record<string | number, unknown> | undefined)?.[s];
    return (cur ?? {}) as Record<string, unknown>;
  }, [engine, node]);
  return useSyncExternalStore(engine.subscribe, get, get);
}

/** Row scope info: enclosing row paths and indexes, innermost first (spec section 14, rows[]). */
export function useScope(): { rowIndexes: number[]; rowPaths: string[] } {
  const node = useContext(RowContext);
  return {
    rowIndexes: node?.rowIndexes ?? [],
    rowPaths: (node?.rowScopes ?? []).map((s) => s.map((x) => (typeof x === 'number' ? `[${x}]` : `.${x}`)).join('').replace(/^\./, '')),
  };
}

export function useFormMode(): RenderMode {
  return useFormContext().mode;
}

/** The whole submission data; re-renders on every change (use sparingly). */
export function useFormData(): Record<string, unknown> {
  const { engine } = useFormContext();
  return useSyncExternalStore(engine.subscribe, engine.getData, engine.getData);
}

export function useFormErrors(): FormError[] {
  const { engine } = useFormContext();
  return useSyncExternalStore(engine.subscribe, engine.getErrors, engine.getErrors);
}

/**
 * Evaluates an expression (JS, JSON Logic or $expr) against the current component's
 * context and re-evaluates when the form changes. Primitive results only re-render when
 * they change; object results are compared by JSON.
 */
export function useEvaluate(expression: unknown): unknown {
  const { engine } = useFormContext();
  const node = useContext(NodeContext);
  const cache = useRef<{ version: number; json: string; value: unknown } | null>(null);
  const get = useCallback(() => {
    const version = engine.getVersion();
    const hit = cache.current;
    if (hit && hit.version === version) return hit.value;
    const value = engine.evaluate(expression, node?.id, 'value');
    const json = JSON.stringify(value) ?? 'undefined';
    if (hit && hit.json === json) {
      cache.current = { ...hit, version };
      return hit.value;
    }
    cache.current = { version, json, value };
    return value;
  }, [engine, node, expression]);
  return useSyncExternalStore(engine.subscribe, get, get);
}

/** Subscribes to a form event (change, submit, customEvent, …) for the component's lifetime. */
export function useFormEvent(name: string, handler: (payload: unknown) => void): void {
  const { engine } = useFormContext();
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => engine.on(name, (p) => ref.current(p)), [engine, name]);
}
