import { useState } from 'react';
import { Children, getPath, ScopeContext, useFormContext, type ComponentRenderProps } from '@formx/forms-react';
import { evaluateScoped, WHOLE_TEMPLATE, type ActionStep } from '@formx/forms-react/actions';
import { Icon, num, show, verdict, type Format } from '../shared.js';
import { cls, settingsOf, useBound, useBoundText, useRunSteps, useShowIf } from './common.js';

/**
 * Compare: items side by side (plans, products, vendors, candidates), one column each, one row
 * per thing compared. Rows are listed ({{ item.price }}), and / or taken from a list inside each
 * item (benefits, features). Rows can be grouped, the best value marked, and "Only differences"
 * hides rows where every item is the same.
 */
export interface CompareRow {
  group?: string;
  label?: string;
  value?: string;
  format?: Format;
  currency?: string;
  /** Marks the lowest or highest value. */
  best?: 'min' | 'max';
}

export interface CompareSettings {
  items?: unknown;
  key?: string;
  /** Only these keys (e.g. {{ page.compare }}); empty: every item. */
  only?: unknown;
  heading?: string;
  subheading?: string;
  rows?: CompareRow[];
  /** Rows from a list inside each item: { list: "benefits", label: "name", value: "value", group: "category" }. */
  fromList?: { list?: string; label?: string; value?: string; group?: string };
  differences?: boolean;
  /** A button per column: runs these steps with that item. */
  pick?: { label?: string; steps?: ActionStep[] };
}

interface Row {
  group: string;
  label: string;
  cells: unknown[];
  format?: Format | undefined;
  currency?: string | undefined;
  best?: 'min' | 'max' | undefined;
}

/** A column's button: its steps see that column's item (ScopeContext around it). */
function PickButton({ nodeId, schema, label, steps }: { nodeId: string; schema: unknown; label: string; steps: ActionStep[] }) {
  const [busy, setBusy] = useState(false);
  const run = useRunSteps(nodeId, schema);
  return (
    <button
      type="button"
      className="vf-btn btn btn-primary vp-cmp-pick"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void run(steps).finally(() => setBusy(false));
      }}
    >
      {label}
    </button>
  );
}

export function Compare({ node, state }: ComponentRenderProps) {
  const s = settingsOf<CompareSettings>(state.schema, 'compare');
  const { engine } = useFormContext();
  const raw = useBound(s.items, node.id);
  const only = useBound(s.only, node.id);
  const pickLabel = useBoundText(s.pick?.label ?? 'Choose', node.id);
  const visible = useShowIf(state.schema, node.id);
  const [diffOnly, setDiffOnly] = useState(false);
  if (!visible) return null;

  const all = Array.isArray(raw) ? raw : [];
  const keys = Array.isArray(only) ? only.map((x) => JSON.stringify(x)) : [];
  const items = keys.length && s.key ? all.filter((it) => keys.includes(JSON.stringify(getPath(it, s.key!)))) : all;
  if (!items.length) return <p className="vp-rep-empty">Pick items to compare.</p>;

  const evalFor = (tpl: string | undefined, item: unknown, index: number): unknown => {
    if (!tpl) return undefined;
    const whole = WHOLE_TEMPLATE.exec(tpl);
    try {
      return whole ? evaluateScoped(engine, whole[1]!.trim(), node.id, { item, index }) : tpl.includes('{{') ? engine.interpolate(tpl, node.id, { item, index }) : tpl;
    } catch {
      return undefined;
    }
  };

  const rows: Row[] = (s.rows ?? []).map((r) => ({ group: r.group ?? '', label: r.label ?? '', cells: items.map((it, i) => evalFor(r.value, it, i)), format: r.format, currency: r.currency, best: r.best }));
  const fl = s.fromList;
  if (fl?.list) {
    const seen = new Map<string, Row>();
    items.forEach((it, col) => {
      const list = getPath(it, fl.list!);
      if (!Array.isArray(list)) return;
      for (const entry of list) {
        const label = String(fl.label ? getPath(entry, fl.label) ?? '' : entry);
        const group = String(fl.group ? getPath(entry, fl.group) ?? '' : '');
        const id = `${group}\u0000${label}`;
        let row = seen.get(id);
        if (!row) {
          row = { group, label, cells: items.map(() => undefined) };
          seen.set(id, row);
          rows.push(row);
        }
        row.cells[col] = fl.value ? getPath(entry, fl.value) : true;
      }
    });
  }
  const same = (r: Row) => r.cells.every((c) => JSON.stringify(c ?? null) === JSON.stringify(r.cells[0] ?? null));
  const shownRows = diffOnly ? rows.filter((r) => !same(r)) : rows;
  const groups: Array<{ name: string; rows: Row[] }> = [];
  for (const r of shownRows) {
    const g = groups.find((x) => x.name === r.group) ?? groups[groups.push({ name: r.group, rows: [] }) - 1]!;
    g.rows.push(r);
  }
  const bestOf = (r: Row): number | null => {
    if (!r.best) return null;
    const ns = r.cells.map(num).filter(Number.isFinite);
    if (ns.length < 2) return null;
    return r.best === 'min' ? Math.min(...ns) : Math.max(...ns);
  };
  const differing = rows.filter((r) => !same(r)).length;

  return (
    <div className={cls('vp-cmp', state.schema.customClass as string)} data-path={node.pathStr} data-key={node.key}>
      <div className="vp-cmp-bar">
        {s.differences !== false && (
          <label className="vp-switch">
            <input type="checkbox" role="switch" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} />
            <span>Only differences</span>
          </label>
        )}
        <span className="vp-rep-count">
          {items.length} compared · {differing} {differing === 1 ? 'difference' : 'differences'}
        </span>
      </div>
      <div className="vp-cmp-scroll">
        <table className="vp-cmp-table" style={{ ['--cols' as string]: items.length }}>
          <thead>
            <tr>
              <th scope="col" className="vp-cmp-corner" />
              {items.map((it, i) => (
                <th key={i} scope="col">
                  <div className="vp-cmp-head">
                    <span className="vp-cmp-name">{String(evalFor(s.heading, it, i) ?? `Item ${i + 1}`)}</span>
                    {s.subheading && <span className="vp-cmp-sub">{String(evalFor(s.subheading, it, i) ?? '')}</span>}
                    {!!s.pick?.steps?.length && (
                      <ScopeContext.Provider value={{ item: it, index: i }}>
                        <PickButton nodeId={node.id} schema={state.schema} label={pickLabel} steps={s.pick.steps} />
                      </ScopeContext.Provider>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.name || '_'}>
              {g.name && (
                <tr className="vp-cmp-group">
                  <th scope="rowgroup" colSpan={items.length + 1}>
                    {g.name}
                  </th>
                </tr>
              )}
              {g.rows.map((r) => {
                const best = bestOf(r);
                const differs = !same(r);
                return (
                  <tr key={`${r.group}|${r.label}`} className={cls(differs && 'vp-cmp-differs')}>
                    <th scope="row">{r.label}</th>
                    {r.cells.map((c, i) => {
                      const text = show(c, { format: r.format, currency: r.currency });
                      const v = r.format ? 'other' : verdict(c);
                      const isBest = best !== null && num(c) === best;
                      return (
                        <td key={i} className={cls(`vp-cmp-${v}`, isBest && 'vp-cmp-best')}>
                          {v === 'yes' && <Icon name="check" />}
                          {v === 'no' && <Icon name="minus" />}
                          <span>{c === true ? 'Included' : c === undefined || c === null || c === '' || c === false ? 'Not included' : text}</span>
                          {isBest && <span className="vp-cmp-best-tag">Best</span>}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}

/** Selection bar: "2 selected · Compare · Clear", fixed at the bottom while something is selected. */
export interface SelectionBarSettings {
  path?: string;
  text?: string;
  /** Shown from this many selected (default 1). */
  min?: number;
}

export function SelectionBar({ node, state }: ComponentRenderProps) {
  const s = settingsOf<SelectionBarSettings>(state.schema, 'selection');
  const p = s.path?.trim() ?? '';
  const ref = p === 'page' || p.startsWith('page.') ? p : p ? `data.${p}` : '';
  const sel = useBound(ref ? `{{ ${ref} }}` : undefined, node.id);
  const count = Array.isArray(sel) ? sel.length : sel ? 1 : 0;
  const text = useBoundText(s.text ?? `{{ (${ref || '[]'} || []).length }} selected`, node.id);
  const run = useRunSteps(node.id, state.schema);
  const visible = useShowIf(state.schema, node.id);
  if (!visible || count < (s.min ?? 1)) return null;
  return (
    <div className={cls('vp-selbar', state.schema.customClass as string)} role="region" aria-label="Selection" data-path={node.pathStr} data-key={node.key}>
      <span className="vp-selbar-text">{text}</span>
      <div className="vp-selbar-actions">
        <Children nodes={node.children} parent={node} slot="components" />
        <button type="button" className="vf-btn btn btn-link vp-selbar-clear" onClick={() => void run([{ type: 'set', path: p, value: [] }])}>
          Clear
        </button>
      </div>
    </div>
  );
}
