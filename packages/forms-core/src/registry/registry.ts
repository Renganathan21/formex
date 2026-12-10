import type { ComponentSchema } from '../types.js';
import type { FeatureDescriptor } from '../features.js';
import { GRID_VIEW_FEATURES, INPUT_FEATURES, ROW_FEATURES, SELECT_FEATURES, TEXT_INPUT_TYPES } from './builtin-features.js';
import { FORMIO_DEFAULTS } from './formio-defaults.js';

/**
 * How a component participates in the data tree (spec section 5):
 *  - input      writes data[key]
 *  - button     an input that writes `false` (Form.io stores button state)
 *  - layout     writes nothing; children write to the parent scope
 *  - content    writes nothing and has no children (htmlelement, content)
 *  - container  data[key] is an object; children write into it
 *  - array      data[key] is an array of row objects (datagrid, editgrid)
 *  - map        data[key] is { [userKey]: value } (datamap)
 *  - form       nested form: data[key] = { data: {...} }
 */
export type ComponentKind = 'input' | 'button' | 'layout' | 'content' | 'container' | 'array' | 'map' | 'form';

/**
 * A component definition is plain data plus functions (spec section 11). The core
 * reads the fields below; form view packages add their own (render, editForm, builder,
 * cell) and the core passes them through untouched.
 */
export interface ComponentDefinition {
  type: string;
  kind: ComponentKind;
  /** Default schema merged under every instance (Form.io Component.schema()). */
  schema: Record<string, unknown>;
  /** Value of an empty field. */
  emptyValue?: (schema: ComponentSchema) => unknown;
  /** Whether a new form writes emptyValue into data (Form.io writes '' but not null). */
  writesEmptyOnLoad?: boolean;
  /** Child component lists, for anything that nests components. */
  children?: (schema: ComponentSchema) => ComponentSchema[][];
  /** Normalises a value on every write (e.g. PickList relateDisplay). */
  normalize?: (value: unknown, schema: ComponentSchema) => unknown;
  /** Component-specific emptiness for `required` (defaults to the generic rule). */
  isEmpty?: (value: unknown, schema: ComponentSchema) => boolean;
  /** Display text for grids and export. */
  toString?: (value: unknown, schema: ComponentSchema) => string;
  /** Extra validation: return true or an error message. */
  validate?: (value: unknown, context: { data: unknown; row: unknown; schema: ComponentSchema }) => true | string;
  /** Which filter operators a grid column of this type offers (default: from its editor). */
  filterKind?: 'text' | 'number' | 'date' | 'boolean' | 'choice';
  /** Switchable behaviours (grid add / remove, …), configured app → form → component (features.ts). */
  features?: FeatureDescriptor[];
  [extra: string]: unknown;
}

const LAYOUT = new Set(['panel', 'fieldset', 'columns', 'table', 'tabs', 'well']);
const CONTENT = new Set(['htmlelement', 'content']);
const ARRAY = new Set(['datagrid', 'editgrid', 'dynamicWizard', 'datatable']);

function kindOf(type: string): ComponentKind {
  if (LAYOUT.has(type)) return 'layout';
  if (CONTENT.has(type)) return 'content';
  if (ARRAY.has(type)) return 'array';
  if (type === 'container') return 'container';
  if (type === 'datamap') return 'map';
  if (type === 'form') return 'form';
  if (type === 'button') return 'button';
  return 'input';
}

function childrenOf(type: string): (schema: ComponentSchema) => ComponentSchema[][] {
  switch (type) {
    case 'columns':
      return (s) => (s.columns ?? []).map((c) => c.components ?? []);
    case 'table':
      return (s) => (s.rows ?? []).flatMap((row) => row.map((cell) => cell.components ?? []));
    case 'tabs':
      // Tab entries ({ key, label, components }) are not components themselves.
      return (s) => ((s.components ?? []) as unknown as Array<{ components?: ComponentSchema[] }>).map((t) => t.components ?? []);
    case 'datamap':
      return (s) => (s.valueComponent ? [[s.valueComponent]] : []);
    default:
      return (s) => (Array.isArray(s.components) ? [s.components] : []);
  }
}

/**
 * Empty values Form.io could not report under jsdom (datetime needs flatpickr, signature
 * needs canvas). Taken from @formio/core getEmptyValue; verified in the browser in phase 2.
 */
const EMPTY_OVERRIDES: Record<string, { emptyValue: unknown; writes: boolean }> = {
  datetime: { emptyValue: '', writes: true },
  signature: { emptyValue: '', writes: true },
};

function builtIn(type: string): ComponentDefinition {
  const generated = FORMIO_DEFAULTS[type];
  const override = EMPTY_OVERRIDES[type];
  const baseEmpty = override ? override.emptyValue : generated?.emptyValue ?? null;
  const writes = override ? override.writes : generated ? generated.onLoad !== 'absent' : false;
  const def: ComponentDefinition = {
    type,
    kind: kindOf(type),
    schema: (generated?.schema ?? { type, input: true }) as Record<string, unknown>,
    writesEmptyOnLoad: writes,
    children: childrenOf(type),
  };
  switch (type) {
    case 'selectboxes':
      // { [value]: false } for every option.
      def.emptyValue = (s) => Object.fromEntries(((s.values as Array<{ value: string }>) ?? []).map((v) => [v.value, false]));
      break;
    case 'datagrid':
      def.emptyValue = (s) => (s.initEmpty ? [] : [{}]);
      break;
    case 'select':
      def.emptyValue = (s) => (s.multiple ? [] : '');
      break;
    default:
      def.emptyValue = () => (baseEmpty && typeof baseEmpty === 'object' ? structuredClone(baseEmpty) : baseEmpty);
  }
  if (type === 'datagrid' || type === 'editgrid') def.features = [...ROW_FEATURES, ...GRID_VIEW_FEATURES];
  if (TEXT_INPUT_TYPES.includes(type)) def.features = INPUT_FEATURES;
  if (type === 'select') def.features = SELECT_FEATURES;
  return def;
}

/** What callers pass to register(): only `type` is required. */
export type RegisterableDefinition = Partial<ComponentDefinition> & { type: string };

export interface ComponentRegistry {
  get(type: string): ComponentDefinition;
  has(type: string): boolean;
  register(defs: RegisterableDefinition | RegisterableDefinition[]): void;
  types(): string[];
}

/** The fallback for a type nobody registered: keep the JSON, infer behaviour from it. */
function unknownDefinition(type: string): ComponentDefinition {
  return {
    type,
    kind: 'input',
    schema: { type, input: true },
    writesEmptyOnLoad: false,
    emptyValue: () => null,
    children: (s) => (Array.isArray(s.components) ? [s.components] : []),
    unknown: true,
  };
}

/** Kind for an unregistered type, read from its own schema. */
export function inferKind(schema: ComponentSchema): ComponentKind {
  if (Array.isArray(schema.components)) {
    if (schema.input === false || schema.input === undefined) return 'layout';
    return schema.tree ? 'container' : 'layout';
  }
  return schema.input === false ? 'content' : 'input';
}

/**
 * A registered component's own functions cannot break the engine: one that throws is logged,
 * and the engine carries on with a safe result (the value unchanged, no extra error, the plain
 * text, the generic empty rule). A validate that throws reports a field error instead.
 */
function guard(def: RegisterableDefinition): RegisterableDefinition {
  const out: RegisterableDefinition = { ...def };
  const warn = (fn: string, e: unknown) => {
    if (typeof console !== 'undefined') console.error(`FormX: ${def.type}.${fn} threw.`, e);
  };
  const wrap = <A extends unknown[], R>(name: string, fn: ((...a: A) => R) | undefined, fallback: (...a: A) => R) =>
    fn
      ? (...a: A): R => {
          try {
            return fn(...a);
          } catch (e) {
            warn(name, e);
            return fallback(...a);
          }
        }
      : undefined;
  const set = <K extends 'normalize' | 'validate' | 'emptyValue' | 'toString' | 'isEmpty'>(k: K, v: ComponentDefinition[K] | undefined) => {
    if (v) (out as Record<string, unknown>)[k] = v;
  };
  set('normalize', wrap('normalize', def.normalize, (v) => v));
  set('validate', wrap('validate', def.validate, () => `${String(def.type)} could not check this value.`));
  set('emptyValue', wrap('emptyValue', def.emptyValue, () => null));
  set('toString', wrap('toString', Object.hasOwn(def, 'toString') ? (def.toString as ComponentDefinition['toString']) : undefined, (v) => (v === null || v === undefined ? '' : String(v))));
  set('isEmpty', wrap('isEmpty', def.isEmpty, (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)));
  return out;
}

export function createRegistry(): ComponentRegistry {
  const defs = new Map<string, ComponentDefinition>();
  for (const type of Object.keys(FORMIO_DEFAULTS)) defs.set(type, builtIn(type));
  for (const type of Object.keys(EMPTY_OVERRIDES)) if (!defs.has(type)) defs.set(type, builtIn(type));
  // Legacy alias: resource = select with dataSrc "resource" (spec section 5).
  defs.set('resource', { ...builtIn('select'), type: 'resource' });

  return {
    get(type) {
      return defs.get(type) ?? unknownDefinition(type);
    },
    has: (type) => defs.has(type),
    register(input) {
      for (const raw of Array.isArray(input) ? input : [input]) {
        if (typeof raw === 'function') {
          throw new Error(
            `registerComponents received a class for "${(raw as { name?: string }).name}". FormX accepts definition objects only; see the porting guide (spec section 11).`,
          );
        }
        const def = guard(raw);
        const base = defs.get(def.type);
        const emptyValue = def.emptyValue ?? base?.emptyValue ?? (() => null);
        defs.set(def.type, {
          ...base,
          ...def,
          kind: def.kind ?? base?.kind ?? 'input',
          children: def.children ?? base?.children ?? childrenOf(def.type),
          emptyValue,
          writesEmptyOnLoad: def.writesEmptyOnLoad ?? base?.writesEmptyOnLoad ?? emptyValue({} as ComponentSchema) !== null,
          schema: { ...(base?.schema ?? {}), ...(def.schema ?? {}), type: def.type },
        });
      }
    },
    types: () => [...defs.keys()].sort(),
  };
}

/** Process-wide default registry. Hosts that need isolation create their own. */
export const defaultRegistry: ComponentRegistry = createRegistry();

/**
 * Defines a component (spec section 11). Plain data; the core merges base defaults.
 * Returns the definition so packages can export it and register it later.
 */
export function defineComponent<T extends Partial<ComponentDefinition> & { type: string }>(def: T): T & ComponentDefinition {
  return { kind: 'input', schema: {}, ...def } as T & ComponentDefinition;
}

export function registerComponents(defs: RegisterableDefinition | RegisterableDefinition[], registry: ComponentRegistry = defaultRegistry): void {
  registry.register(defs);
}
