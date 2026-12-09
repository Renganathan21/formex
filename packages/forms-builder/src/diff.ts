/**
 * What changed between two versions of a form (spec section 10, builder addition 4: "show a
 * JSON diff before save"), per component: added, removed, moved, and each setting that changed
 * with its old and new value. Components are matched by builder id, so a renamed key shows as a
 * changed setting, not as a removal and an addition.
 */
import type { ComponentSchema, FormSchema } from '@formx/forms-core';
import { walk, type WalkEntry } from './model.js';

export interface SettingChange {
  /** Setting path inside the component ("label", "validate.required"). */
  path: string;
  before: unknown;
  after: unknown;
}

export type FormChange =
  | { kind: 'added'; id: string; label: string; type: string; where: string }
  | { kind: 'removed'; id: string; label: string; type: string; where: string }
  | { kind: 'moved'; id: string; label: string; type: string; from: string; to: string }
  | { kind: 'changed'; id: string; label: string; type: string; settings: SettingChange[] }
  | { kind: 'form'; settings: SettingChange[] };

/** Child lists: compared as components, not as settings. */
const CHILD_KEYS = new Set(['components', 'columns', 'rows']);

const labelOf = (c: ComponentSchema) => String(c.label ?? c.title ?? c.legend ?? c.key ?? c.type);

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => same(x, (b as unknown[])[i]));
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Leaf-level differences of two settings objects; arrays are compared as one value. */
export function settingChanges(before: Record<string, unknown>, after: Record<string, unknown>, skip: ReadonlySet<string> = new Set(), prefix = ''): SettingChange[] {
  const out: SettingChange[] = [];
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  for (const k of keys) {
    if (!prefix && skip.has(k)) continue;
    const a = before[k];
    const b = after[k];
    if (same(a, b)) continue;
    const path = prefix ? `${prefix}.${k}` : k;
    if (isObj(a) && isObj(b)) out.push(...settingChanges(a, b, skip, path));
    else out.push({ path, before: a, after: b });
  }
  return out;
}

/** "Panel "Details" › Column 2", or "top level". */
function placeOf(e: WalkEntry, byIndex: Map<string, WalkEntry>): string {
  const names: string[] = [];
  let parent = e.at.parent;
  while (parent.length) {
    const key = JSON.stringify(parent.slice(0, -1).concat({ ...parent[parent.length - 1]!, slot: '' }));
    const holder = byIndex.get(key);
    const step = parent[parent.length - 1]!;
    const slot = step.slot.startsWith('columns.') ? ` › column ${Number(step.slot.split('.')[1]) + 1}` : step.slot.startsWith('tabs.') ? ` › tab ${Number(step.slot.split('.')[1]) + 1}` : '';
    names.unshift(`${holder ? `"${labelOf(holder.c)}"` : '?'}${slot}`);
    parent = parent.slice(0, -1);
  }
  return names.length ? names.join(' › ') : 'top level';
}

export function diffForms(before: FormSchema, after: FormSchema): FormChange[] {
  const index = (form: FormSchema) => {
    const list = walk(form).filter((e) => e.c && typeof e.c === 'object' && 'type' in e.c);
    const byId = new Map<string, WalkEntry>();
    // Position key of a component: its parent steps with the slot cleared, to find the holder.
    const byPos = new Map<string, WalkEntry>();
    for (const e of list) {
      byId.set(String(e.c.id ?? `${e.c.type}:${e.c.key}`), e);
      byPos.set(JSON.stringify([...e.at.parent, { index: e.at.index, slot: '' }]), e);
    }
    return { list, byId, byPos };
  };
  const a = index(before);
  const b = index(after);
  const out: FormChange[] = [];

  const formSettings = settingChanges(before as Record<string, unknown>, after as Record<string, unknown>, new Set(['components']));
  if (formSettings.length) out.push({ kind: 'form', settings: formSettings });

  const parentId = (e: WalkEntry, idx: typeof a) => {
    if (!e.at.parent.length) return '';
    const holder = idx.byPos.get(JSON.stringify([...e.at.parent.slice(0, -1), { index: e.at.parent[e.at.parent.length - 1]!.index, slot: '' }]));
    return `${holder ? String(holder.c.id) : '?'}/${e.at.parent[e.at.parent.length - 1]!.slot}`;
  };
  // Order of the components that stay, per parent, to tell a real move from a shift.
  const keptOrder = (idx: typeof a, other: typeof a) => {
    const m = new Map<string, string[]>();
    for (const e of idx.list) {
      const id = String(e.c.id ?? `${e.c.type}:${e.c.key}`);
      if (!other.byId.has(id)) continue;
      const p = parentId(e, idx);
      m.set(p, [...(m.get(p) ?? []), id]);
    }
    return m;
  };
  const orderA = keptOrder(a, b);
  const orderB = keptOrder(b, a);

  for (const [id, eb] of b.byId) {
    const ea = a.byId.get(id);
    const meta = { id, label: labelOf(eb.c), type: eb.c.type };
    if (!ea) {
      out.push({ kind: 'added', ...meta, where: placeOf(eb, b.byPos) });
      continue;
    }
    const pa = parentId(ea, a);
    const pb = parentId(eb, b);
    const moved = pa !== pb || (orderA.get(pa) ?? []).indexOf(id) !== (orderB.get(pb) ?? []).indexOf(id);
    if (moved) out.push({ kind: 'moved', ...meta, from: placeOf(ea, a.byPos), to: placeOf(eb, b.byPos) });
    const settings = settingChanges(ea.c as Record<string, unknown>, eb.c as Record<string, unknown>, CHILD_KEYS);
    // Column widths, tab labels and table cells live beside the child lists: compare those too.
    for (const k of CHILD_KEYS) {
      const strip = (v: unknown) => (Array.isArray(v) ? v.map((x) => (Array.isArray(x) ? x.map((y) => (isObj(y) && !('type' in y) ? { ...y, components: undefined } : null)) : isObj(x) && !('type' in x) ? { ...x, components: undefined } : null)) : v);
      const sa = strip((ea.c as Record<string, unknown>)[k]);
      const sb = strip((eb.c as Record<string, unknown>)[k]);
      if (Array.isArray(sa) && Array.isArray(sb) && !same(sa, sb) && (sa.some(Boolean) || sb.some(Boolean))) settings.push({ path: k, before: sa, after: sb });
    }
    if (settings.length) out.push({ kind: 'changed', ...meta, settings });
  }
  for (const [id, ea] of a.byId) if (!b.byId.has(id)) out.push({ kind: 'removed', id, label: labelOf(ea.c), type: ea.c.type, where: placeOf(ea, a.byPos) });
  return out;
}

/** A one-line, readable value for a diff row. */
export function showValue(v: unknown): string {
  if (v === undefined) return '(not set)';
  const s = typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v);
  return s.length > 120 ? `${s.slice(0, 117)}…` : s;
}
