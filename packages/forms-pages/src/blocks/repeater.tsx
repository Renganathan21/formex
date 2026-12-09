import { useState, type CSSProperties, useContext } from 'react';
import { BuilderContext, Children, getPath, ScopeContext, useFormContext, type ComponentRenderProps } from '@formx/forms-react';
import { evaluateScoped } from '@formx/forms-react/actions';
import { smooth } from '../shared.js';
import { cls, settingsOf, useBound, useBoundText, useShowIf } from './common.js';

/**
 * Repeater: shows the components inside it once per item of a list: offers, orders, documents,
 * people. Inside, templates read the item ({{ item.name }}, {{ index }}, {{ selected }}). Optional
 * search, sort and filter chips, selection (into screen state), loading placeholders, an empty
 * message and "Show more".
 */
export interface RepeaterSettings {
  items?: unknown;
  /** The item field that identifies it (for selection and smooth re-ordering). */
  key?: string;
  layout?: 'list' | 'grid' | 'carousel';
  /** Grid: each column at least this wide (px). */
  min?: number;
  gap?: string;
  /** Selected keys live here (a list), e.g. page.compare; `selected` is true for those items. */
  selection?: { path?: string };
  search?: { fields?: string[]; placeholder?: string };
  sorts?: Array<{ label?: string; by?: string; dir?: 'asc' | 'desc' }>;
  filters?: Array<{ label?: string; if?: string }>;
  pageSize?: number;
  loading?: unknown;
  skeletons?: number;
  empty?: string;
}

const compare = (a: unknown, b: unknown) => {
  const na = typeof a === 'number' ? a : Number(a);
  const nb = typeof b === 'number' ? b : Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb) && a !== '' && b !== '') return na - nb;
  return String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true, sensitivity: 'base' });
};

export function Repeater({ node, state }: ComponentRenderProps) {
  const s = settingsOf<RepeaterSettings>(state.schema, 'list');
  const { engine } = useFormContext();
  const builder = useContext(BuilderContext);
  const raw = useBound(s.items, node.id);
  const loading = !!useBound(s.loading, node.id);
  const selPath = s.selection?.path?.trim();
  const selectedRaw = useBound(selPath ? `{{ ${selPath === 'page' || selPath.startsWith('page.') ? selPath : `data.${selPath}`} }}` : undefined, node.id);
  const empty = useBoundText(s.empty ?? 'Nothing to show yet.', node.id);
  const visible = useShowIf(state.schema, node.id);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState(-1);
  const [active, setActive] = useState<number[]>([]);
  const [shown, setShown] = useState(s.pageSize ?? 0);
  if (!visible) return null;

  const all = Array.isArray(raw) ? raw : [];
  const keyOf = (item: unknown, i: number) => {
    const k = s.key ? getPath(item, s.key) : undefined;
    return k === undefined || k === null ? i : (k as string | number);
  };
  const selected = new Set((Array.isArray(selectedRaw) ? selectedRaw : selectedRaw === undefined || selectedRaw === null || selectedRaw === '' ? [] : [selectedRaw]).map((x) => JSON.stringify(x)));

  // Search, filter chips (all active ones must hold), then sort.
  let list = all.map((item, i) => ({ item, i }));
  const q = query.trim().toLowerCase();
  // Search fields: a list, or "name, insurer" from the builder.
  const rawFields = s.search?.fields as string[] | string | undefined;
  const fields = (Array.isArray(rawFields) ? rawFields : String(rawFields ?? '').split(',')).map((f) => f.trim()).filter(Boolean);
  if (q) list = list.filter(({ item }) => (fields.length ? fields.map((f) => getPath(item, f)) : [item]).some((v) => JSON.stringify(v ?? '').toLowerCase().includes(q)));
  for (const fi of active) {
    const cond = s.filters?.[fi]?.if;
    if (!cond) continue;
    const expr = cond.trim().replace(/^\{\{([\s\S]*)\}\}$/, '$1');
    list = list.filter(({ item, i }) => {
      try {
        return !!evaluateScoped(engine, expr, node.id, { item, index: i });
      } catch {
        return true;
      }
    });
  }
  const sortBy = sort >= 0 ? s.sorts?.[sort] : undefined;
  if (sortBy?.by) list = [...list].sort((a, b) => compare(getPath(a.item, sortBy.by!), getPath(b.item, sortBy.by!)) * (sortBy.dir === 'desc' ? -1 : 1));
  const total = list.length;
  const page = s.pageSize && shown > 0 ? list.slice(0, shown) : list;
  // The builder edits one item (the template); the first sample item fills it.
  const items = builder ? [all.length ? { item: all[0], i: 0 } : { item: {}, i: 0 }] : page;

  const layout = s.layout ?? 'list';
  const style = (layout === 'grid' ? { gridTemplateColumns: `repeat(auto-fill, minmax(min(${s.min ?? 260}px, 100%), 1fr))` } : layout === 'carousel' ? { gridAutoColumns: `minmax(${s.min ?? 260}px, 1fr)` } : {}) as CSSProperties;
  const tools = !builder && (s.search || s.sorts?.length || s.filters?.length);

  return (
    <div className={cls('vp-repeater', state.schema.customClass as string)} data-path={node.pathStr} data-key={node.key} aria-busy={loading || undefined}>
      {tools && (
        <div className="vp-rep-tools">
          {s.search && (
            <input className="vf-input vp-rep-search" type="search" value={query} placeholder={s.search.placeholder ?? 'Search'} aria-label={s.search.placeholder ?? 'Search'} onChange={(e) => setQuery(e.target.value)} />
          )}
          {!!s.filters?.length && (
            <div className="vp-rep-chips" role="group" aria-label="Filters">
              {s.filters.map((f, i) => {
                const on = active.includes(i);
                return (
                  <button key={i} type="button" className={cls('vp-chip', on && 'vp-chip-on')} aria-pressed={on} onClick={() => smooth(() => setActive(on ? active.filter((x) => x !== i) : [...active, i]))}>
                    {f.label}
                  </button>
                );
              })}
            </div>
          )}
          {!!s.sorts?.length && (
            <label className="vp-rep-sort">
              <span>Sort</span>
              <select className="vf-input" value={sort} onChange={(e) => smooth(() => setSort(Number(e.target.value)))}>
                <option value={-1}>Recommended</option>
                {s.sorts.map((o, i) => (
                  <option key={i} value={i}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!loading && (
            <span className="vp-rep-count" aria-live="polite">
              {total === all.length ? `${total} ${total === 1 ? 'result' : 'results'}` : `${total} of ${all.length}`}
            </span>
          )}
        </div>
      )}
      {loading && !builder ? (
        <div className={cls('vp-rep-items', `vp-rep-${layout}`, `vp-gap-${s.gap ?? 'md'}`)} style={style}>
          {Array.from({ length: s.skeletons ?? 3 }, (_, i) => (
            <div key={i} className="vp-skeleton" style={{ ['--i' as string]: i } as CSSProperties} aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="vp-rep-empty">{q || active.length ? 'No matches. Try other filters.' : empty}</p>
      ) : (
        <div className={cls('vp-rep-items', `vp-rep-${layout}`, `vp-gap-${s.gap ?? 'md'}`)} style={style} role="list">
          {items.map(({ item, i }, pos) => {
            const k = keyOf(item, i);
            const isSel = selected.has(JSON.stringify(k));
            return (
              <div key={String(k)} role="listitem" className={cls('vp-rep-item', isSel && 'vp-rep-item-selected')} style={{ ['--i' as string]: Math.min(pos, 12), viewTransitionName: builder ? undefined : `vp-${node.key}-${String(k).replace(/[^\w-]/g, '_')}` } as CSSProperties}>
                <ScopeContext.Provider value={{ item, index: i, selected: isSel, key: k }}>
                  <Children nodes={node.children} parent={node} slot="components" />
                </ScopeContext.Provider>
              </div>
            );
          })}
        </div>
      )}
      {!builder && s.pageSize && shown > 0 && total > shown && (
        <button type="button" className="vf-btn btn btn-secondary vp-rep-more" onClick={() => setShown(shown + (s.pageSize ?? 12))}>
          Show more ({total - shown})
        </button>
      )}
    </div>
  );
}
