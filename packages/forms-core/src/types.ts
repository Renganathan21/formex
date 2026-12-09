/**
 * Schema and runtime types. Key names, types and meanings follow Form.io 5 exactly
 * (spec sections 3–5); FormX-only keys live under `formx` (spec section 1, rule 4).
 */

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type DataObject = Record<string, unknown>;

/** A JS string, a JSON Logic object, or the unified `$expr` wrapper (spec 8.4). */
export type Expression = string | Record<string, unknown> | UnifiedExpression;

export interface UnifiedExpression {
  $expr: {
    lang: 'jsonlogic' | 'js' | 'formula';
    code?: string;
    logic?: unknown;
    deps?: string[];
    returns?: 'value' | 'show' | 'valid' | 'result' | 'values' | 'schema';
  };
}

export interface SimpleCondition {
  component: string;
  operator: string;
  value?: unknown;
}

export interface Conditional {
  show?: boolean | string | null;
  when?: string | null;
  eq?: unknown;
  json?: unknown;
  conjunction?: 'all' | 'any';
  conditions?: SimpleCondition[];
}

export interface LogicTrigger {
  type: 'simple' | 'javascript' | 'json' | 'event';
  simple?: Conditional;
  javascript?: string;
  json?: unknown;
  event?: string;
}

export interface LogicAction {
  name?: string;
  type: 'property' | 'value' | 'mergeComponentSchema' | 'customAction';
  property?: { label?: string; value: string; type: 'boolean' | 'string' };
  state?: boolean | string;
  text?: string;
  value?: Expression;
  schemaDefinition?: string;
  customAction?: string;
}

export interface LogicRule {
  name?: string;
  trigger: LogicTrigger;
  actions: LogicAction[];
}

/** formx.triggers (spec 8.8). */
export interface TriggerConfig {
  recalculate?: { on?: string[]; when?: Expression };
  redraw?: { on?: string[] };
  refresh?: { on?: string[]; clearValue?: boolean };
  logic?: { source?: 'selfUserEdit' | 'anyUserEdit' | 'any' };
  except?: string[];
  debounceMs?: number;
}

export interface ModeOverride {
  calculate?: boolean;
  logic?: boolean;
  conditional?: boolean;
  persist?: boolean;
  calculateOnLoad?: 'never' | 'ifEmpty' | 'always';
}

export type ModeOverrides = Partial<Record<RenderMode, ModeOverride>>;

export interface FormXComponentExtension {
  modes?: ModeOverrides;
  triggers?: TriggerConfig;
  calculateValue?: Expression;
  customDefaultValue?: Expression;
  sync?: SyncConfig;
  cascade?: CascadeConfig;
  [key: string]: unknown;
}

/**
 * formx.cascade on a select: its options depend on other fields (Country → State → City). Each
 * dropdown stays its own component; a chain is each one depending on the one before. While a
 * required parent is empty the select is disabled ("Choose Country first"); when a parent
 * changes, its value is cleared, and so down the chain.
 */
export interface CascadeConfig {
  dependsOn: CascadeParent[];
  /** Clear the value when a parent changes. Default true. */
  clear?: boolean;
  /** Shown while a parent is empty. Default "Choose {{ parent }} first". */
  waitText?: string;
}

export interface CascadeParent {
  /** Key or path of the parent field; inside a grid row the same row's field comes first. */
  field: string;
  /** URL sources: the query parameter that carries the parent's value (default: the field key). Also {{ cascade.<param> }} in the URL. */
  param?: string;
  /** Values and JSON lists: the option property that must equal the parent's value (default "parent"). Options without it are listed for every value. */
  match?: string;
  /** The select works without this parent (no parameter is sent while it is empty). */
  optional?: boolean;
}

/**
 * formx.sync on a component inside a grid row (datagrid, editgrid, Data Sheet): a user edit
 * of this cell is copied to the same cell of every other row whose `matchOn` fields equal the
 * edited row's. Example: Final ROE with matchOn ["currencyName", "status"] gives every INR /
 * Open row the same ROE. Copies are part of the same change (one recalculation, one undo).
 */
export interface SyncConfig {
  /** Row-relative paths that must be equal ("currencyName", "Currency_7", "acc.status"). Objects compare by `id`, else by value. */
  matchOn: string[];
  /** Leave rows whose target cell is disabled or hidden (logic, calculation lock). Default true. */
  skipDisabled?: boolean;
  /** Also copy when the edit comes from the API or a paste, not only typing. Default true. */
  onApiEdits?: boolean;
}

export interface ComponentSchema {
  type: string;
  key: string;
  label?: string;
  input?: boolean;
  hidden?: boolean;
  disabled?: boolean;
  multiple?: boolean;
  defaultValue?: unknown;
  customDefaultValue?: Expression;
  calculateValue?: Expression;
  allowCalculateOverride?: boolean;
  clearOnHide?: boolean;
  persistent?: boolean | 'client-only';
  conditional?: Conditional;
  customConditional?: string;
  logic?: LogicRule[];
  validate?: Record<string, unknown>;
  errors?: Record<string, string>;
  errorLabel?: string;
  validateWhenHidden?: boolean;
  redrawOn?: string | string[];
  refreshOn?: string | string[];
  clearOnRefresh?: boolean;
  components?: ComponentSchema[];
  columns?: Array<{ components: ComponentSchema[]; [key: string]: unknown }>;
  rows?: Array<Array<{ components: ComponentSchema[]; [key: string]: unknown }>>;
  valueComponent?: ComponentSchema;
  formx?: FormXComponentExtension;
  [key: string]: unknown;
}

export interface FormSchema {
  components: ComponentSchema[];
  display?: 'form' | 'wizard' | 'pdf' | 'page' | string;
  title?: string;
  name?: string;
  path?: string;
  settings?: Record<string, unknown> & { formx?: { modes?: ModeOverrides; [key: string]: unknown } };
  [key: string]: unknown;
}

export interface Submission {
  _id?: string;
  data: DataObject;
  metadata?: Record<string, unknown>;
  state?: 'draft' | 'submitted';
  [key: string]: unknown;
}

export type RenderMode = 'create' | 'edit' | 'view';

/** Error shape of spec section 9 (matches Form.io 5). */
export interface FormError {
  message: string;
  level: 'error' | 'warning';
  path: Array<string | number>;
  formattedKeyOrPath: string;
  context: {
    key: string;
    label: string;
    path: string;
    value: unknown;
    index: number;
    validator: string;
  };
  ruleName: string;
  component: ComponentSchema;
}
