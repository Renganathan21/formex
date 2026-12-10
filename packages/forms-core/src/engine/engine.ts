import { mergeSettings, optionsOf, type FeatureDefaults, type FeatureDescriptor, type FeatureMap, type FeatureRule, type FeatureSetting, type HookOutcome, type ResolvedFeature } from '../features.js';
import { formLibs, formLibsReady, libsNeeded, loadFormLibs } from '../libs.js';
import { createExpressionEngine, type CompiledExpression, type ExpressionEngine, type ReturnVar } from '../expression/evaluator.js';
import { PAGE_KEY, parseTriggerPath, type Dep } from '../expression/deps.js';
import { defaultFunctions, type FunctionRegistry } from '../jsonlogic/functions.js';
import { loadForm } from '../registry/loader.js';
import { FORM_FEATURES } from '../registry/builtin-features.js';
import { defaultRegistry, type ComponentRegistry } from '../registry/registry.js';
import type { ComponentSchema, FormError, FormSchema, LogicRule, RenderMode, Submission } from '../types.js';
import { cloneJson, deepEqual, isEmptyValue } from '../utils/equal.js';
import { createChangeSet, type ChangeSet } from '../utils/changeset.js';
import { formatPath, getIn, hasIn, parsePath, pathsOverlap, setInPlace, startsWith, unsetIn, type PathSegment } from '../utils/path.js';
import { translate } from '../validation/messages.js';
import { RULES } from '../validation/rules.js';
import { checkComponentCondition, checkLegacy, checkSimple, hasCondition, isLegacyConditional, type ConditionHost } from './conditions.js';
import * as modes from './modes.js';
import { buildTree, hasData, type Node, type Tree } from './tree.js';

/**
 * The headless change engine (spec sections 6–9).
 *
 * State is one immutable data tree plus per-node runtime state. A change runs one
 * cycle (spec 8.6): calculate in dependency order → conditions → logic → clearOnHide,
 * repeated until stable (max 3 extra passes, like Form.io's settle loop), then emits
 * one change event carrying every changed path. Only nodes whose dependencies overlap
 * the changed paths are re-evaluated; "*" dependencies always re-run.
 */

export interface EngineOptions {
  mode?: RenderMode;
  /** Submission data to start from. */
  data?: Record<string, unknown>;
  /** Kill switch from the patched Form.io: no calculation in any mode (spec 8.7). */
  disableCalculation?: boolean;
  /** Form.io readOnly; view mode implies it. Read-only forms skip validation. */
  readOnly?: boolean;
  registry?: ComponentRegistry;
  functions?: FunctionRegistry;
  evaluator?: 'trusted' | 'sandboxed';
  /** Extra variables for every expression (moment, user, token, config, …). */
  evalContext?: Record<string, unknown>;
  /** Form view options exposed to expressions as `options`. */
  options?: Record<string, unknown>;
  language?: string;
  /** Per-form message overrides: { required: "…" }. */
  i18n?: Record<string, string>;
  onExpressionError?: (error: unknown, source: unknown) => void;
  /**
   * Called when a change does not settle: a redrawOn / calculateValue / logic loop keeps
   * rewriting values. The engine has already stopped the loop; this is for logging or the
   * builder's warnings panel. Defaults to one console.warn per distinct loop.
   */
  onLoop?: (info: LoopInfo) => void;
  /** App-level feature defaults, by component type ("*" for all): see features.ts. */
  features?: FeatureDefaults;
}

/** A loop the engine stopped (spec 8.6: recursion is bounded, never infinite). */
export interface LoopInfo {
  /** "oscillating": a field was rewritten more than MAX_WRITES_PER_CHANGE times in one change.
   *  "unsettled": values were still changing after the last settle pass.
   *  "reentrant": change handlers kept calling setValue from inside onChange. */
  kind: 'oscillating' | 'unsettled' | 'reentrant';
  paths: string[];
}

/** Settle passes per change (Form.io runs at most 3 extra passes). */
const MAX_PASSES = 4;
/** One field may be recalculated / rewritten by logic this many times within one change. */
const MAX_WRITES_PER_CHANGE = 3;
/** Nested changes started from change handlers before the engine stops following them. */
const MAX_REENTRANT_CHANGES = 16;

export interface FieldState {
  /** Effective schema (after logic property actions). */
  schema: ComponentSchema;
  value: unknown;
  visible: boolean;
  disabled: boolean;
  required: boolean;
  errors: FormError[];
  dirty: boolean;
  /** View-mode display-only value, when a calculation runs without writing (spec 8.7). */
  displayValue?: unknown;
}

export interface ChangeEvent {
  data: Record<string, unknown>;
  changed: string[];
  /** What caused the change. */
  source: 'load' | 'user' | 'api' | 'rows' | 'event' | 'recalculate';
}

export type Listener = () => void;

export interface FormEngine {
  readonly mode: RenderMode;
  readonly form: FormSchema;
  getData(): Record<string, unknown>;
  /** Incremented after every change cycle; cheap snapshot key for useSyncExternalStore. */
  getVersion(): number;
  /** A feature of a component instance (grid "add", …), its rule evaluated against current data. */
  feature(pathOrKey: string, name: string, opts?: { rowIndex?: number }): ResolvedFeature | undefined;
  /** Runs a feature's before / after hook. A blocked before-hook returns allowed: false (and a message). */
  runFeatureHook(pathOrKey: string, name: string, phase: 'before' | 'after', params?: Record<string, unknown>, opts?: { rowIndex?: number }): HookOutcome;
  /** The features a component type declares (for builders). */
  featuresOf(type: string): FeatureDescriptor[];
  /** A form-wide switch (FORM_FEATURES): options.features.form / form.formx.features.form. */
  formFeature(name: string): ResolvedFeature;
  /** A new row for a grid at `index`: add.copyPrevious, then add.template (object or JS). */
  newRow(gridPath: string, index?: number): Record<string, unknown>;
  subscribe(listener: Listener): () => void;
  on(event: string, handler: (payload: unknown) => void): () => void;
  emit(event: string, payload?: unknown): void;

  getField(pathOrKey: string): FieldState | undefined;
  getNode(pathOrKey: string): Node | undefined;
  getTree(): Tree;
  /**
   * The form as Form.io scripts and apps know it (the webform instance): getComponent(key) with
   * setValue, disabled, visible, component + redraw, setItems; everyComponent; submission; on / emit.
   */
  instance(): Record<string, unknown>;
  getValue(path: string): unknown;
  /**
   * A field's value as a component sees it: `ref` is a key or path, resolved like a template
   * reference (the component's own grid row first, then the form). Returns its path too.
   */
  lookup(pathOrKey: string, ref: string): { path: string; value: unknown };
  isVisible(pathOrKey: string): boolean;

  /** `markDirty: false` defers error display until touch() (validateOn: "blur"). */
  setValue(path: string, value: unknown, opts?: { userEdit?: boolean; markDirty?: boolean }): void;
  batch(fn: () => void): void;
  setSubmission(submission: { data?: Record<string, unknown> }): void;
  addRow(gridPath: string, row?: Record<string, unknown>, index?: number): void;
  removeRow(gridPath: string, index: number): void;
  moveRow(gridPath: string, from: number, to: number): void;
  recalculate(path?: string): void;
  /**
   * Marks fields dirty (so their errors show) and returns current errors. `filter` limits
   * which fields are forced dirty (a wizard page validates only its own fields).
   */
  validate(opts?: { all?: boolean; filter?: (node: Node) => boolean }): FormError[];
  /** Marks one field dirty, for validateOn: "blur". */
  touch(pathOrKey: string): void;
  /** Whether the form is valid right now, without marking anything dirty (disableOnInvalid). */
  checkValidity(): boolean;
  getErrors(): FormError[];
  setServerErrors(errors: Array<{ path: string; message: string }>): void;
  submit(): { valid: boolean; errors: FormError[]; submission: Submission };
  /** Data paths of visible components; layout components as "layout:<fullPath>". */
  visiblePaths(): string[];
  /** Interpolates {{ }} text against a component's context (labels, html). */
  interpolate(text: string, pathOrKey?: string, extra?: Record<string, unknown>): string;
  /** Evaluates a JS string, JSON Logic or $expr in a component's context (same context as schema expressions). */
  evaluate(source: unknown, pathOrKey?: string, returns?: ReturnVar, extra?: Record<string, unknown>): unknown;
  destroy(): void;
}

interface NodeState {
  /** The node id this state belongs to (kept in step when rows move). */
  id: string;
  conditionShow: boolean;
  /** The effective schema the condition was last checked against (undefined: never checked). */
  conditionFor?: ComponentSchema | undefined;
  visible: boolean;
  /** Hidden by a conditional or a logic action (cleared by clearOnHide). Static hidden is not. */
  clearHidden: boolean;
  userEdited: boolean;
  dirty: boolean;
  effective?: ComponentSchema;
  displayValue?: unknown;
  serverError?: string;
  /** Which logic rules were active last cycle, for event-trigger bookkeeping. */
  logicActive?: boolean[];
  /** Set from scripts (instance.setDisabled, instance.visible = false); overrides schema and logic. */
  forced?: { disabled?: boolean; hidden?: boolean };
  forcedFor?: ComponentSchema | undefined;
  forcedEff?: ComponentSchema;
  /** instance.setCustomValidity(message) from a script. */
  customError?: string | undefined;
}

interface CompiledTemplate {
  calc?: CompiledExpression;
  customDefault?: CompiledExpression;
  /** Trigger paths that gate recalculation (formx.triggers.recalculate.on, or redrawOn/refreshOn). */
  recalcOn?: string[];
  recalcWhen?: CompiledExpression;
  except?: string[];
  refreshOn?: string[];
  refreshClears: boolean;
  hasCondition: boolean;
  /** Data a JS / JSON Logic condition reads; undefined = re-check on every pass (simple conditions). */
  condDeps?: Dep[];
  logic: LogicRule[];
}

interface CycleCause {
  source: ChangeEvent['source'];
  /** Node id of a real user edit (spec 8.7 item 5). */
  editedId?: string;
  events?: Array<{ name: string; payload?: unknown }>;
  load?: boolean;
  /** Node id that just lost focus: fires logic triggers of type event "blur" (spec 8.7 item 5). */
  blurredId?: string;
}

const toList = (v: unknown): string[] | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  if (Array.isArray(v)) return v.map(String).filter(Boolean);
  return [String(v)];
};

export function createFormEngine(schema: FormSchema, options: EngineOptions = {}): FormEngine {
  const registry = options.registry ?? defaultRegistry;
  const functions = options.functions ?? defaultFunctions;
  const mode: RenderMode = options.mode ?? 'create';
  const { form } = loadForm(schema, registry);
  // lodash / moment for schema code: callers await loadFormLibs() first (as <Form> does); if
  // they did not, start loading so later evaluations have them.
  const needed = libsNeeded(schema);
  if (!formLibsReady(needed)) void loadFormLibs(needed).catch(() => undefined);
  const modeCtx: modes.ModeContext = { mode, disableCalculation: !!options.disableCalculation, form };
  const readOnly = mode === 'view' || !!options.readOnly;
  const evalOpts: Parameters<typeof createExpressionEngine>[0] = { functions };
  if (options.evaluator) evalOpts.evaluator = options.evaluator;
  if (options.onExpressionError) evalOpts.onError = options.onExpressionError;
  const expr: ExpressionEngine = createExpressionEngine(evalOpts);
  const extraVars = Object.keys(options.evalContext ?? {}).sort();

  let data: Record<string, unknown> = cloneJson(options.data ?? {});
  /**
   * Form.io's `flags.fromSubmission`: data came from a saved submission. A calculation with
   * allowCalculateOverride then keeps the submitted value instead of overwriting it, and stays
   * locked as if the user had overridden it (Component.calculateComponentValue, 5.2.5).
   */
  let fromSubmission = options.data !== undefined;
  let tree: Tree = buildTree(form.components, data, registry);
  /** No write since the tree was built: a load cycle right after building reuses it. */
  let treeFresh = true;
  let version = 0;
  const nodeState = new Map<string, NodeState>();
  const templates = new WeakMap<ComponentSchema, CompiledTemplate>();
  const listeners = new Set<Listener>();
  const handlers = new Map<string, Set<(p: unknown) => void>>();
  const fieldCache = new Map<string, FieldState>();
  /** The version each cached field state was built at. */
  const fieldVersion = new Map<string, number>();
  /** Errors by path: a field's own, and for grids / containers every error under them. */
  let errorIndexOf: FormError[] | null = null;
  let errorIndex = new Map<string, FormError[]>();
  const NO_ERRORS: FormError[] = [];
  const NO_NODES: Node[] = [];
  function errorsAt(pathStr: string): FormError[] {
    if (errorIndexOf !== errors) {
      errorIndexOf = errors;
      errorIndex = new Map();
      const add = (k: string, e: FormError) => {
        const list = errorIndex.get(k);
        if (list) list.push(e);
        else errorIndex.set(k, [e]);
      };
      for (const e of errors) {
        const k = e.formattedKeyOrPath;
        add(k, e);
        // "lines[2].amount" also belongs to "lines" (a grid shows its rows' errors).
        for (let i = k.indexOf('['); i > 0; i = k.indexOf('[', i + 1)) add(k.slice(0, i), e);
      }
    }
    return errorIndex.get(pathStr) ?? NO_ERRORS;
  }
  let calcOrder: Node[] | null = null;
  /** calcOrder per calculated component, with its trigger templates (see CalcFilter). */
  let calcGroups: CalcFilter[] | null = null;
  /**
   * The nodes each pass needs, per tree (cleared by rebuild). Most instances of a large grid
   * have no condition, logic or refresh rule; the passes walk only the ones that do.
   */
  let passIndex: { cond: Node[]; logic: Node[]; refresh: Node[] } | null = null;
  /** Something visibility depends on changed (tree, a condition result, logic, a script override). */
  let visibilityDirty = true;
  /** Nodes hidden by a condition, logic or a hidden parent: the only ones clearHiddenPass looks at. */
  let clearHiddenNodes: Node[] = [];
  let errors: FormError[] = [];
  let batchDepth = 0;
  let batched: { paths: PathSegment[][]; cause: CycleCause } | null = null;
  /** Loop guard: writes per field within the current change, and loops already reported. */
  let writeCounts = new Map<string, number>();
  const reportedLoops = new Set<string>();
  function reportLoop(info: LoopInfo): void {
    const sig = `${info.kind}:${[...info.paths].sort().join(',')}`;
    if (reportedLoops.has(sig)) return;
    reportedLoops.add(sig);
    if (options.onLoop) options.onLoop(info);
    else console.warn(`[formx] ${info.kind} change stopped; still changing: ${info.paths.join(', ')}. Check redrawOn / calculateValue / logic on these fields for a loop.`);
  }
  /** False once a field has used its write budget for this change; the loop is reported. */
  function allowWrite(node: Node): boolean {
    const n = (writeCounts.get(node.pathStr) ?? 0) + 1;
    writeCounts.set(node.pathStr, n);
    if (n <= MAX_WRITES_PER_CHANGE) return true;
    reportLoop({ kind: 'oscillating', paths: [node.pathStr] });
    return false;
  }
  /** Writes made while a cycle runs (calc, logic, instance.setValue); folded into the cycle. */
  let pendingWrites: PathSegment[][] = [];

  // ---------- helpers ----------

  /** States that are dirty or carry a server error: the only ones a change re-validates. */
  const flagged = new Set<NodeState>();
  const syncFlag = (st: NodeState) => {
    if (st.dirty || st.serverError) flagged.add(st);
    else flagged.delete(st);
  };

  const stateOf = (node: Node): NodeState => {
    let s = nodeState.get(node.id);
    if (!s) {
      s = { id: node.id, conditionShow: true, visible: true, clearHidden: false, userEdited: false, dirty: false };
      nodeState.set(node.id, s);
    }
    return s;
  };

  const effective = (node: Node): ComponentSchema => {
    const st = nodeState.get(node.id);
    const base = st?.effective ?? node.schema;
    if (!st?.forced) return base;
    // Script overrides on top of schema + logic; cached so the object stays stable for React.
    if (st.forcedFor !== base || !st.forcedEff) {
      st.forcedFor = base;
      st.forcedEff = { ...base, ...st.forced };
    }
    return st.forcedEff;
  };

  function templateOf(schema: ComponentSchema): CompiledTemplate {
    let t = templates.get(schema);
    if (t) return t;
    const triggers = schema.formx?.triggers;
    const calcSource = schema.formx?.calculateValue ?? schema.calculateValue;
    const defaultSource = schema.formx?.customDefaultValue ?? schema.customDefaultValue;
    const legacyGate = [...(toList(schema.redrawOn) ?? []), ...(toList(schema.refreshOn) ?? [])];
    // A cascading select (formx.cascade) is cleared when a parent changes, unless clear is false.
    const cascade = schema.formx?.cascade;
    const parents = (cascade?.dependsOn ?? []).map((p) => p?.field).filter(Boolean) as string[];
    const cascadeClears = !!parents.length && cascade?.clear !== false;
    t = {
      refreshClears: cascadeClears || !!(triggers?.refresh?.clearValue ?? schema.clearOnRefresh),
      hasCondition: hasCondition(schema),
      logic: Array.isArray(schema.logic) ? schema.logic : [],
    };
    if (schema.customConditional) t.condDeps = expr.compile(`show = true; ${String(schema.customConditional)};`, 'show', { extraVars }).deps;
    else if (schema.conditional?.json) t.condDeps = expr.compile(schema.conditional.json, 'show', { extraVars }).deps;
    if (calcSource) t.calc = expr.compile(calcSource, 'value', { extraVars });
    if (defaultSource) t.customDefault = expr.compile(defaultSource, 'value', { extraVars });
    const recalcOn = triggers?.recalculate?.on ?? (legacyGate.length ? legacyGate : undefined);
    if (recalcOn) t.recalcOn = recalcOn;
    if (triggers?.recalculate?.when) t.recalcWhen = expr.compile(triggers.recalculate.when, 'result', { extraVars });
    if (triggers?.except) t.except = triggers.except;
    const ownRefresh = triggers?.refresh?.on ?? toList(schema.refreshOn);
    const refreshOn = cascadeClears ? [...(ownRefresh ?? []), ...parents] : ownRefresh;
    if (refreshOn) t.refreshOn = refreshOn;
    templates.set(schema, t);
    return t;
  }

  const rootFacade: Record<string, unknown> = {};
  const fnObject = functions.jsFunctions(null);

  function rowOf(node: Node): unknown {
    const scope = node.rowScopes[0] ?? node.dataRoot;
    return getIn(data, scope) ?? {};
  }

  /** The names every full context has (contextValue gives each one). */
  const CONTEXT_NAMES = 'data page row rowIndex rows rowIndexes parentRow component instance self parent value form submission moment user token options config mode _ utils util fn show valid result'.split(' ');

  /** One context value by name: Form.io's script variables, plus the host's evalContext extras. */
  function contextValue(name: string, node: Node | undefined): unknown {
    switch (name) {
      case 'data':
        return (node ? getIn(data, node.dataRoot) : data) ?? {};
      case 'page':
        return (getIn(data, [PAGE_KEY]) as Record<string, unknown> | undefined) ?? {};
      case 'row':
        return node ? rowOf(node) : data;
      case 'rowIndex':
        return node?.rowIndexes[0];
      case 'rows':
        return node ? node.rowScopes.map((s) => getIn(data, s)) : [data];
      case 'rowIndexes':
        return node?.rowIndexes ?? [];
      case 'parentRow':
        return node && node.rowScopes.length > 1 ? getIn(data, node.rowScopes[1]!) : undefined;
      case 'component':
        return node ? effective(node) : undefined;
      case 'instance':
      case 'self':
        return node ? facade(node) : rootFacade;
      case 'parent':
        return node?.parent ? facade(node.parent) : rootFacade;
      case 'value':
        return node ? getIn(data, node.path) : undefined;
      case 'form':
        return formFacade;
      case 'submission':
        return { data, state: 'draft' };
      case 'moment':
        return options.evalContext?.moment ?? formLibs().moment;
      case 'user':
        return options.evalContext?.user ?? null;
      case 'token':
        return options.evalContext?.token ?? '';
      case 'options':
        return options.options ?? {};
      case 'config':
        return (form as Record<string, unknown>).config ?? options.evalContext?.config ?? {};
      case 'mode':
        return mode;
      case '_':
        return options.evalContext?._ ?? formLibs()._;
      case 'utils':
      case 'util':
        return utilsObject;
      case 'fn':
        return fnObject;
      case 'show':
      case 'valid':
        return true;
      case 'result':
        return undefined;
      default:
        return options.evalContext?.[name];
    }
  }

  function contextFor(node: Node | undefined, extra: Record<string, unknown> = {}, uses?: ReadonlySet<string>): Record<string, unknown> {
    // A compiled formula that lists the names it can reach gets only those: a grid formula
    // such as "value = row.qty * data.roe" builds three entries, not thirty.
    if (uses) {
      const ctx: Record<string, unknown> = {};
      for (const name of uses) ctx[name] = Object.prototype.hasOwnProperty.call(extra, name) ? extra[name] : contextValue(name, node);
      return ctx;
    }
    // Everything else (JSON Logic, eval, interpolation, button code) gets the whole context.
    const ctx: Record<string, unknown> = { ...options.evalContext };
    for (const name of CONTEXT_NAMES) ctx[name] = contextValue(name, node);
    return Object.assign(ctx, extra);
  }

  function run(node: Node | undefined, compiled: CompiledExpression | undefined, extra?: Record<string, unknown>): unknown {
    if (!compiled || compiled.kind === 'none') return compiled?.run({});
    return compiled.run(contextFor(node, extra, compiled.uses));
  }

  function evaluateSource(node: Node | undefined, source: unknown, returns: ReturnVar, extra?: Record<string, unknown>): unknown {
    return run(node, expr.compile(source, returns, { extraVars }), extra);
  }

  // ---------- scripts that write data directly ----------

  /**
   * Form.io scripts (logic custom actions, value actions, button code) often write data directly:
   * `data.x = '222'`, `row.flag = 'big'`, `data.tags.push(…)`. Written into the live data, such a
   * change would bypass tracking (no change event, no recalculation, no re-render) and could alter
   * data already handed to the app. A script that may write data runs on a draft copy instead;
   * what it changed is then written through the engine like any other change.
   */
  const MUTATES = /\b(?:data|row|parentRow)\s*(?:\?\.\s*[\w$]+|\.\s*[\w$]+|\[[^\]]*\])+\s*(?:[-+*/%&|^]?=(?!=)|\+\+|--)|\b(?:data|row|parentRow)\b[\w$.[\]'"\s]*\.(?:push|pop|shift|unshift|splice|sort|reverse|fill)\s*\(|\bdelete\s+(?:data|row|parentRow)\b|\b(?:Object\.assign|_\.set|_\.unset|_\.assign|_\.merge)\(\s*(?:data|row|parentRow)\b/;
  const mutatesCache = new Map<string, boolean>();
  const codeOf = (source: unknown): string | undefined => {
    if (typeof source === 'string') return source;
    const s = source as { js?: unknown; $expr?: { lang?: unknown; code?: unknown } } | null;
    if (s && typeof s.js === 'string') return s.js;
    if (s?.$expr && s.$expr.lang === 'js' && typeof s.$expr.code === 'string') return s.$expr.code;
    return undefined;
  };
  function mayWriteData(source: unknown): boolean {
    const code = codeOf(source);
    if (!code) return false;
    let hit = mutatesCache.get(code);
    if (hit === undefined) {
      hit = MUTATES.test(code);
      if (mutatesCache.size > 2000) mutatesCache.clear();
      mutatesCache.set(code, hit);
    }
    return hit;
  }

  /** Paths (and new values) where `after` differs from `before`; arrays of another length are replaced whole. */
  function dataDiff(before: unknown, after: unknown, prefix: PathSegment[], out: Array<[PathSegment[], unknown]>): void {
    if (deepEqual(before, after)) return;
    const plain = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
    if (plain(before) && plain(after)) {
      const b = before as Record<string, unknown>;
      const a = after as Record<string, unknown>;
      for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) dataDiff(b[k], a[k], [...prefix, k], out);
      return;
    }
    if (Array.isArray(before) && Array.isArray(after) && before.length === after.length) {
      after.forEach((v, i) => dataDiff(before[i], v, [...prefix, i], out));
      return;
    }
    out.push([prefix, after === undefined ? null : after]);
  }

  /** Runs a script; direct writes to data / row become tracked writes (see MUTATES). */
  function runScript(node: Node | undefined, source: unknown, returns: ReturnVar, extra: Record<string, unknown> = {}): unknown {
    if (!mayWriteData(source)) return evaluateSource(node, source, returns, extra);
    const draft = cloneJson(data) as Record<string, unknown>;
    const root = node?.dataRoot ?? [];
    const draftData = (getIn(draft, root) ?? {}) as Record<string, unknown>;
    const rowScope = node ? (node.rowScopes[0] ?? root) : root;
    const scope: Record<string, unknown> = { data: draftData, row: getIn(draft, rowScope) ?? draftData };
    if (node && node.rowScopes.length > 1) scope.parentRow = getIn(draft, node.rowScopes[1]!);
    const result = evaluateSource(node, source, returns, { ...scope, ...extra });
    const changes: Array<[PathSegment[], unknown]> = [];
    dataDiff(data, draft, [], changes);
    if (!changes.length) return result;
    if (cycling > 0) {
      for (const [path, v] of changes) write(path, v);
      return result;
    }
    // Outside a change (a button, an app call): written now, one change event after it.
    if (mode === 'view' || readOnly) return result;
    for (const [path, v] of changes) {
      if (write(path, v)) externalPaths.push(path);
    }
    if (!externalQueued && externalPaths.length) {
      externalQueued = true;
      queueMicrotask(() => {
        externalQueued = false;
        const paths = externalPaths;
        externalPaths = [];
        if (paths.length) change(paths, { source: 'api' });
      });
    }
    return result;
  }

  // ---------- features (see features.ts) ----------

  function descriptorsOf(type: string): FeatureDescriptor[] {
    return ((registry.get(type) as { features?: FeatureDescriptor[] } | undefined)?.features ?? []);
  }

  /** A descriptor's reading of Form.io properties: an object there is always a setting, never a rule. */
  function fromSchemaSetting(descriptor: FeatureDescriptor | undefined, schema: ComponentSchema): FeatureSetting | undefined {
    const v = descriptor?.fromSchema?.(schema);
    if (v === undefined || v === null) return undefined;
    return typeof v === 'object' ? (v as FeatureSetting) : { enabled: v };
  }

  /** Levels, earliest first: descriptor default, app "*", app type, form "*", form type, Form.io props, component. */
  function featureSetting(node: Node, name: string): { descriptor: FeatureDescriptor | undefined; setting: FeatureSetting } {
    const descriptor = descriptorsOf(node.type).find((d) => d.name === name);
    const eff = effective(node);
    const app = options.features;
    const formLevel = (form.formx as { features?: FeatureDefaults } | undefined)?.features;
    const own = (eff.formx as { features?: FeatureMap } | undefined)?.features;
    const setting = mergeSettings([
      descriptor?.default === false ? false : undefined,
      app?.['*']?.[name],
      app?.[node.type]?.[name],
      formLevel?.['*']?.[name],
      formLevel?.[node.type]?.[name],
      fromSchemaSetting(descriptor, eff),
      own?.[name],
    ]);
    return { descriptor, setting };
  }

  /** Where a rule runs: the component, or for a row of a grid one of that row's fields (so its `row` is that row). */
  function ruleHost(node: Node, rowIndex: number | undefined): Node {
    if (rowIndex === undefined) return node;
    return node.children.find((c) => c.rowIndexes[0] === rowIndex) ?? node;
  }

  /**
   * A feature rule: boolean, JSON Logic, or JavaScript — an expression, code that sets
   * `result`, or (Form.io conditionalAddButton style) code that sets `show`.
   */
  function evalFeatureRule(node: Node | undefined, rule: boolean | FeatureRule, params: Record<string, unknown>): unknown {
    if (typeof rule === 'boolean') return rule;
    if (typeof rule === 'string') {
      const code = rule.trim();
      if (!code) return undefined;
      if (/\bresult\s*=[^=]/.test(code)) return evaluateSource(node, code, 'result', { params });
      if (/\bshow\s*=[^=]/.test(code)) return evaluateSource(node, code, 'show', { params });
      return evaluateSource(node, `result = (${code});`, 'result', { params });
    }
    return evaluateSource(node, rule, 'result', { params });
  }

  // ---------- reference resolution (Form.io lookup order: own row first, then root) ----------

  function resolveRef(node: Node | undefined, ref: string): PathSegment[] {
    let r = ref;
    const dataRoot = node?.dataRoot ?? [];
    if (r.startsWith('row.') && node) return [...(node.rowScopes[0] ?? dataRoot), ...parsePath(r.slice(4))];
    if (r.startsWith('data.')) r = r.slice(5);
    const segs = parsePath(r);
    if (segs.some((s) => typeof s === 'number') || !node) return [...dataRoot, ...segs];
    // Template match against enclosing rows: "lines.qty" inside row 2 → lines[2].qty.
    for (const scope of node.rowScopes) {
      const rel = scope.slice(dataRoot.length);
      const tpl = rel.filter((s) => typeof s === 'string');
      if (tpl.length && tpl.length <= segs.length && tpl.every((s, i) => segs[i] === s)) return [...scope, ...segs.slice(tpl.length)];
    }
    // Nearest scope that holds the key, then root.
    for (const scope of node.rowScopes) {
      const cand = [...scope, ...segs];
      if (hasIn(data, cand) || tree.byPath.has(formatPath(cand))) return cand;
    }
    // A bare key that names a component somewhere: use the first match (Form.io getComponent).
    if (segs.length === 1) {
      const hit = tree.all.find((n) => n.key === segs[0] && hasData(n.kind) && pathsOverlap(n.path.slice(0, dataRoot.length), dataRoot));
      if (hit) return hit.path;
    }
    return [...dataRoot, ...segs];
  }

  /** Looks a component up by node id, data path, key or full layout path (Form.io getComponent order). */
  function findNode(pathOrKey: string): Node | undefined {
    const direct = tree.byId.get(pathOrKey) ?? tree.byPath.get(pathOrKey) ?? tree.byPath.get(formatPath(parsePath(pathOrKey)));
    if (direct) return direct;
    for (const n of tree.all) if (n.key === pathOrKey || n.fullPath === pathOrKey) return n;
    return undefined;
  }

  function conditionHost(node: Node): ConditionHost {
    return {
      valueOf: (ref) => getIn(data, resolveRef(node, ref)),
      schemaOf: (ref) => {
        const p = resolveRef(node, ref);
        const hit = tree.byPath.get(formatPath(p));
        if (hit) return hit.schema;
        const tpl = p.slice(node.dataRoot.length).filter((s) => typeof s === 'string').join('.');
        return tree.templates.get(tpl) ?? tree.templates.get(`#key:${ref}`);
      },
      emptyValueOf: (schema) => registry.get(schema.type).emptyValue?.(schema) ?? null,
      evaluate: (source, returns) => evaluateSource(node, source, returns),
    };
  }

  // ---------- instance facade (plain object, spec section 7) ----------

  const facades = new Map<string, Record<string, unknown>>();
  function facade(node: Node): Record<string, unknown> {
    const cached = facades.get(node.id);
    if (cached) return cached;
    // Form.io scripts change instance.component (data.values, placeholder…) and call redraw():
    // they get a private copy, so the shared schema of every other row is never touched, and
    // redraw() applies what changed as overrides.
    let draft: { base: ComponentSchema; copy: ComponentSchema } | null = null;
    const draftOf = () => {
      const base = effective(node);
      if (!draft || draft.base !== base) draft = { base, copy: cloneJson(base) };
      return draft.copy;
    };
    const f: Record<string, unknown> = {
      get component() {
        return draftOf();
      },
      /** Form.io redraw: the changes made to component take effect, and the form re-runs. */
      redraw: () => {
        scheduleRecalc();
        if (!draft) return;
        const base = effective(node);
        const patch: Partial<ComponentSchema> = {};
        for (const k of new Set([...Object.keys(draft.copy), ...Object.keys(base)])) {
          if (!deepEqual((draft.copy as Record<string, unknown>)[k], (base as Record<string, unknown>)[k])) (patch as Record<string, unknown>)[k] = (draft.copy as Record<string, unknown>)[k];
        }
        if (Object.keys(patch).length) force(node, patch);
        draft = null;
      },
      /** Form.io select setItems: the options this select offers now. */
      setItems: (items: unknown[]) => {
        const base = effective(node);
        force(node, { data: { ...((base.data as object | undefined) ?? {}), values: Array.isArray(items) ? items : [] } } as Partial<ComponentSchema>);
        draft = null;
      },
      key: node.key,
      type: node.type,
      path: node.pathStr,
      get data() {
        return rowOf(node);
      },
      get dataValue() {
        return getIn(data, node.path);
      },
      set dataValue(v: unknown) {
        write(node.path, v);
      },
      rowIndex: node.rowIndexes[0],
      id: node.id,
      get label() {
        return effective(node).label;
      },
      inDataGrid: node.rowIndexes.length > 0,
      getValue: () => getIn(data, node.path),
      setValue: (v: unknown) => scriptWrite(node, v),
      updateValue: (v: unknown) => scriptWrite(node, v),
      resetValue: () => scriptWrite(node, cloneJson(node.def.emptyValue?.(node.schema) ?? null)),
      getValueAsString: () => {
        const v = getIn(data, node.path);
        // Own property only: every object inherits Object.prototype.toString.
        if (Object.hasOwn(node.def, 'toString') && node.def.toString) return node.def.toString(v, node.schema);
        if (v === null || v === undefined) return '';
        return typeof v === 'object' ? String((v as Record<string, unknown>).relateDisplay ?? (v as Record<string, unknown>).label ?? JSON.stringify(v)) : String(v);
      },
      get emptyValue() {
        return node.def.emptyValue?.(node.schema) ?? null;
      },
      isEmpty: (v: unknown = getIn(data, node.path)) => isEmptyValue(v),
      get visible() {
        return nodeState.get(node.id)?.visible ?? true;
      },
      set visible(v: boolean) {
        force(node, { hidden: !v });
      },
      get disabled() {
        return readOnly || !!effective(node).disabled;
      },
      set disabled(v: boolean) {
        force(node, { disabled: !!v });
      },
      setDisabled: (v: boolean) => force(node, { disabled: !!v }),
      setVisible: (v: boolean) => force(node, { hidden: !v }),
      get hidden() {
        return !(nodeState.get(node.id)?.visible ?? true);
      },
      get pristine() {
        return !(nodeState.get(node.id)?.dirty ?? false);
      },
      get dirty() {
        return nodeState.get(node.id)?.dirty ?? false;
      },
      setPristine: (p: boolean) => {
        const st = stateOf(node);
        st.dirty = !p;
        syncFlag(st);
      },
      get errors() {
        return validateNode(node);
      },
      isValid: () => validateNode(node).length === 0,
      checkValidity: () => validateNode(node).length === 0,
      /** Form.io setCustomValidity: a message shown as this field's error until cleared with ''. */
      setCustomValidity: (message: unknown) => {
        const st = stateOf(node);
        st.customError = typeof message === 'string' && message ? message : Array.isArray(message) && message.length ? String((message[0] as { message?: string })?.message ?? message[0]) : undefined;
        st.dirty = true;
        syncFlag(st);
        scheduleRecalc();
      },
      /** Grids: Form.io's rows — one object per row, keyed by column key, of component instances. */
      get rows() {
        if (node.kind !== 'array') return undefined;
        const out: Array<Record<string, unknown>> = [];
        for (const c of node.children) {
          const i = c.rowIndexes[0] ?? 0;
          (out[i] ??= {})[c.key] = facade(c);
        }
        return out;
      },
      addRow: (row: Record<string, unknown> = {}) => afterCycle(() => engine.addRow(node.pathStr, row)),
      removeRow: (index: number) => afterCycle(() => engine.removeRow(node.pathStr, index)),
      get components() {
        return node.children.map((c) => facade(c));
      },
      everyComponent: (fn: (c: Record<string, unknown>, i: number) => void) => {
        let i = 0;
        const walk = (n: Node) => n.children.forEach((c) => {
          fn(facade(c), i++);
          walk(c);
        });
        walk(node);
      },
      /** No DOM in the engine: refs and element exist so scripts that probe them do not throw. */
      refs: {},
      element: null,
      get parent() {
        return node.parent ? facade(node.parent) : rootFacade;
      },
      root: rootFacade,
      options: options.options ?? {},
      getComponent: (p: string) => {
        const n = tree.byPath.get(formatPath(resolveRef(node, p))) ?? findNode(p);
        return n ? facade(n) : undefined;
      },
      emit: (event: string, payload?: unknown) => engine.emit(event, payload),
      on: (event: string, h: (p: unknown) => void) => engine.on(event, h),
      evaluate: (source: unknown, extra?: Record<string, unknown>, ret: ReturnVar = 'value') => evaluateSource(node, source, ret, extra),
      interpolate: (text: string, extra?: Record<string, unknown>) => expr.interpolate(text, contextFor(node, extra)),
      t: (text: string) => translate(text, options.language, options.i18n),
      // Inside a change cycle the engine settles everything anyway; outside one (after a
      // fetch, a timer) these re-run the form so direct data edits take effect.
      triggerChange: () => scheduleRecalc(),
      triggerRedraw: () => scheduleRecalc(),
      rebuild: () => scheduleRecalc(),
    };
    facades.set(node.id, f);
    return f;
  }

  /** instance.setDisabled / visible / disabled from a script. */
  function force(node: Node, patch: Partial<ComponentSchema>): void {
    const st = stateOf(node);
    st.forced = { ...st.forced, ...patch };
    st.forcedFor = undefined;
    visibilityDirty = true;
    scheduleRecalc();
  }

  // ---------- writes from scripts ----------

  /** Depth of running change cycles: writes inside one are part of it; others start one. */
  let cycling = 0;
  let externalPaths: PathSegment[][] = [];
  let externalQueued = false;
  let recalcQueued = false;

  /** instance.setValue: part of the running cycle, or a new change after it (fetch callbacks). */
  function scriptWrite(node: Node, value: unknown): boolean {
    const v = node.def.normalize ? node.def.normalize(value, node.schema) : value;
    if (cycling > 0) {
      write(node.path, v);
      return true;
    }
    if (mode === 'view') return false;
    write(node.path, v);
    externalPaths.push(node.path);
    if (!externalQueued) {
      externalQueued = true;
      queueMicrotask(() => {
        externalQueued = false;
        const paths = externalPaths;
        externalPaths = [];
        if (paths.length) change(paths, { source: 'api' });
      });
    }
    return true;
  }

  /** form.redraw(), instance.triggerChange(): re-run the whole form once, after the current work. */
  function scheduleRecalc(): void {
    if (cycling > 0 || recalcQueued) return;
    recalcQueued = true;
    queueMicrotask(() => {
      recalcQueued = false;
      engine.recalculate();
    });
  }

  /** Row operations from scripts run after the current cycle, never inside it. */
  function afterCycle(fn: () => void): void {
    if (cycling > 0) queueMicrotask(fn);
    else fn();
  }

  // defineProperties, not Object.assign: assign would copy each getter's value once, so scripts
  // writing form.submission.data[key] after a change would write into an object the form no longer reads.
  Object.defineProperties(rootFacade, Object.getOwnPropertyDescriptors({
    get data() {
      return data;
    },
    get submission() {
      return { data };
    },
    get form() {
      return form;
    },
    getComponent: (p: string) => {
      const n = findNode(p);
      return n ? facade(n) : undefined;
    },
    everyComponent: (fn: (c: Record<string, unknown>, i: number) => void) => tree.all.forEach((n, i) => fn(facade(n), i)),
    get components() {
      return tree.root.map((n) => facade(n));
    },
    emit: (event: string, payload?: unknown) => engine.emit(event, payload),
    on: (event: string, h: (p: unknown) => void) => engine.on(event, h),
    options: options.options ?? {},
    get language() {
      return options.language ?? 'en';
    },
    redraw: () => scheduleRecalc(),
    triggerChange: () => scheduleRecalc(),
    triggerRedraw: () => scheduleRecalc(),
    /** form.setValue({ data }) / form.setSubmission({ data }) (Form.io root API). */
    setValue: (sub: { data?: Record<string, unknown> }) => afterCycle(() => engine.setSubmission(sub)),
    setSubmission: (sub: { data?: Record<string, unknown> }) => afterCycle(() => engine.setSubmission(sub)),
    /** Writes one data path, with or without a component there (custom ops such as modify_data). */
    setDataValue: (path: string, value: unknown) => afterCycle(() => engine.setValue(path, value)),
    submit: () => Promise.resolve(engine.submit()),
    checkValidity: () => engine.checkValidity(),
    setPristine: (p: boolean) => {
      for (const n of tree.all) {
        const st = stateOf(n);
        st.dirty = !p;
        syncFlag(st);
      }
    },
    ready: Promise.resolve(true),
    evaluate: (source: unknown, extra?: Record<string, unknown>, ret: ReturnVar = 'value') => evaluateSource(undefined, source, ret, extra),
  }));
  rootFacade.root = rootFacade;
  /** `form` in scripts: the form JSON (own properties) with the root API on its prototype. */
  const formFacade: Record<string, unknown> = Object.create(rootFacade, Object.getOwnPropertyDescriptors(form)) as Record<string, unknown>;

  const utilsObject = {
    getComponent: (_components: unknown, key: string) => findNode(key)?.schema,
    interpolate: (text: string, ctx: Record<string, unknown>) => expr.interpolate(text, ctx),
    isEmpty: isEmptyValue,
    jsonLogic: { apply: (rule: unknown, d: unknown) => expr.compile(rule, 'result').run(d as Record<string, unknown>) },
  };

  // ---------- writes ----------

  /**
   * Copy-on-write: within one operation each object on a written path is copied once,
   * then mutated in place. `owned` is reset when the operation finishes, so data handed
   * out between operations is never mutated (React can compare by reference).
   */
  let owned = new WeakSet<object>();

  function ownedCopy(value: unknown, nextSeg: PathSegment): Record<PathSegment, unknown> {
    if (value && typeof value === 'object' && owned.has(value)) return value as Record<PathSegment, unknown>;
    const copy = (Array.isArray(value) ? value.slice() : value && typeof value === 'object' ? { ...(value as object) } : typeof nextSeg === 'number' ? [] : {}) as Record<PathSegment, unknown>;
    owned.add(copy);
    return copy;
  }

  function write(path: PathSegment[], value: unknown): boolean {
    if (!path.length) return false;
    const before = getIn(data, path);
    const exists = hasIn(data, path);
    const remove = value === null || value === undefined;
    // Form.io: setting null/undefined unsets the key.
    if (remove && !exists) return false;
    if (!remove && exists && deepEqual(before, value)) return false;
    const root = ownedCopy(data, path[0]!);
    let cur = root;
    for (let i = 0; i < path.length - 1; i++) {
      const seg = path[i]!;
      const next = ownedCopy(cur[seg], path[i + 1]!);
      cur[seg] = next;
      cur = next;
    }
    const last = path[path.length - 1]!;
    if (remove) {
      if (Array.isArray(cur) && typeof last === 'number') cur.splice(last, 1);
      else delete cur[last];
    } else cur[last] = value;
    if (remove || (value !== null && typeof value === 'object')) fillNeeded = true;
    data = root as Record<string, unknown>;
    treeFresh = false;
    pendingWrites.push(path);
    return true;
  }

  /** Ends an operation: later writes copy again instead of mutating data already handed out. */
  function sealData(): void {
    owned = new WeakSet<object>();
  }

  function emptyValueOf(node: Node): unknown {
    return node.def.emptyValue?.(node.schema) ?? null;
  }

  /** Value a field gets when it has none (Form.io defaultValue / customDefaultValue / emptyValue). */
  /**
   * A new row: a copy of the row before it (add.copyPrevious), then add.template — an object,
   * or JavaScript that sets / returns `value` (the row so far) with params.index / params.previous.
   */
  function newRowFor(node: Node, index: number, rows: unknown[]): Record<string, unknown> {
    const { setting } = featureSetting(node, 'add');
    const prev = index > 0 ? rows[index - 1] : undefined;
    let row: Record<string, unknown> = setting.copyPrevious && prev && typeof prev === 'object' ? (cloneJson(prev) as Record<string, unknown>) : {};
    const tpl = setting.template;
    if (tpl && typeof tpl === 'object' && !Array.isArray(tpl)) row = { ...row, ...(cloneJson(tpl) as Record<string, unknown>) };
    else if (typeof tpl === 'string' && tpl.trim()) {
      const code = /\bvalue\s*=[^=]/.test(tpl) || /\breturn\b/.test(tpl) ? (/\breturn\b/.test(tpl) ? `value = (function () { ${tpl}\n})();` : tpl) : `value = (${tpl});`;
      const v = evaluateSource(node, code, 'value', { params: { index, previous: prev ?? null }, value: row });
      if (v && typeof v === 'object' && !Array.isArray(v)) row = { ...row, ...(v as Record<string, unknown>) };
    }
    return row;
  }

  function defaultFor(node: Node): unknown {
    const schema = node.schema;
    const t = templateOf(schema);
    let v: unknown = undefined;
    if (t.customDefault) v = run(node, t.customDefault, { value: '' });
    if ((v === undefined || v === null) && schema.defaultValue !== undefined && schema.defaultValue !== null && schema.defaultValue !== '') v = cloneJson(schema.defaultValue);
    if (v === undefined || v === null) {
      if (!node.def.writesEmptyOnLoad && node.kind !== 'array' && node.kind !== 'container' && node.kind !== 'form' && node.kind !== 'map') return undefined;
      // Grids: add.initialRows rows built like added rows (template / copyPrevious).
      if (node.kind === 'array') {
        const initial = Number(featureSetting(node, 'add').setting.initialRows);
        if (Number.isFinite(initial) && initial > 0) {
          const out: Record<string, unknown>[] = [];
          for (let i = 0; i < Math.min(initial, 1000); i++) out.push(newRowFor(node, i, out));
          return out;
        }
      }
      const empty = emptyValueOf(node);
      if (schema.multiple && node.kind === 'input' && !Array.isArray(empty)) return empty === null ? [] : [empty];
      return cloneJson(empty);
    }
    if (schema.multiple && node.kind === 'input' && !Array.isArray(v)) return [v];
    return v;
  }

  /** Fills missing values in render order, rebuilding when a new array or map gets rows. */
  function fillMissing(): void {
    if (!modes.appliesDefaults(modeCtx)) return;
    // A value can only be missing after a rebuild, a removal, an object/array write (which may
    // lack keys) or a component becoming visible again; otherwise skip the walk.
    if (!fillNeeded) return;
    // Walk with rebuilds: filling an array or container creates rows whose children need filling.
    for (let guard = 0; guard < 50; guard++) {
      let structural = false;
      for (const node of tree.all) {
        if (!hasData(node.kind) || !node.key) continue;
        if (nodeState.get(node.id)?.clearHidden) continue;
        if (ancestorClearHidden(node)) continue;
        if (getIn(data, node.path) !== undefined) continue;
        // Buttons with input: false (custom action buttons) keep no value in the data.
        if (node.kind === 'button' && node.schema.input === false) continue;
        const v = defaultFor(node);
        if (v === undefined) continue;
        write(node.path, v);
        if (tree.structural.has(node.pathStr)) structural = true;
      }
      if (!structural) {
        fillNeeded = false;
        return;
      }
      rebuild();
    }
  }

  /** See fillMissing. */
  let fillNeeded = true;

  function ancestorClearHidden(node: Node): boolean {
    for (let p = node.parent; p; p = p.parent) if (nodeState.get(p.id)?.clearHidden) return true;
    return false;
  }

  function rebuild(): void {
    fillNeeded = true;
    tree = buildTree(form.components, data, registry);
    calcOrder = null;
    calcGroups = null;
    passIndex = null;
    visibilityDirty = true;
    treeFresh = true;
    facades.clear();
    fieldCache.clear();
    // Drop state for instances that no longer exist (removed rows).
    for (const [id, st] of nodeState) {
      if (tree.byId.has(id)) continue;
      nodeState.delete(id);
      flagged.delete(st);
    }
  }

  function touchesStructure(paths: PathSegment[][]): boolean {
    // A write to an array/map itself, an ancestor of it, or one of its direct entries.
    for (const p of paths) {
      for (const sp of tree.structural) {
        const segs = parsePath(sp);
        if (startsWith(segs, p) || (p.length === segs.length + 1 && startsWith(p, segs))) return true;
      }
    }
    return false;
  }

  // ---------- dependency matching ----------

  function depPath(node: Node, dep: Exclude<Dep, '*'>): PathSegment[] {
    return dep.scope === 'row' ? [...(node.rowScopes[0] ?? node.dataRoot), ...dep.path] : [...node.dataRoot, ...dep.path];
  }

  function depsAffected(node: Node, deps: Dep[], changed: ChangeSet): boolean {
    for (const d of deps) {
      if (d === '*') return changed.size > 0;
      if (changed.overlaps(depPath(node, d))) return true;
    }
    return false;
  }

  /** Matches full data paths from the change set, never bare keys (spec 8.8). */
  function triggerMatches(node: Node, on: string[], changed: ChangeSet): boolean {
    if (!changed.size) return false;
    for (const spec of on) {
      const t = parseTriggerPath(spec);
      switch (t.kind) {
        case 'any':
          return true;
        case 'self':
          if (changed.overlaps(node.path)) return true;
          break;
        case 'row':
          if (changed.overlaps([...(node.rowScopes[0] ?? node.dataRoot), ...t.path])) return true;
          break;
        case 'column': {
          // "lines[*].amount": any row of the column, or the whole array.
          const want = t.path.filter((s) => typeof s === 'string').join('.');
          for (const tpl of changed.templates()) if (tpl === want || want.startsWith(`${tpl}.`) || tpl.startsWith(`${want}.`) || tpl === '') return true;
          break;
        }
        default:
          if (changed.overlaps(resolveRef(node, t.path.map(String).join('.')))) return true;
      }
    }
    return false;
  }

  /**
   * Calculated nodes in dependency order. The graph is built per component (template),
   * not per instance: a 1,000-row grid with 6 calculated columns sorts 7 templates, then
   * expands each to its rows in render order. Cycles are broken in render order and the
   * cycle path is logged once (spec 8.6 step 2).
   */
  function orderedCalcNodes(): Node[] {
    if (calcOrder) return calcOrder;
    interface Group {
      tpl: string[];
      nodes: Node[];
      deps: Dep[];
      star: boolean;
      first: number;
    }
    const groups = new Map<ComponentSchema, Group>();
    for (const n of tree.all) {
      if (!hasData(n.kind) || !templateOf(n.schema).calc) continue;
      let g = groups.get(n.schema);
      if (!g) {
        const deps = templateOf(n.schema).calc!.deps;
        g = { tpl: n.templatePath ? n.templatePath.split('.') : [], nodes: [], deps, star: deps.includes('*'), first: n.order };
        groups.set(n.schema, g);
      }
      g.nodes.push(n);
    }
    const list = [...groups.values()].sort((a, b) => a.first - b.first);
    const groupsOut: CalcFilter[] = [];
    const strings = (p: PathSegment[]) => p.filter((s): s is string => typeof s === 'string');
    const overlap = (a: string[], b: string[]) => {
      const k = Math.min(a.length, b.length);
      for (let i = 0; i < k; i++) if (a[i] !== b[i]) return false;
      return true;
    };
    const depTpl = (g: Group, d: Exclude<Dep, '*'>): string[] => {
      const sample = g.nodes[0]!;
      const base = d.scope === 'row' ? (sample.rowScopes[0] ?? sample.dataRoot).slice(sample.dataRoot.length) : [];
      return [...strings(base), ...strings(d.path)];
    };
    const edges = list.map(() => [] as number[]);
    const indeg = list.map(() => 0);
    list.forEach((b, bi) => {
      list.forEach((a, ai) => {
        if (a === b) return;
        const dependsOnA = b.star ? !a.star || ai < bi : b.deps.some((d) => d !== '*' && overlap(depTpl(b, d), a.tpl));
        if (dependsOnA) {
          edges[ai]!.push(bi);
          indeg[bi]!++;
        }
      });
    });
    const out: Node[] = [];
    const ready = list.map((_, i) => i).filter((i) => indeg[i] === 0);
    const done = new Set<number>();
    while (done.size < list.length) {
      if (!ready.length) {
        const rest = list.map((_, i) => i).filter((i) => !done.has(i));
        console.warn(`[formx] calculation cycle between: ${rest.map((i) => list[i]!.tpl.join('.')).join(' → ')}; evaluating in render order.`);
        ready.push(rest[0]!);
      }
      ready.sort((x, y) => x - y);
      const i = ready.shift()!;
      if (done.has(i)) continue;
      done.add(i);
      out.push(...list[i]!.nodes);
      groupsOut.push(calcFilterOf(list[i]!.nodes));
      for (const j of edges[i]!) if (!done.has(j) && --indeg[j]! === 0) ready.push(j);
    }
    calcOrder = out;
    calcGroups = groupsOut;
    return out;
  }

  /**
   * One calculated component's instances with what can trigger them, as path templates
   * ("lines.n1"). The calculation pass skips a whole column when no changed path matches,
   * and for row formulas looks only at the changed rows. It narrows the candidates only:
   * the per-node checks in calculatePass still decide, so results are the same.
   */
  interface CalcFilter {
    nodes: Node[];
    /** False: every instance is a candidate (wildcard deps, trigger lists, data map keys in paths). */
    narrow: boolean;
    own: string;
    rowDeps: string[];
    dataDeps: string[];
    /** Length of the instances' row path ("lines[3]" → 2). */
    rowLen: number;
    byRow: Map<string, Node[]> | null;
  }

  const stringsOf = (p: PathSegment[]) => p.filter((s): s is string => typeof s === 'string').join('.');

  function calcFilterOf(nodes: Node[]): CalcFilter {
    const sample = nodes[0]!;
    const t = templateOf(sample.schema);
    const deps = t.calc!.deps;
    const own = stringsOf(sample.path);
    const rowScope = sample.rowScopes[0] ?? [];
    const rowed = rowScope.length > 0;
    const f: CalcFilter = { nodes, narrow: false, own, rowDeps: [], dataDeps: [], rowLen: rowScope.length, byRow: null };
    if (deps.includes('*') || t.recalcOn) return f;
    // Data map entries put their keys in paths: templates would differ per entry.
    if (rowed && typeof rowScope[rowScope.length - 1] !== 'number') return f;
    if (!nodes.every((n) => stringsOf(n.path) === own)) return f;
    for (const d of deps as Array<Exclude<Dep, '*'>>) (d.scope === 'row' && rowed ? f.rowDeps : f.dataDeps).push(stringsOf(depPath(sample, d)));
    f.narrow = true;
    return f;
  }

  const tplOverlap = (a: string, b: string) => a === b || a === '' || b === '' || a.startsWith(`${b}.`) || b.startsWith(`${a}.`);

  /** The instances of one calculated component that this change can reach (a superset; see CalcFilter). */
  function calcCandidates(f: CalcFilter, changed: ChangeSet, iteration: number): Node[] {
    if (!f.narrow) return f.nodes;
    const tpls = changed.templates();
    const hits = (list: string[]) => {
      for (const t of tpls) for (const x of list) if (tplOverlap(t, x)) return true;
      return false;
    };
    if (f.dataDeps.length && hits(f.dataDeps)) return f.nodes;
    if (!hits([f.own, ...f.rowDeps])) return NO_NODES;
    const perPath = changed.pathTemplates();
    const matching: PathSegment[][] = [];
    changed.paths.forEach((p, i) => {
      const tp = perPath[i]!;
      const depHit = f.rowDeps.some((x) => tplOverlap(tp, x));
      if (!depHit && !tplOverlap(tp, f.own)) return;
      // A write to the calculation's own path triggers it only as a user edit (first pass), or
      // as a row add / delete / move (a path above the row).
      if (!depHit && iteration > 0 && p.length >= f.rowLen) return;
      matching.push(p);
    });
    if (!matching.length) return NO_NODES;
    if (f.rowLen === 0 || matching.length >= f.nodes.length / 2) return f.nodes;
    // The grid itself, or a row as a whole, changed: any row may be reached.
    if (matching.some((p) => p.length < f.rowLen)) return f.nodes;
    // Row formulas: only the rows a matching changed path lies in.
    if (!f.byRow) {
      f.byRow = new Map();
      for (const n of f.nodes) {
        const k = formatPath(n.rowScopes[0]!);
        const list = f.byRow.get(k);
        if (list) list.push(n);
        else f.byRow.set(k, [n]);
      }
    }
    const picked = new Set<Node>();
    for (const p of matching) for (const n of f.byRow.get(formatPath(p.slice(0, f.rowLen))) ?? NO_NODES) picked.add(n);
    return picked.size <= 1 ? [...picked] : [...picked].sort((x, y) => x.order - y.order);
  }

  // ---------- the change cycle (spec 8.6) ----------

  /** Data-writing logic scripts that ran in this change (Form.io runs a logic action once per change). */
  let cycleScripts = new Set<string>();

  function runCycle(initial: PathSegment[][] | 'all', cause: CycleCause): string[] {
    if (cycling === 0) cycleScripts = new Set();
    cycling++;
    try {
      return runCycleInner(initial, cause);
    } finally {
      cycling--;
    }
  }

  function runCycleInner(initial: PathSegment[][] | 'all', cause: CycleCause): string[] {
    const allChanged: PathSegment[][] = initial === 'all' ? [] : [...initial];
    let pass: PathSegment[][] | 'all' = initial;
    pendingWrites = [];
    writeCounts = new Map();
    let settled = false;

    for (let iteration = 0; iteration < MAX_PASSES; iteration++) {
      // A load right after the tree was built (createFormEngine, setSubmission) keeps that tree;
      // any other full cycle (form.redraw after a script changed the schema) rebuilds.
      if (iteration === 0 && (initial === 'all' ? !(cause.load && treeFresh) : touchesStructure(initial))) rebuild();
      fillMissing();
      if (pendingWrites.length && touchesStructure(pendingWrites)) rebuild();

      const changeSet = pass === 'all' ? 'all' : createChangeSet(pass);
      calculatePass(changeSet, cause, iteration);
      conditionPass(changeSet);
      logicPass(cause);
      computeVisibility();
      clearHiddenPass();
      refreshPass(changeSet, cause);

      const next = pendingWrites;
      pendingWrites = [];
      allChanged.push(...next);
      if (!next.length) {
        settled = true;
        break;
      }
      if (touchesStructure(next)) rebuild();
      pass = next;
      // Later passes settle the consequences of the first; they are not new user edits or events.
      // A load stays a load for the whole cycle, so edit mode keeps saved values in every pass.
      cause = { ...cause, events: [] };
      delete cause.editedId;
      delete cause.blurredId;
    }
    if (!settled && pass !== 'all') reportLoop({ kind: 'unsettled', paths: [...new Set(pass.map(formatPath))] });
    fillMissing();
    if (pendingWrites.length) {
      allChanged.push(...pendingWrites);
      pendingWrites = [];
    }
    computeVisibility();
    sealData();
    return [...new Set(allChanged.map(formatPath))];
  }

  function calculatePass(changed: ChangeSet | 'all', cause: CycleCause, iteration: number): void {
    orderedCalcNodes();
    for (const group of calcGroups!) for (const node of changed === 'all' ? group.nodes : calcCandidates(group, changed, iteration)) calculateNode(node, changed, cause, iteration);
  }

  function calculateNode(node: Node, changed: ChangeSet | 'all', cause: CycleCause, iteration: number): void {
    if (!modes.calculates(node, modeCtx)) return;
    const st = stateOf(node);
    const t = templateOf(node.schema);
    const calc = t.calc!;
    const current = getIn(data, node.path);
    if (cause.load) {
      const onLoad = modes.calculateOnLoad(node, modeCtx);
      if (onLoad === 'never') return;
      if (onLoad === 'ifEmpty' && !isEmptyValue(current)) return;
    }
    if (changed !== 'all') {
      // After the first pass, a calculation's own write must not re-trigger it.
      const ownCount = changed.countOverlapping(node.path);
      if (iteration > 0 && ownCount === changed.size) return;
      const ownEdit = iteration === 0 && ownCount > 0;
      // Row add, delete or reorder in its own grid always fires (spec 8.8 "Always fires").
      const rowStructure = node.rowScopes.some((s) => s.length > 0 && changed.hasExact(s.slice(0, -1)));
      if (t.recalcOn) {
        if (!ownEdit && !rowStructure && !triggerMatches(node, t.recalcOn, changed)) return;
      } else if (!ownEdit && !rowStructure && !depsAffected(node, calc.deps, changed)) return;
      if (t.except && changed.paths.every((c) => triggerMatches(node, t.except!, createChangeSet([c])))) return;
    }
    // The `when` guard applies on load too: "only when both are set" means never before.
    if (t.recalcWhen && !run(node, t.recalcWhen)) return;
    // allowCalculateOverride: a manual edit wins from then on.
    if (node.schema.allowCalculateOverride && st.userEdited) return;
    if (node.schema.allowCalculateOverride && cause.load && fromSubmission && effective(node).persistent !== false) {
      st.userEdited = true;
      return;
    }

    let value = run(node, calc, { value: cloneJson(current) });
    if (node.def.normalize) value = node.def.normalize(value, node.schema);
    if (!modes.persistsCalculation(node, modeCtx)) {
      st.displayValue = value;
      return;
    }
    if (!allowWrite(node)) return;
    write(node.path, value);
  }

  function passNodes(): { cond: Node[]; logic: Node[]; refresh: Node[] } {
    if (passIndex) return passIndex;
    const idx = { cond: [] as Node[], logic: [] as Node[], refresh: [] as Node[] };
    for (const n of tree.all) {
      const t = templateOf(n.schema);
      if (t.hasCondition) idx.cond.push(n);
      if (t.logic.length) idx.logic.push(n);
      if (t.refreshOn && t.refreshClears) idx.refresh.push(n);
    }
    passIndex = idx;
    return idx;
  }

  function conditionPass(changed: ChangeSet | 'all'): void {
    for (const node of passNodes().cond) {
      const t = templateOf(node.schema);
      const st = stateOf(node);
      if (!modes.conditionalsRun(node, modeCtx)) {
        if (!st.conditionShow) visibilityDirty = true;
        st.conditionShow = true;
        continue;
      }
      const eff = effective(node);
      // JS / JSON Logic conditions with known reads re-run only when those reads change (or
      // the schema changed under logic). Simple conditions resolve keys at run time: always.
      if (changed !== 'all' && t.condDeps && st.conditionFor === eff && !depsAffected(node, t.condDeps, changed)) continue;
      const show = checkComponentCondition(eff, conditionHost(node));
      if (show !== st.conditionShow) visibilityDirty = true;
      st.conditionShow = show;
      st.conditionFor = eff;
    }
  }

  function triggerActive(node: Node, rule: LogicRule, schema: ComponentSchema, cause: CycleCause): boolean {
    const trig = rule.trigger;
    if (!trig) return false;
    switch (trig.type) {
      case 'simple':
        if (!trig.simple) return false;
        // Builder-saved triggers use the legacy { show, when, eq } shape as often as conditions[].
        if (isLegacyConditional(trig.simple)) return checkLegacy(trig.simple, conditionHost(node));
        return !!checkSimple(trig.simple, conditionHost(node));
      case 'javascript': {
        const v = evaluateSource(node, `result = true; ${trig.javascript ?? ''};`, 'result', { component: schema });
        return !!v;
      }
      case 'json':
        return !!evaluateSource(node, trig.json, 'result', { component: schema });
      case 'event': {
        const name = trig.event ?? '';
        const source = node.schema.formx?.triggers?.logic?.source ?? 'selfUserEdit';
        if (name === 'blur') return cause.blurredId === node.id;
        if (['change', 'componentChange'].includes(name)) {
          // Spec 8.7 item 5: only a real user edit of this same component, never load or submit.
          if (source === 'any') return !!cause.editedId || !!cause.load;
          if (source === 'anyUserEdit') return !!cause.editedId;
          return cause.editedId === node.id;
        }
        return !!cause.events?.some((e) => e.name === name);
      }
      default:
        return false;
    }
  }

  function logicPass(cause: CycleCause): void {
    for (const node of passNodes().logic) {
      const rules = templateOf(node.schema).logic;
      const st = stateOf(node);
      const level = modes.logicLevel(node, modeCtx);
      if (level === 'off') {
        if (st.effective) visibilityDirty = true;
        delete st.effective;
        continue;
      }
      // Start from the original schema every cycle: inactive rules restore automatically (spec 8.3).
      // The copy is made only once a rule fires: most instances (e.g. grid rows whose
      // "disable when status ≠ Open" rule is off) never pay for cloning their schema.
      let next: ComponentSchema | null = null;
      const active: boolean[] = [];
      for (const rule of rules) {
        const on = triggerActive(node, rule, next ?? node.schema, cause);
        active.push(on);
        if (!on) continue;
        next ??= cloneJson(node.schema);
        for (const action of rule.actions ?? []) applyAction(node, action, next, level, cause);
      }
      st.logicActive = active;
      const before = st.effective;
      if (!next || deepEqual(next, node.schema)) delete st.effective;
      // Keep the previous object when nothing changed, so the field does not re-render.
      else if (!st.effective || !deepEqual(next, st.effective)) st.effective = next;
      if (st.effective !== before) visibilityDirty = true;
    }
  }

  function applyAction(node: Node, action: LogicRule['actions'][number], schema: ComponentSchema, level: modes.LogicLevel, cause: CycleCause): void {
    switch (action.type) {
      case 'property': {
        const prop = action.property;
        if (!prop?.value) return;
        let v: unknown;
        if (prop.type === 'boolean') v = action.state === true || action.state === 'true';
        else v = expr.interpolate(String(action.text ?? ''), contextFor(node, { component: schema }));
        setInPlace(schema, prop.value, v);
        return;
      }
      case 'mergeComponentSchema': {
        const merged = evaluateSource(node, action.schemaDefinition, 'schema', { component: schema, value: cloneJson(getIn(data, node.path)) });
        if (merged && typeof merged === 'object') Object.assign(schema, merged);
        return;
      }
      case 'value':
      case 'customAction': {
        if (level !== 'all' || !modes.writes(modeCtx)) return;
        // Edit mode keeps saved values on load; logic writes only follow user changes (spec 8.7).
        if (mode === 'edit' && cause.load) return;
        const st = stateOf(node);
        if (st.clearHidden && schema.clearOnHide !== false) return;
        const old = cloneJson(getIn(data, node.path));
        const source = action.type === 'value' ? action.value : action.customAction;
        // A script that writes data runs once per change: the passes that settle the change would
        // otherwise run it again (data.list.push(…) would push on every pass).
        if (mayWriteData(source)) {
          const once = `${node.id} ${String(codeOf(source))}`;
          if (cycleScripts.has(once)) return;
          cycleScripts.add(once);
        }
        const v = runScript(node, source, 'value', { component: schema, value: old, input: old });
        if (!deepEqual(old, v) && allowWrite(node)) write(node.path, v);
        return;
      }
    }
  }

  function computeVisibility(): void {
    // Visibility depends only on the tree, condition results, logic-changed schemas and script
    // overrides; each of those marks it dirty. Otherwise the last result still holds.
    if (!visibilityDirty) return;
    visibilityDirty = false;
    const hidden: Node[] = [];
    for (const node of tree.all) {
      const st = stateOf(node);
      const eff = effective(node);
      const parentSt = node.parent ? nodeState.get(node.parent.id) : undefined;
      const logicHidden = eff.hidden === true && node.schema.hidden !== true;
      const staticHidden = node.schema.hidden === true && eff.hidden !== false;
      const clearHidden = !st.conditionShow || logicHidden || !!parentSt?.clearHidden;
      if (st.clearHidden && !clearHidden) fillNeeded = true;
      st.clearHidden = clearHidden;
      st.visible = !st.clearHidden && !staticHidden && (parentSt ? parentSt.visible : true);
      if (clearHidden) hidden.push(node);
    }
    clearHiddenNodes = hidden;
  }

  function clearHiddenPass(): void {
    if (!modes.writes(modeCtx)) return; // view never deletes data (spec 8.7)
    for (const node of clearHiddenNodes) {
      if (!hasData(node.kind) || !node.key) continue;
      const st = nodeState.get(node.id);
      if (!st?.clearHidden) continue;
      if (effective(node).clearOnHide === false) continue;
      if (hasIn(data, node.path)) write(node.path, undefined);
    }
  }

  function refreshPass(changed: ChangeSet | 'all', cause: CycleCause): void {
    if (cause.load || changed === 'all' || !modes.writes(modeCtx)) return;
    for (const node of passNodes().refresh) {
      const t = templateOf(node.schema);
      const others = createChangeSet(changed.paths.filter((c) => !pathsOverlap(c, node.path)));
      if (!others.size || !triggerMatches(node, t.refreshOn!, others)) continue;
      write(node.path, cloneJson(emptyValueOf(node)));
    }
  }

  // ---------- validation (spec section 9) ----------

  function validateNode(node: Node): FormError[] {
    if (!hasData(node.kind) || !node.key || node.kind === 'button') return [];
    const st = stateOf(node);
    const eff = effective(node);
    if (!st.visible && !eff.validateWhenHidden) return [];
    const value = getIn(data, node.path);
    const out: FormError[] = [];
    const emptyValue = emptyValueOf(node);
    const available = eff.validate?.onlyAvailableItems
      ? ((eff.values as Array<{ value: unknown }>) ?? (eff.data as { values?: Array<{ value: unknown }> })?.values ?? []).map((v) => v.value)
      : undefined;

    const runRules = (v: unknown, pathStr: string, path: PathSegment[], fullValueOnly: boolean | null) => {
      for (const rule of RULES) {
        if (fullValueOnly === true && !rule.fullValue) continue;
        if (fullValueOnly === false && rule.fullValue) continue;
        const failure = rule.check({
          component: eff,
          value: v,
          emptyValue,
          ...(available ? { availableValues: available } : {}),
          evaluateCustom: (code, kind) =>
            kind === 'json'
              ? evaluateSource(node, code, 'valid', { value: v ?? null, input: v })
              : evaluateSource(node, code, 'valid', { input: v, value: v, valid: true }),
        });
        if (failure) out.push(makeError(node, eff, failure, v, pathStr, path));
      }
    };
    if (eff.multiple && node.kind === 'input' && Array.isArray(value) && value.length > 0) {
      value.forEach((item, i) => runRules(item, `${node.pathStr}[${i}]`, [...node.path, i], false));
      runRules(value, node.pathStr, node.path, true);
    } else {
      runRules(value, node.pathStr, node.path, null);
    }
    if (node.def.validate) {
      const r = node.def.validate(value, { data, row: rowOf(node), schema: eff });
      if (r !== true) out.push(makeError(node, eff, { messageKey: r, ruleName: 'custom', params: {} }, value, node.pathStr, node.path));
    }
    if (st.serverError) out.push(makeError(node, eff, { messageKey: st.serverError, ruleName: 'server', params: {} }, value, node.pathStr, node.path));
    if (st.customError) out.push(makeError(node, eff, { messageKey: st.customError, ruleName: 'custom', params: {} }, value, node.pathStr, node.path));
    return out;
  }

  function makeError(node: Node, eff: ComponentSchema, failure: { messageKey: string; ruleName: string; params: Record<string, unknown> }, value: unknown, pathStr: string, path: PathSegment[]): FormError {
    const ctx = contextFor(node);
    const field = expr.interpolate(String(eff.errorLabel || eff.label || eff.placeholder || eff.key), ctx);
    const custom = eff.validate?.customMessage as string | undefined;
    const tpl = custom ? custom : eff.errors?.[failure.messageKey] ?? translate(failure.messageKey, options.language, options.i18n);
    const message = expr.interpolate(tpl, { ...ctx, field, ...failure.params });
    return {
      message,
      level: 'error',
      path,
      formattedKeyOrPath: pathStr,
      context: { key: node.key, label: field, path: pathStr, value, index: node.rowIndexes[0] ?? 0, validator: failure.ruleName },
      ruleName: failure.ruleName,
      component: eff,
    };
  }

  function computeErrors(all: boolean, filter?: (node: Node) => boolean): FormError[] {
    if (!modes.validates(modeCtx) || readOnly) return [];
    const out: FormError[] = [];
    // After a change only dirty / server-error fields are validated: read them from the flagged
    // set (in form order) instead of walking every cell. Duplicate ids share a state: walk all.
    if (!all && tree.all.length === tree.byId.size) {
      const nodes: Node[] = [];
      for (const st of flagged) {
        const n = tree.byId.get(st.id);
        if (n && nodeState.get(st.id) === st) nodes.push(n);
      }
      nodes.sort((a, b) => a.order - b.order);
      for (const n of nodes) out.push(...validateNode(n));
      return out;
    }
    for (const node of tree.all) {
      // Read without creating: a node with no state yet is neither dirty nor in error. This
      // runs after every change, over every cell of a large grid.
      const st = nodeState.get(node.id);
      const marked = !!st && (st.dirty || !!st.serverError);
      if (filter && !filter(node)) {
        if (marked) out.push(...validateNode(node));
        continue;
      }
      if (!all && !marked) continue;
      out.push(...validateNode(node));
    }
    return out;
  }

  // ---------- notifications ----------

  function emitChange(changed: string[], source: ChangeEvent['source']): void {
    version++;
    errors = computeErrors(false);
    for (const l of listeners) l();
    if (changed.length || source === 'load') {
      const evt: ChangeEvent = { data, changed, source };
      for (const h of handlers.get('change') ?? []) h(evt);
    }
  }

  /** Changes requested from inside a change handler; run after it returns, never nested. */
  let emitting = false;
  const queued: Array<{ paths: PathSegment[][]; cause: CycleCause }> = [];

  function change(paths: PathSegment[][], cause: CycleCause): void {
    if (emitting) {
      queued.push({ paths, cause });
      return;
    }
    if (batchDepth > 0) {
      if (!batched) batched = { paths: [], cause };
      batched.paths.push(...paths);
      if (cause.editedId) batched.cause.editedId = cause.editedId;
      return;
    }
    const changed = runCycle(paths, cause);
    emitGuarded(changed, cause.source);
    for (let n = 0; queued.length; n++) {
      if (n >= MAX_REENTRANT_CHANGES) {
        reportLoop({ kind: 'reentrant', paths: [...new Set(queued.flatMap((q) => q.paths.map(formatPath)))] });
        queued.length = 0;
        break;
      }
      const next = queued.shift()!;
      emitGuarded(runCycle(next.paths, next.cause), next.cause.source);
    }
  }

  function emitGuarded(changed: string[], source: ChangeEvent['source']): void {
    emitting = true;
    try {
      emitChange(changed, source);
    } finally {
      emitting = false;
    }
  }

  // ---------- public API ----------

  const engine: FormEngine = {
    mode,
    form,
    getData: () => data,
    getVersion: () => version,
    feature(pathOrKey, name, opts = {}) {
      const node = findNode(pathOrKey);
      if (!node) return undefined;
      const { descriptor, setting } = featureSetting(node, name);
      const on = setting.enabled === undefined ? true : evalFeatureRule(ruleHost(node, opts.rowIndex), setting.enabled, opts.rowIndex === undefined ? {} : { index: opts.rowIndex });
      return {
        name,
        enabled: on === undefined || on === null ? true : !!on,
        options: optionsOf(descriptor, setting),
        hasBefore: setting.before !== undefined,
        hasAfter: setting.after !== undefined,
        dynamic: setting.enabled !== undefined && typeof setting.enabled !== 'boolean',
      };
    },
    runFeatureHook(pathOrKey, name, phase, params = {}, opts = {}) {
      const grid = findNode(pathOrKey);
      if (!grid) return { allowed: true };
      const node = ruleHost(grid, opts.rowIndex);
      const rule = featureSetting(grid, name).setting[phase];
      if (rule === undefined) return { allowed: true };
      let r: unknown;
      if (typeof rule === 'string') {
        // Hooks may `return` a verdict or set `result`; with neither, they allow.
        const code = /\breturn\b/.test(rule) ? `result = (function () { ${rule}\n})();` : `result = true; ${rule}`;
        r = evaluateSource(node, code, 'result', { params });
      } else r = evaluateSource(node, rule, 'result', { params });
      if (phase === 'after') return { allowed: true };
      if (r === false) return { allowed: false };
      if (typeof r === 'string' && r) return { allowed: false, message: r };
      return { allowed: true };
    },
    featuresOf: (type) => descriptorsOf(type),
    formFeature(name) {
      const descriptor = FORM_FEATURES.find((d) => d.name === name);
      const formLevel = (form.formx as { features?: FeatureDefaults } | undefined)?.features;
      const setting = mergeSettings([descriptor?.default === false ? false : undefined, options.features?.form?.[name], formLevel?.form?.[name]]);
      const on = setting.enabled === undefined ? true : evalFeatureRule(undefined, setting.enabled, {});
      return {
        name,
        enabled: on === undefined || on === null ? true : !!on,
        options: optionsOf(descriptor, setting),
        hasBefore: setting.before !== undefined,
        hasAfter: setting.after !== undefined,
        dynamic: setting.enabled !== undefined && typeof setting.enabled !== 'boolean',
      };
    },
    newRow(gridPath, index) {
      const node = findNode(gridPath);
      if (!node) return {};
      const rows = (getIn(data, node.path) as unknown[] | undefined) ?? [];
      return newRowFor(node, index ?? rows.length, rows);
    },
    getTree: () => tree,
    instance: () => rootFacade,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    on(event, handler) {
      let set = handlers.get(event);
      if (!set) handlers.set(event, (set = new Set()));
      set.add(handler);
      return () => set!.delete(handler);
    },
    emit(event, payload) {
      for (const h of handlers.get(event) ?? []) h(payload);
      // Custom events can fire logic triggers of type "event".
      if (event !== 'change' && tree.all.some((n) => templateOf(n.schema).logic.some((r) => r.trigger?.type === 'event' && r.trigger.event === event))) {
        change([], { source: 'event', events: [{ name: event, payload }] });
      }
    },
    getNode: (p) => findNode(p),
    getValue: (p) => getIn(data, parsePath(p)),
    isVisible: (p) => {
      const n = findNode(p);
      return n ? (nodeState.get(n.id)?.visible ?? true) : false;
    },
    lookup(pathOrKey, ref) {
      const p = resolveRef(findNode(pathOrKey), ref);
      return { path: formatPath(p), value: getIn(data, p) };
    },
    getField(pathOrKey) {
      const node = findNode(pathOrKey);
      if (!node) return undefined;
      // Every notification bumps the version: between notifications a field's state cannot
      // change, so each subscribed component pays for at most one rebuild per change.
      const cachedAt = fieldVersion.get(node.id);
      if (cachedAt === version && cycling === 0) return fieldCache.get(node.id);
      const st = stateOf(node);
      const eff = effective(node);
      const fieldErrors = errorsAt(node.pathStr);
      const next: FieldState = {
        schema: eff,
        // Layout and content components hold no value (their path is []), not the whole data.
        value: node.path.length ? getIn(data, node.path) : undefined,
        visible: st.visible,
        disabled: readOnly || !!eff.disabled,
        required: !!eff.validate?.required,
        errors: fieldErrors,
        dirty: st.dirty,
        ...(st.displayValue !== undefined ? { displayValue: st.displayValue } : {}),
      };
      const prev = fieldCache.get(node.id);
      if (prev && prev.schema === next.schema && Object.is(prev.value, next.value) && prev.visible === next.visible && prev.disabled === next.disabled && prev.dirty === next.dirty && prev.displayValue === next.displayValue && deepEqual(prev.errors.map((e) => e.message), next.errors.map((e) => e.message))) {
        if (cycling === 0) fieldVersion.set(node.id, version);
        return prev;
      }
      fieldCache.set(node.id, next);
      if (cycling === 0) fieldVersion.set(node.id, version);
      return next;
    },
    setValue(path, value, opts = {}) {
      if (mode === 'view') return; // view mode never changes data (spec 8.7)
      const segs = parsePath(path);
      const node = tree.byPath.get(formatPath(segs));
      let v = value;
      if (node?.def.normalize) v = node.def.normalize(v, node.schema);
      pendingWrites = [];
      const changed = write(segs, v);
      if (node) {
        const st = stateOf(node);
        if (opts.markDirty !== false) {
          st.dirty = true;
          syncFlag(st);
        }
        if (opts.userEdit !== false) st.userEdited = true;
      }
      if (!changed && !opts.userEdit) return;
      const synced = node && changed ? syncSiblings(node, v, opts.userEdit !== false) : [];
      const cause: CycleCause = { source: opts.userEdit === false ? 'api' : 'user' };
      if (node && opts.userEdit !== false) cause.editedId = node.id;
      change([segs, ...synced], cause);
    },
    batch(fn) {
      batchDepth++;
      try {
        fn();
      } finally {
        batchDepth--;
      }
      if (batchDepth === 0 && batched) {
        const b = batched;
        batched = null;
        change(b.paths, b.cause);
      }
    },
    setSubmission(sub) {
      data = cloneJson(sub.data ?? {});
      fromSubmission = sub.data !== undefined;
      nodeState.clear();
      flagged.clear();
      rebuild();
      const changed = runCycle('all', { source: 'load', load: true });
      emitChange(changed, 'load');
    },
    addRow(gridPath, row = {}, index) {
      if (mode === 'view') return;
      const segs = parsePath(gridPath);
      const rows = [...((getIn(data, segs) as unknown[]) ?? [])];
      rows.splice(index ?? rows.length, 0, cloneJson(row));
      pendingWrites = [];
      write(segs, rows);
      change([segs], { source: 'rows' });
    },
    removeRow(gridPath, index) {
      if (mode === 'view') return;
      const segs = parsePath(gridPath);
      const rows = [...((getIn(data, segs) as unknown[]) ?? [])];
      rows.splice(index, 1);
      pendingWrites = [];
      // Later rows re-index (spec section 6, rule 2): their per-row state moves with them.
      shiftRowState(segs, index, -1);
      write(segs, rows);
      change([segs], { source: 'rows' });
    },
    moveRow(gridPath, from, to) {
      if (mode === 'view') return;
      const segs = parsePath(gridPath);
      const rows = [...((getIn(data, segs) as unknown[]) ?? [])];
      const [moved] = rows.splice(from, 1);
      rows.splice(to, 0, moved);
      pendingWrites = [];
      write(segs, rows);
      change([segs], { source: 'rows' });
    },
    recalculate(path) {
      const segs = path ? parsePath(path) : [];
      const changed = runCycle(path ? [segs] : 'all', { source: 'recalculate' });
      emitChange(changed, 'recalculate');
    },
    validate(opts = {}) {
      const all = opts.all ?? true;
      if (all)
        for (const n of tree.all) {
          if (opts.filter && !opts.filter(n)) continue;
          const st = stateOf(n);
          st.dirty = true;
          syncFlag(st);
        }
      errors = computeErrors(all, opts.filter);
      version++;
      for (const l of listeners) l();
      return errors;
    },
    getErrors: () => errors,
    setServerErrors(list) {
      for (const st of [...flagged]) {
        delete st.serverError;
        syncFlag(st);
      }
      for (const e of list) {
        const n = findNode(e.path);
        if (n) {
          const st = stateOf(n);
          st.serverError = e.message;
          syncFlag(st);
        }
      }
      errors = computeErrors(false);
      version++;
      for (const l of listeners) l();
    },
    checkValidity: () => computeErrors(true).length === 0,
    touch(pathOrKey) {
      const node = findNode(pathOrKey);
      if (!node) return;
      const blurred = stateOf(node);
      blurred.dirty = true;
      syncFlag(blurred);
      // Blur logic (trigger event "blur") runs only for components that declare it.
      if (mode !== 'view' && templateOf(node.schema).logic.some((r) => r.trigger?.type === 'event' && r.trigger.event === 'blur')) {
        change([], { source: 'event', blurredId: node.id });
        return;
      }
      errors = computeErrors(false);
      version++;
      for (const l of listeners) l();
    },
    submit() {
      const errs = engine.validate({ all: true });
      return { valid: errs.length === 0, errors: errs, submission: { data: submissionData(), state: 'submitted' } };
    },
    visiblePaths() {
      const out: string[] = [];
      for (const n of tree.all) {
        if (!(nodeState.get(n.id)?.visible ?? true)) continue;
        out.push(hasData(n.kind) && n.key ? n.pathStr : `layout:${n.fullPath}`);
      }
      return out;
    },
    interpolate(text, pathOrKey, extra) {
      const node = pathOrKey ? findNode(pathOrKey) : undefined;
      return expr.interpolate(text, contextFor(node, extra));
    },
    evaluate(source, pathOrKey, returns = 'value', extra) {
      const node = pathOrKey ? findNode(pathOrKey) : undefined;
      return runScript(node, source, returns, extra);
    },
    destroy() {
      listeners.clear();
      handlers.clear();
    },
  };

  /**
   * formx.sync: copies an edited grid cell to the same cell of every other row whose
   * matchOn fields are equal (same currency and status → same ROE). Returns the paths
   * written so they join the edit's change cycle. Locked target cells are left alone.
   */
  function syncSiblings(node: Node, value: unknown, userEdit: boolean): PathSegment[][] {
    const cfg = node.schema.formx?.sync;
    if (!cfg || !Array.isArray(cfg.matchOn) || !cfg.matchOn.length) return [];
    if (!userEdit && cfg.onApiEdits === false) return [];
    if (mode === 'view' || readOnly) return [];
    const rowScope = node.rowScopes[0];
    if (!rowScope || typeof rowScope[rowScope.length - 1] !== 'number') return [];
    const gridPath = rowScope.slice(0, -1);
    const self = rowScope[rowScope.length - 1] as number;
    const rel = node.path.slice(rowScope.length);
    const rows = getIn(data, gridPath);
    if (!Array.isArray(rows)) return [];
    const matchPaths = cfg.matchOn.map((p) => parsePath(String(p)));
    const keyOf = (v: unknown): string => {
      if (v === null || v === undefined || v === '') return '';
      if (typeof v === 'object') {
        const id = (v as Record<string, unknown>).id;
        return id !== undefined ? `id:${String(id)}` : JSON.stringify(v);
      }
      return `v:${String(v).trim().toUpperCase()}`;
    };
    const signature = (row: unknown) => matchPaths.map((p) => keyOf(getIn(row, p))).join('|');
    const want = signature(rows[self]);
    // An empty match key (no currency yet) never syncs: it would join every blank row.
    if (matchPaths.some((p) => keyOf(getIn(rows[self], p)) === '')) return [];
    const out: PathSegment[][] = [];
    for (let j = 0; j < rows.length; j++) {
      if (j === self || signature(rows[j]) !== want) continue;
      const target = [...gridPath, j, ...rel];
      const targetNode = tree.byPath.get(formatPath(target));
      if (cfg.skipDisabled !== false && targetNode) {
        const ts = nodeState.get(targetNode.id);
        if (effective(targetNode).disabled || (ts && !ts.visible)) continue;
      }
      if (write(target, cloneJson(value))) {
        out.push(target);
        if (targetNode && userEdit) stateOf(targetNode).userEdited = true;
      }
    }
    return out;
  }

  /** Submission data without persistent:false and client-only keys (spec section 4). */
  function submissionData(): Record<string, unknown> {
    // Screen-only state (page.x) is never submitted.
    let out = unsetIn(data, [PAGE_KEY]);
    for (const n of tree.all) {
      const p = effective(n).persistent;
      if (hasData(n.kind) && n.key && (p === false || p === 'client-only')) out = unsetIn(out, n.path);
    }
    return out;
  }

  function shiftRowState(gridPath: PathSegment[], index: number, delta: number): void {
    const prefix = formatPath(gridPath);
    const moved = new Map<string, NodeState>();
    for (const [id, st] of nodeState) {
      const [full, p] = id.split('#') as [string, string];
      if (!p?.startsWith(`${prefix}[`)) continue;
      const m = /^\[(\d+)\](.*)$/.exec(p.slice(prefix.length));
      if (!m) continue;
      const i = Number(m[1]);
      nodeState.delete(id);
      if (i === index && delta < 0) {
        flagged.delete(st);
        continue;
      }
      if (i > index) moved.set(`${full}#${prefix}[${i + delta}]${m[2]}`, st);
      else moved.set(id, st);
    }
    for (const [id, st] of moved) {
      st.id = id;
      nodeState.set(id, st);
    }
    visibilityDirty = true;
  }

  // Initial load.
  const initialChanged = runCycle('all', { source: 'load', load: true });
  version = 1;
  errors = computeErrors(false);
  void initialChanged;
  return engine;
}
