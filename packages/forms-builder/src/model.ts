/**
 * Pure schema editing for the builder. A component is addressed by a "slot path": the list of
 * steps from the form root to the child array that holds it, plus its index there. Every
 * operation returns a new form (structural sharing), so undo is a list of previous forms.
 */
import type { ComponentSchema, FormSchema } from '@formx/forms-core';

/** One step down into a container: its index in the current list, then which child list. */
export interface Step {
  index: number;
  /** "components", or "columns.2" (column 2 of a columns layout), or "tabs.1" (tab 1). */
  slot: string;
}

/** Where a component lives: the steps to its list, and its index in that list. */
export interface Address {
  parent: Step[];
  index: number;
}

const LAYOUT_COLUMNS = 'columns';

/** Child lists a component offers for dropping, with a display name for each. */
export function slotsOf(c: ComponentSchema): Array<{ slot: string; label: string }> {
  if (c.type === LAYOUT_COLUMNS) return ((c.columns ?? []) as unknown[]).map((_, i) => ({ slot: `columns.${i}`, label: `Column ${i + 1}` }));
  if (c.type === 'tabs') return ((c.components ?? []) as unknown as Array<{ label?: string }>).map((t, i) => ({ slot: `tabs.${i}`, label: t.label ?? `Tab ${i + 1}` }));
  if (c.type === 'table') return ((c.rows ?? []) as unknown[][]).flatMap((row, r) => row.map((_, k) => ({ slot: `table.${r}.${k}`, label: `Row ${r + 1}, cell ${k + 1}` })));
  if (CONTAINERS.has(c.type)) return [{ slot: 'components', label: '' }];
  // Any other component with a `components` list holds children too (page blocks such as Stack,
  // Card and Repeater, and custom containers): its default schema just includes components: [].
  if (Array.isArray(c.components) && !NOT_CONTAINERS.has(c.type)) return [{ slot: 'components', label: '' }];
  return [];
}

/** Types with a `components` key that are not drop targets (a nested form's own fields). */
const NOT_CONTAINERS = new Set(['form', 'resource']);

/** Components whose children live in `components`. */
export const CONTAINERS = new Set(['panel', 'fieldset', 'well', 'container', 'datagrid', 'editgrid', 'formxDataSheet', 'formxList']);
/** Containers whose children are row cells (each child becomes a grid column). */
export const GRIDS = new Set(['datagrid', 'editgrid', 'formxDataSheet', 'formxList']);

function listAt(c: ComponentSchema, slot: string): ComponentSchema[] {
  if (slot === 'components') return (c.components ?? []) as ComponentSchema[];
  const [kind, i] = slot.split('.') as [string, string];
  if (kind === 'columns') return (((c.columns ?? []) as Array<{ components?: ComponentSchema[] }>)[Number(i)]?.components ?? []) as ComponentSchema[];
  if (kind === 'tabs') return (((c.components ?? []) as unknown as Array<{ components?: ComponentSchema[] }>)[Number(i)]?.components ?? []) as ComponentSchema[];
  if (kind === 'table') {
    const [, r, k] = slot.split('.');
    return ((((c.rows ?? []) as Array<Array<{ components?: ComponentSchema[] }>>)[Number(r)] ?? [])[Number(k)]?.components ?? []) as ComponentSchema[];
  }
  return [];
}

function withList(c: ComponentSchema, slot: string, list: ComponentSchema[]): ComponentSchema {
  if (slot === 'components') return { ...c, components: list };
  const [kind, i] = slot.split('.') as [string, string];
  const n = Number(i);
  if (kind === 'columns') {
    const cols = [...((c.columns ?? []) as Array<Record<string, unknown>>)];
    cols[n] = { ...cols[n], components: list };
    return { ...c, columns: cols } as ComponentSchema;
  }
  if (kind === 'tabs') {
    const tabs = [...((c.components ?? []) as unknown as Array<Record<string, unknown>>)];
    tabs[n] = { ...tabs[n], components: list };
    return { ...c, components: tabs as unknown as ComponentSchema[] };
  }
  if (kind === 'table') {
    const [, r, k] = slot.split('.').map(Number) as [number, number, number];
    const rows = ((c.rows ?? []) as Array<Array<Record<string, unknown>>>).map((row) => [...row]);
    rows[r]![k] = { ...rows[r]![k], components: list };
    return { ...c, rows } as ComponentSchema;
  }
  return c;
}

/** The list at a parent path. */
export function listOf(form: FormSchema, parent: Step[]): ComponentSchema[] {
  let list = form.components;
  for (const step of parent) {
    const c = list[step.index];
    if (!c) return [];
    list = listAt(c, step.slot);
  }
  return list;
}

export function getAt(form: FormSchema, a: Address): ComponentSchema | undefined {
  return listOf(form, a.parent)[a.index];
}

/** Replaces the list at `parent`, rebuilding every container on the way up. */
function setList(form: FormSchema, parent: Step[], list: ComponentSchema[]): FormSchema {
  const rec = (items: ComponentSchema[], depth: number): ComponentSchema[] => {
    if (depth === parent.length) return list;
    const step = parent[depth]!;
    const copy = [...items];
    const c = copy[step.index]!;
    copy[step.index] = withList(c, step.slot, rec(listAt(c, step.slot), depth + 1));
    return copy;
  };
  return { ...form, components: rec(form.components, 0) };
}

export function insertAt(form: FormSchema, parent: Step[], index: number, c: ComponentSchema): FormSchema {
  const list = [...listOf(form, parent)];
  list.splice(Math.max(0, Math.min(index, list.length)), 0, c);
  return setList(form, parent, list);
}

export function removeAt(form: FormSchema, a: Address): FormSchema {
  const list = [...listOf(form, a.parent)];
  list.splice(a.index, 1);
  return setList(form, a.parent, list);
}

export function updateAt(form: FormSchema, a: Address, next: ComponentSchema): FormSchema {
  const list = [...listOf(form, a.parent)];
  list[a.index] = next;
  return setList(form, a.parent, list);
}

const samePrefix = (a: Step[], b: Step[]) => a.length <= b.length && a.every((s, i) => s.index === b[i]!.index && s.slot === b[i]!.slot);

/** True when `target` is `a` itself or inside it: a component cannot be dropped into itself. */
export function isInside(a: Address, target: Step[]): boolean {
  const self: Step[] = [...a.parent, { index: a.index, slot: '' }];
  return target.length >= self.length && samePrefix(a.parent, target) && target[a.parent.length]!.index === a.index;
}

/**
 * Moves a component to another list (or another place in the same list). Indexes in the
 * target path are corrected for the removal when source and target share a list.
 */
export function moveTo(form: FormSchema, from: Address, toParent: Step[], toIndex: number): FormSchema {
  if (isInside(from, toParent)) return form;
  const c = getAt(form, from);
  if (!c) return form;
  let parent = toParent;
  let index = toIndex;
  // Removing from an earlier position of the same list shifts the target index.
  if (samePrefix(from.parent, toParent) && from.parent.length === toParent.length && from.index < toIndex) index--;
  // Removing from a list that is an ancestor of the target shifts the step through it.
  if (samePrefix(from.parent, toParent) && toParent.length > from.parent.length) {
    const step = toParent[from.parent.length]!;
    if (step.index > from.index) parent = toParent.map((s, i) => (i === from.parent.length ? { ...s, index: s.index - 1 } : s));
  }
  return insertAt(removeAt(form, from), parent, index, c);
}

/** Every component in render order, with its address and whether it sits inside a grid row. */
export interface WalkEntry {
  c: ComponentSchema;
  at: Address;
  /** The grid whose rows hold this component, if any. */
  grid?: ComponentSchema;
  /** Data path inside its scope: "qty" in a grid row, "addr.city" in a container; "" for layout. */
  path: string;
  /** Data path from the root without row indexes ("lines.qty"); matches a rendered data-path minus [n]. */
  tplPath: string;
}

export function walk(form: FormSchema): WalkEntry[] {
  const out: WalkEntry[] = [];
  const rec = (list: ComponentSchema[], parent: Step[], grid: ComponentSchema | undefined, dataPrefix: string, tplPrefix: string) => {
    list.forEach((c, index) => {
      if (!c || typeof c !== 'object') return;
      const isData = c.input !== false && !!c.key && !NON_DATA.has(c.type);
      const path = isData ? (dataPrefix ? `${dataPrefix}.${c.key}` : c.key) : dataPrefix;
      const tplPath = isData ? (tplPrefix ? `${tplPrefix}.${c.key}` : c.key) : tplPrefix;
      out.push({ c, at: { parent, index }, ...(grid ? { grid } : {}), path: isData ? path : '', tplPath: isData ? tplPath : '' });
      for (const s of slotsOf(c)) {
        const nextGrid = GRIDS.has(c.type) ? c : grid;
        // Grid rows start a new "row" scope; containers add their key to the data path.
        const childPrefix = GRIDS.has(c.type) ? '' : c.type === 'container' ? path : dataPrefix;
        const childTpl = GRIDS.has(c.type) || c.type === 'container' ? tplPath : tplPrefix;
        rec(listAt(c, s.slot), [...parent, { index, slot: s.slot }], nextGrid, childPrefix, childTpl);
      }
    });
  };
  rec(form.components, [], undefined, '', '');
  return out;
}

let idSeq = 0;
/** A short random id like Form.io's ("e4kej2"). */
export const newId = () => `v${Date.now().toString(36).slice(-4)}${(idSeq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/**
 * Gives every component an `id` (Form.io JSON usually carries one); the builder selects by id.
 * Ids added to components that had none are recorded in `added`, so stripAddedIds can hand the
 * form back as it came in. `reuse` (type + key → id) gives a component without an id the id it
 * had before: JSON edited in the Form JSON view keeps its builder ids, so selection and the diff
 * still know each component.
 */
export function ensureIds(form: FormSchema, added?: Set<string>, reuse?: Map<string, string>): FormSchema {
  const seen = new Set<string>();
  const fix = (list: ComponentSchema[]): ComponentSchema[] =>
    list.map((c) => {
      if (!c || typeof c !== 'object' || !('type' in c)) {
        // tab entries and column cells: recurse into their components
        const cell = c as unknown as { components?: ComponentSchema[] };
        return (cell?.components ? { ...cell, components: fix(cell.components) } : c) as ComponentSchema;
      }
      const again = !c.id ? reuse?.get(`${c.type}:${String(c.key ?? '')}`) : undefined;
      const id = typeof c.id === 'string' && c.id && !seen.has(c.id) ? c.id : again && !seen.has(again) ? again : newId();
      if (!c.id) added?.add(id);
      seen.add(id);
      const next: ComponentSchema = { ...c, id };
      if (Array.isArray(c.components)) next.components = fix(c.components as ComponentSchema[]);
      if (Array.isArray(c.columns)) next.columns = (c.columns as Array<{ components?: ComponentSchema[] }>).map((col) => ({ ...col, components: fix(col.components ?? []) })) as never;
      if (Array.isArray(c.rows)) next.rows = (c.rows as Array<Array<{ components?: ComponentSchema[] }>>).map((row) => row.map((cell) => ({ ...cell, components: fix(cell.components ?? []) }))) as never;
      return next;
    });
  return { ...form, components: fix(form.components) };
}

/**
 * The form without the ids ensureIds added to components that had none, so a Form.io schema
 * comes back out of the builder byte-identical except for real edits (spec section 18 gate).
 * Branches with nothing to strip are returned as they are.
 */
export function stripAddedIds(form: FormSchema, added: ReadonlySet<string>): FormSchema {
  if (!added.size) return form;
  const list = (items: ComponentSchema[]): ComponentSchema[] => {
    const out = items.map(one);
    return out.some((x, i) => x !== items[i]) ? out : items;
  };
  const holder = <T extends { components?: ComponentSchema[] }>(h: T): T => {
    if (!h || !Array.isArray(h.components)) return h;
    const k = list(h.components);
    return k === h.components ? h : { ...h, components: k };
  };
  const one = (c: ComponentSchema): ComponentSchema => {
    if (!c || typeof c !== 'object') return c;
    let next = c;
    const copy = () => (next === c ? (next = { ...c }) : next);
    if (typeof c.id === 'string' && added.has(c.id)) delete copy().id;
    if (Array.isArray(c.components)) {
      // Tab entries (no type) come through here too; ensureIds never gives them an id.
      const k = list(c.components as ComponentSchema[]);
      if (k !== c.components) copy().components = k;
    }
    if (Array.isArray(c.columns)) {
      const cols = c.columns as Array<{ components?: ComponentSchema[] }>;
      const k = cols.map(holder);
      if (k.some((x, i) => x !== cols[i])) copy().columns = k as never;
    }
    if (Array.isArray(c.rows)) {
      const rows = c.rows as Array<Array<{ components?: ComponentSchema[] }>>;
      const k = rows.map((row) => {
        const r = row.map(holder);
        return r.some((x, i) => x !== row[i]) ? r : row;
      });
      if (k.some((x, i) => x !== rows[i])) copy().rows = k as never;
    }
    return next;
  };
  const components = list(form.components);
  return components === form.components ? form : { ...form, components };
}

/** Deep copy of a component with fresh ids and unique keys (Duplicate). */
export function cloneWithNewKeys(form: FormSchema, c: ComponentSchema): ComponentSchema {
  let f = form;
  const rename = (x: ComponentSchema): ComponentSchema => {
    if (!x || typeof x !== 'object') return x;
    const copy: ComponentSchema = { ...x };
    if ('type' in x) {
      copy.id = newId();
      if (x.key) {
        copy.key = uniqueKey(f, x.key);
        f = { ...f, components: [...f.components, { type: 'hidden', key: copy.key, input: true }] };
      }
    }
    if (Array.isArray(x.components)) copy.components = (x.components as ComponentSchema[]).map(rename);
    if (Array.isArray(x.columns)) copy.columns = (x.columns as Array<{ components?: ComponentSchema[] }>).map((col) => ({ ...col, components: (col.components ?? []).map(rename) })) as never;
    if (Array.isArray(x.rows)) copy.rows = (x.rows as Array<Array<{ components?: ComponentSchema[] }>>).map((row) => row.map((cell) => ({ ...cell, components: (cell.components ?? []).map(rename) }))) as never;
    return copy;
  };
  return rename(c);
}

const NON_DATA = new Set(['panel', 'fieldset', 'well', 'columns', 'tabs', 'table', 'htmlelement', 'content']);

/** Data fields a rule can reference: `data.x` everywhere, `row.x` for siblings inside the same grid. */
export function referenceableFields(form: FormSchema, from?: Address): Array<{ ref: string; label: string; type: string }> {
  const all = walk(form);
  const self = from ? all.find((e) => e.at.parent.length === from.parent.length && e.at.index === from.index && samePrefix(e.at.parent, from.parent)) : undefined;
  const out: Array<{ ref: string; label: string; type: string }> = [];
  for (const e of all) {
    if (!e.path || GRIDS.has(e.c.type) || e.c.type === 'button') continue;
    const label = String(e.c.label ?? e.c.key);
    if (e.grid) {
      if (self?.grid && self.grid === e.grid) out.push({ ref: `row.${e.path}`, label: `${label} (this row)`, type: e.c.type });
      continue;
    }
    out.push({ ref: `data.${e.path}`, label, type: e.c.type });
  }
  for (const e of all) if (GRIDS.has(e.c.type) && e.path) out.push({ ref: `data.${e.path}`, label: `${String(e.c.label ?? e.c.key)} (all rows)`, type: e.c.type });
  // Same-row fields first: inside a grid they are what a rule usually needs.
  return [...out.filter((r) => r.ref.startsWith("row.")), ...out.filter((r) => !r.ref.startsWith("row."))];
}

/** A key not used anywhere in the form: "textField", "textField1", … */
export function uniqueKey(form: FormSchema, base: string): string {
  const used = new Set(walk(form).map((e) => e.c.key));
  const clean = base.replace(/[^A-Za-z0-9_]/g, '') || 'field';
  if (!used.has(clean)) return clean;
  for (let i = 1; ; i++) if (!used.has(`${clean}${i}`)) return `${clean}${i}`;
}

/** A fresh component of a type, with Form.io-style defaults the builder fills in. */
export function newComponent(form: FormSchema, type: string, title: string): ComponentSchema {
  const camel = title.replace(/(?:^\w|[A-Z]|\b\w)/g, (w, i: number) => (i === 0 ? w.toLowerCase() : w.toUpperCase())).replace(/\s+/g, '');
  const key = uniqueKey(form, camel);
  const id = newId();
  const base: ComponentSchema = { id, type, key, label: title, input: true, tableView: true };
  switch (type) {
    case 'panel':
      return { id, type, key, title, input: false, components: [] };
    case 'fieldset':
      return { id, type, key, legend: title, input: false, components: [] };
    case 'well':
      return { id, type, key, input: false, components: [] };
    case 'columns':
      return { id, type, key, input: false, columns: [{ components: [], width: 6, size: 'md' }, { components: [], width: 6, size: 'md' }] } as ComponentSchema;
    case 'table':
      return { id, type, key, input: false, numRows: 2, numCols: 2, rows: [[{ components: [] }, { components: [] }], [{ components: [] }, { components: [] }]], bordered: true } as ComponentSchema;
    case 'tabs':
      return { id, type, key, input: false, components: [{ key: 'tab1', label: 'Tab 1', components: [] }, { key: 'tab2', label: 'Tab 2', components: [] }] as unknown as ComponentSchema[] };
    case 'htmlelement':
      return { id, type, key, input: false, tag: 'p', content: 'Text shown on the form.' };
    case 'content':
      return { id, type, key, input: false, html: '<p>Content</p>' };
    case 'container':
      return { ...base, components: [] };
    case 'datagrid':
    case 'editgrid':
    case 'formxDataSheet':
      return { ...base, tableView: false, components: [] };
    case 'select':
      return { ...base, dataSrc: 'values', data: { values: [{ label: 'Option A', value: 'a' }, { label: 'Option B', value: 'b' }] } };
    case 'radio':
    case 'selectboxes':
      return { ...base, values: [{ label: 'Option A', value: 'a' }, { label: 'Option B', value: 'b' }] };
    case 'number':
      return { ...base, delimiter: true };
    case 'button':
      return { id, type, key, label: title, input: true, action: 'submit', theme: 'primary' };
    // Code blocks start with working starter code (the component defaults have none: see forms-pages).
    case 'formxCode':
      return { id, type, key, label: title, input: false, html: '<div class="card">Hello {{ data.name }}</div>', css: '.card { padding: 16px; border-radius: 12px; background: #f4f6fb; }', js: '', reads: ['data.name'], writes: [], emits: [], sandbox: 'iframe', approval: { status: 'draft' } };
    case 'formxReact':
      return { id, type, key, label: title, input: false, source: 'export default function Block({ data }) {\n  return <div className="card">Hello {data.name}</div>;\n}\n', css: '.card { padding: 16px; border-radius: 12px; background: #f4f6fb; }', reads: ['data.name'], writes: [], emits: [], sandbox: 'iframe', approval: { status: 'draft' } };
    default:
      return base;
  }
}

/**
 * Sample answers saved on API request buttons (formx.request.sample, "Try it now" in the builder),
 * applied the way the button applies a real answer: under its "Put it in" key, or merged. The builder
 * canvas and preview use them so offers and tables show real content while a page is designed.
 */
export function sampleDataOf(entries: WalkEntry[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  type Req = { sample?: unknown; into?: string };
  const take = (r: Req | undefined) => {
    if (r?.sample === undefined) return;
    if (r.into) {
      // "page.x" goes to the screen state ($page.x), like at run time.
      const path = r.into === 'page' || r.into.startsWith('page.') ? `$${r.into}` : r.into;
      const [head, ...rest] = path.split('.');
      if (!rest.length) out[head!] = r.sample;
      else {
        let cur = (out[head!] ??= {}) as Record<string, unknown>;
        rest.slice(0, -1).forEach((k) => (cur = (cur[k] ??= {}) as Record<string, unknown>));
        cur[rest[rest.length - 1]!] = r.sample;
      }
    } else if (r.sample && typeof r.sample === 'object' && !Array.isArray(r.sample)) Object.assign(out, r.sample);
  };
  // Requests inside action steps (also in "when" branches).
  const steps = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const s of list as Array<{ type?: string; request?: Req; then?: unknown; else?: unknown }>) {
      if (s?.type === 'request') take(s.request);
      steps(s?.then);
      steps(s?.else);
    }
  };
  for (const e of entries) {
    const v = e.c.formx as { request?: Req; actions?: unknown; source?: { request?: Req; after?: unknown } } | undefined;
    if (e.c.type === 'button' && e.c.action === 'request') take(v?.request);
    if (e.c.type === 'button' && e.c.action === 'actions') steps(v?.actions);
    if (e.c.type === 'formxDataSource') {
      take(v?.source?.request);
      steps(v?.source?.after);
    }
  }
  return out;
}
