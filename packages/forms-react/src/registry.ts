import { createElement, lazy, Suspense, type ComponentType } from 'react';
import { defaultRegistry, type ColumnKind, type ComponentRegistry, type ComponentSchema, type FieldState, type Node, type RegisterableDefinition } from '@formx/forms-core';

/** Props every component render function receives. */
export interface ComponentRenderProps {
  node: Node;
  state: FieldState;
}

/** Optional grid hooks (spec section 11 / 13); consumed by @formx/forms-grid. */
export interface CellHooks {
  /** How a cell shows its value when not editing (Data Sheet). */
  render?: ComponentType<{ value: unknown; node: Node }>;
  /** The editor a Data Sheet cell opens (the component itself is used when absent). */
  edit?: ComponentType<CellEditorProps>;
  /** Which filter operators the column offers (default: from the component's editor kind). */
  filterKind?: ColumnKind;
  filter?: (value: unknown, query: string) => boolean;
  sort?: (a: unknown, b: unknown) => number;
  exportValue?: (value: unknown) => string;
}

/** A custom Data Sheet cell editor: show `value`, call `commit` to write, `cancel` to leave. */
export interface CellEditorProps {
  value: unknown;
  schema: ComponentSchema;
  commit: (value: unknown) => void;
  cancel: () => void;
}

/** One settings tab: plain form JSON whose keys are paths in the component's schema ("formx.rating.max"). */
export interface EditFormTab {
  key: string;
  label: string;
  components: ComponentSchema[];
}

/**
 * A component's settings in the builder (spec section 11). `tabs` adds tabs of its own, `add`
 * appends fields to a built-in tab, `hide` removes built-in tabs. Form.io's editForm() result
 * ({ components: [{ type: 'tabs', components: [{ key, label, components }] }] }) is accepted too.
 */
export interface EditFormSpec {
  tabs?: EditFormTab[];
  add?: Partial<Record<'display' | 'data' | 'validation' | 'api' | 'conditional' | 'logic' | 'layout', ComponentSchema[]>>;
  hide?: Array<'display' | 'data' | 'validation' | 'api' | 'conditional' | 'logic' | 'layout' | 'features' | 'json'>;
}

/**
 * A component definition for React (spec section 11): the core definition (schema,
 * emptyValue, normalize, validate, toString) plus a function component to render it.
 * Plain data; no classes.
 */
interface ReactComponentBase extends RegisterableDefinition {
  builder?: { title: string; group: string; icon?: string; weight?: number; description?: string };
  editForm?: EditFormSpec | (() => unknown);
  cell?: CellHooks;
}

export interface ReactComponentDefinition extends ReactComponentBase {
  render: ComponentType<ComponentRenderProps>;
}

/** What defineComponent takes: `render`, or `load` to fetch the component when a form first uses it. */
export interface ComponentInput extends ReactComponentBase {
  render?: ComponentType<ComponentRenderProps>;
  load?: () => Promise<{ default: ComponentType<ComponentRenderProps> } | ComponentType<ComponentRenderProps>>;
}

export interface ReactComponentRegistry {
  get(type: string): ReactComponentDefinition | undefined;
  register(defs: ReactComponentDefinition | ReactComponentDefinition[]): void;
  types(): string[];
  /** The core registry the engine uses; register() keeps both in step. */
  core: ComponentRegistry;
}

export function createReactRegistry(core: ComponentRegistry = defaultRegistry): ReactComponentRegistry {
  const map = new Map<string, ReactComponentDefinition>();
  return {
    core,
    get: (type) => map.get(type),
    types: () => [...map.keys()].sort(),
    register(input) {
      for (const def of Array.isArray(input) ? input : [input]) {
        if (typeof def === 'function') {
          throw new Error('registerComponents accepts definition objects only; classes are not supported (see the porting guide, spec section 11).');
        }
        if (!def || typeof def.type !== 'string' || (typeof def.render !== 'function' && typeof def.render !== 'object')) {
          throw new Error(`registerComponents: "${String((def as { type?: unknown })?.type)}" needs a type and a render (or load) function.`);
        }
        map.set(def.type, def);
        // Built-in types already have exact Form.io core defaults; only custom types register there.
        if (!core.has(def.type) || def.schema || def.normalize || def.validate || def.emptyValue) {
          const { render: _r, builder: _b, editForm: _e, cell: _c, load: _l, ...coreDef } = def as ReactComponentDefinition & { load?: unknown };
          core.register(coreDef);
        }
      }
    },
  };
}

type Preloadable = ComponentType<ComponentRenderProps> & { preload?: () => Promise<unknown>; isLoaded?: () => boolean };

/**
 * A render function that loads its component the first time it is shown (or preload() is
 * called). Once loaded it renders directly, with no Suspense round.
 */
function lazyRender(load: NonNullable<ComponentInput['load']>): Preloadable {
  let loaded: ComponentType<ComponentRenderProps> | null = null;
  let pending: Promise<ComponentType<ComponentRenderProps>> | null = null;
  const fetch = () =>
    (pending ??= load().then((m) => {
      loaded = typeof m === 'function' || !('default' in m) ? (m as ComponentType<ComponentRenderProps>) : m.default;
      return loaded;
    }));
  const Lazy = lazy(() => fetch().then((c) => ({ default: c })));
  const Render: Preloadable = (p: ComponentRenderProps) =>
    loaded ? createElement(loaded, p) : createElement(Suspense, { fallback: createElement('div', { className: 'vf-loading', 'aria-busy': true }) }, createElement(Lazy, p));
  Render.preload = fetch;
  Render.isLoaded = () => loaded !== null;
  return Render;
}

/**
 * Loads components defined with `load` ahead of time: the given types, or every one in the
 * registry. Forms do this for the types they use when they get their schema; an app can call it
 * at idle time, and tests before rendering.
 */
export async function preloadComponents(registry: ReactComponentRegistry, types?: Iterable<string>): Promise<void> {
  const list = types ? [...types] : registry.types();
  await Promise.all(list.map((t) => (registry.get(t)?.render as Preloadable | undefined)?.preload?.()));
}

/** True when every given type can render without loading code first. */
export function componentsLoaded(registry: ReactComponentRegistry, types: Iterable<string>): boolean {
  for (const t of types) {
    const render = registry.get(t)?.render as Preloadable | undefined;
    if (render?.isLoaded && !render.isLoaded()) return false;
  }
  return true;
}

/**
 * Defines a component. The returned object is what `registerComponents` takes and what
 * the builder palette lists. Schema `type` names and data shapes of existing Form.io
 * custom components stay the same, so stored forms need no migration. Pass `load` instead of
 * `render` to fetch the component only when a form first shows it.
 */
export function defineComponent<T extends ComponentInput>(def: T): T & ReactComponentDefinition {
  if (def.render || !def.load) return def as T & ReactComponentDefinition;
  return { ...def, render: lazyRender(def.load) } as T & ReactComponentDefinition;
}
