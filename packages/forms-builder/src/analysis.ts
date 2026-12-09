/**
 * Static checks of a form for the builder (spec section 10, builder additions 2 and 5): for each
 * component, what its rules read and which rules read it (the dependency inspector), and a lint
 * list: duplicate data keys, rules that read a field the form does not have, cycles in
 * calculations, and clearOnHide on a field that calculations read.
 *
 * Reads come from the core's own expression compiler, so the inspector lists what the engine
 * tracks. JavaScript that can reach data in ways a scan cannot see (instance, eval, …) reads
 * "anything"; that is said, not guessed at.
 */
import { createExpressionEngine, type ComponentSchema, type Dep, type FormSchema } from '@formx/forms-core';
import { GRIDS, walk, type WalkEntry } from './model.js';

/** Where in a component a rule lives. */
export type RuleSlot = 'calculate' | 'default' | 'condition' | 'validation' | 'logic' | 'logic action';

export const SLOT_LABELS: Record<RuleSlot, string> = {
  calculate: 'Calculated value',
  default: 'Default value',
  condition: 'Shown when',
  validation: 'Custom validation',
  logic: 'Logic trigger',
  'logic action': 'Logic action',
};

/** One component of the form. */
export interface ComponentInfo {
  id: string;
  key: string;
  label: string;
  type: string;
  /** Data path without row indexes ("lines.qty"); "" for layout. */
  path: string;
  /** Path of the grid whose rows hold it ("lines"), if any. */
  grid?: string;
}

export interface ReadInfo {
  slot: RuleSlot;
  /** Fields read, by data path; a read of a whole grid or container lists that grid or container. */
  fields: string[];
  /** Data read that no field holds ("data.rate" with no rate field). */
  missing: string[];
  /** The rule can read any data (JavaScript using instance, eval, …): its reads are unknown. */
  anything: boolean;
}

export interface ComponentDeps extends ComponentInfo {
  reads: ReadInfo[];
  /** Rules elsewhere that read this field: the component (by id) and the slot. */
  readBy: Array<{ id: string; slot: RuleSlot }>;
}

export type LintCode = 'duplicate-key' | 'missing-reference' | 'calculation-cycle' | 'clear-on-hide-source' | 'unknown-reads';

export interface LintIssue {
  severity: 'error' | 'warning' | 'info';
  code: LintCode;
  /** Component the issue is about (builder id), to open its settings. */
  id: string;
  message: string;
}

export interface FormAnalysis {
  /** Every component, by builder id. */
  components: Map<string, ComponentDeps>;
  /** Data fields: path → id. */
  fieldAt: Map<string, string>;
  issues: LintIssue[];
}

/** Display-only types: they hold no data. */
const NO_DATA = new Set(['button', 'htmlelement', 'content']);

const engine = createExpressionEngine();
/** Variables a rule can use that are not data (they never make a "missing field"). */
const EXTRA = ['instance', 'self', 'parent', 'form', 'submission', 'rows', 'parentRow'];

type Returns = 'value' | 'show' | 'valid' | 'result';
interface RuleSource {
  slot: RuleSlot;
  source?: unknown;
  returns: Returns;
  /** Simple conditions name fields directly (keys or paths). */
  refs?: string[];
}

/** Every rule in a component, in the slots Form.io has them. */
function rulesOf(c: ComponentSchema): RuleSource[] {
  const out: RuleSource[] = [];
  const calc = c.formx?.calculateValue ?? c.calculateValue;
  if (calc) out.push({ slot: 'calculate', source: calc, returns: 'value' });
  const def = c.formx?.customDefaultValue ?? c.customDefaultValue;
  if (def) out.push({ slot: 'default', source: def, returns: 'value' });
  const cond = c.conditional as { json?: unknown; when?: string; conditions?: Array<{ component?: string }> } | undefined;
  if (c.customConditional) out.push({ slot: 'condition', source: `show = true; ${String(c.customConditional)};`, returns: 'show' });
  else if (cond?.json) out.push({ slot: 'condition', source: cond.json, returns: 'show' });
  else if (cond?.when) out.push({ slot: 'condition', returns: 'show', refs: [cond.when] });
  else if (cond?.conditions?.length) out.push({ slot: 'condition', returns: 'show', refs: cond.conditions.map((x) => x.component ?? '').filter(Boolean) });
  const v = c.validate as { custom?: string; json?: unknown } | undefined;
  if (v?.custom) out.push({ slot: 'validation', source: v.custom, returns: 'valid' });
  if (v?.json) out.push({ slot: 'validation', source: v.json, returns: 'valid' });
  for (const rule of Array.isArray(c.logic) ? c.logic : []) {
    const t = rule.trigger as { type?: string; javascript?: string; json?: unknown; simple?: { when?: string; conditions?: Array<{ component?: string }> } } | undefined;
    if (t?.type === 'javascript' && t.javascript) out.push({ slot: 'logic', source: t.javascript, returns: 'result' });
    else if (t?.type === 'json' && t.json) out.push({ slot: 'logic', source: t.json, returns: 'result' });
    else if (t?.type === 'simple' && t.simple) {
      const refs = t.simple.conditions?.length ? t.simple.conditions.map((x) => x.component ?? '').filter(Boolean) : t.simple.when ? [t.simple.when] : [];
      if (refs.length) out.push({ slot: 'logic', returns: 'result', refs });
    }
    for (const a of (rule.actions ?? []) as Array<{ type?: string; value?: string; schemaDefinition?: string }>) {
      if (a.type === 'value' && a.value) out.push({ slot: 'logic action', source: a.value, returns: 'value' });
      if (a.type === 'mergeComponentSchema' && a.schemaDefinition) out.push({ slot: 'logic action', source: a.schemaDefinition, returns: 'value' });
    }
  }
  return out;
}

/** Can a rule hide this component (and so clear its value under clearOnHide)? */
function canHide(c: ComponentSchema): boolean {
  const cond = c.conditional as { json?: unknown; when?: string; conditions?: unknown[] } | undefined;
  if (c.customConditional || cond?.json || cond?.when || cond?.conditions?.length) return true;
  return (Array.isArray(c.logic) ? c.logic : []).some((r) =>
    ((r.actions ?? []) as Array<{ type?: string; property?: { value?: string } }>).some((a) => a.type === 'property' && a.property?.value === 'hidden'),
  );
}

const labelOf = (c: ComponentSchema) => String(c.label ?? c.title ?? c.legend ?? c.key ?? c.type);

export function analyzeForm(form: FormSchema): FormAnalysis {
  const entries = walk(form).filter((e) => e.c && typeof e.c === 'object' && e.c.id);
  const isData = (e: WalkEntry) => !!e.path && !NO_DATA.has(e.c.type);
  const gridOf = new Map<ComponentSchema, string>();
  for (const e of entries) if (GRIDS.has(e.c.type) && isData(e)) gridOf.set(e.c, e.tplPath);
  const components = new Map<string, ComponentDeps>();
  const fieldAt = new Map<string, string>();
  const byKey = new Map<string, string[]>();
  const issues: LintIssue[] = [];
  const at = (id: string) => components.get(id)!;

  for (const e of entries) {
    const id = String(e.c.id);
    const grid = e.grid ? gridOf.get(e.grid) : undefined;
    components.set(id, { id, key: String(e.c.key ?? ''), label: labelOf(e.c), type: e.c.type, path: isData(e) ? e.tplPath : '', ...(grid ? { grid } : {}), reads: [], readBy: [] });
    if (!isData(e)) continue;
    // Duplicate data keys: two fields at one data path overwrite each other's value.
    const first = fieldAt.get(e.tplPath);
    if (first) {
      issues.push({ severity: 'error', code: 'duplicate-key', id, message: `"${labelOf(e.c)}" uses the key "${e.c.key}", already used by "${at(first).label}" at the same level: they overwrite each other's value.` });
      continue;
    }
    fieldAt.set(e.tplPath, id);
    const k = String(e.c.key);
    byKey.set(k, [...(byKey.get(k) ?? []), e.tplPath]);
  }

  /** Keys that request buttons and data sources put data under (no field holds them). */
  const writtenRoots = new Set<string>(['$page']);
  const collectInto = (x: unknown): void => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) {
      x.forEach(collectInto);
      return;
    }
    for (const [k, val] of Object.entries(x)) {
      if ((k === 'into' || k === 'path') && typeof val === 'string' && val) writtenRoots.add(val.replace(/^page\./, '$page.').split(/[.[]/)[0]!);
      else collectInto(val);
    }
  };
  for (const e of entries) collectInto(e.c.formx);

  /** The field holding a data path: the longest field path that is the path or a prefix of it. */
  const resolve = (p: string): string | undefined => {
    for (let cut = p; cut; cut = cut.includes('.') ? cut.slice(0, cut.lastIndexOf('.')) : '') if (fieldAt.has(cut)) return cut;
    return undefined;
  };
  const depToPath = (d: Exclude<Dep, '*'>, grid: string | undefined): string => {
    const keys = d.path.filter((s): s is string => typeof s === 'string');
    return d.scope === 'row' && grid ? [grid, ...keys].join('.') : keys.join('.');
  };
  /** A simple-condition reference: a key or a data path (Form.io looks up both). */
  const refToPath = (ref: string, grid: string | undefined): string | undefined => {
    const clean = ref.replace(/^data\./, '').replace(/\[\d*\]/g, '');
    if (grid && fieldAt.has(`${grid}.${clean}`)) return `${grid}.${clean}`;
    return resolve(clean) ?? byKey.get(clean.split('.').pop()!)?.[0];
  };

  for (const e of entries) {
    const me = at(String(e.c.id));
    // Rules inside grid rows see the row; a grid's own rules see the form data.
    const grid = me.grid;
    for (const r of rulesOf(e.c)) {
      const info: ReadInfo = { slot: r.slot, fields: [], missing: [], anything: false };
      const add = (p: string | undefined, raw: string) => {
        if (p) {
          if (!info.fields.includes(p)) info.fields.push(p);
        } else if (!writtenRoots.has(raw.replace(/^(data|row)\./, '').split('.')[0]!) && !info.missing.includes(raw)) info.missing.push(raw);
      };
      if (r.refs) for (const ref of r.refs) add(refToPath(ref, grid), ref);
      else {
        let deps: Dep[];
        try {
          deps = engine.compile(r.source, r.returns, { extraVars: EXTRA }).deps;
        } catch {
          deps = ['*'];
        }
        for (const d of deps) {
          if (d === '*') {
            info.anything = true;
            continue;
          }
          const p = depToPath(d, grid);
          if (p) add(resolve(p), `${d.scope}.${d.path.filter((x) => typeof x === 'string').join('.')}`);
        }
      }
      me.reads.push(info);
      for (const p of info.fields) {
        const target = at(fieldAt.get(p)!);
        if (!target.readBy.some((x) => x.id === me.id && x.slot === r.slot)) target.readBy.push({ id: me.id, slot: r.slot });
      }
      for (const m of info.missing) {
        issues.push({ severity: 'warning', code: 'missing-reference', id: me.id, message: `${SLOT_LABELS[r.slot]} of "${me.label}" reads ${m}, but the form has no field there.` });
      }
      if (info.anything && (r.slot === 'calculate' || r.slot === 'condition')) {
        issues.push({ severity: 'info', code: 'unknown-reads', id: me.id, message: `${SLOT_LABELS[r.slot]} of "${me.label}" uses JavaScript that can read any field (instance, eval, …), so it re-runs on every change.` });
      }
    }
  }

  // Cycles among calculations: A is calculated from B and B (directly or through others) from A.
  // A read of a whole grid is a read of the grid, not of every column, so a row share of a total
  // that sums another column is not a cycle.
  const calcReads = new Map<string, string[]>();
  for (const [p, id] of fieldAt) {
    const calc = at(id).reads.filter((r) => r.slot === 'calculate');
    if (calc.length) calcReads.set(p, calc.flatMap((r) => r.fields).filter((x) => x !== p));
  }
  const reported = new Set<string>();
  const state = new Map<string, 1 | 2>();
  const stack: string[] = [];
  const labelAt = (p: string) => `"${at(fieldAt.get(p)!).label}"`;
  const visit = (p: string) => {
    state.set(p, 1);
    stack.push(p);
    for (const q of calcReads.get(p) ?? []) {
      if (!calcReads.has(q)) continue;
      if (state.get(q) === 1) {
        const cycle = stack.slice(stack.indexOf(q));
        const sig = [...cycle].sort().join('|');
        if (!reported.has(sig)) {
          reported.add(sig);
          issues.push({ severity: 'error', code: 'calculation-cycle', id: fieldAt.get(q)!, message: `Calculations go round in a circle: ${[...cycle, q].map(labelAt).join(' → ')}. Each change recalculates them until the loop limit stops it.` });
        }
      } else if (!state.has(q)) visit(q);
    }
    stack.pop();
    state.set(p, 2);
  };
  for (const p of calcReads.keys()) if (!state.has(p)) visit(p);

  // clearOnHide (Form.io's default) on a field a rule can hide and calculations read.
  for (const e of entries) {
    const me = at(String(e.c.id));
    if (!me.path || fieldAt.get(me.path) !== me.id || e.c.clearOnHide === false || !canHide(e.c)) continue;
    const calcs = [...new Set(me.readBy.filter((r) => r.slot === 'calculate').map((r) => `"${at(r.id).label}"`))];
    if (calcs.length) {
      issues.push({ severity: 'warning', code: 'clear-on-hide-source', id: me.id, message: `"${me.label}" is cleared when hidden (clearOnHide), and ${calcs.join(', ')} ${calcs.length > 1 ? 'are' : 'is'} calculated from it: hiding it changes ${calcs.length > 1 ? 'their values' : 'its value'}.` });
    }
  }

  const rank = { error: 0, warning: 1, info: 2 } as const;
  issues.sort((a, b) => rank[a.severity] - rank[b.severity]);
  return { components, fieldAt, issues };
}
