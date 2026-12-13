/**
 * The template gallery and the outline panel (the user's plan, phase 5: builder experience).
 * Loaded on first use.
 *
 * Gallery: built-in templates (forms and pages made from blocks) and the team's own, saved from
 * the builder; using one replaces the form (Undo brings the old one back).
 * Outline: every component as a tree, with what it does (calculated, conditional, hidden, rules);
 * click selects it on the canvas, Enter or double-click opens its settings.
 */
import { useMemo, useState, type KeyboardEvent } from 'react';
import { HoistedStyle } from '@formx/forms-react';
import type { ComponentSchema } from '@formx/forms-core';
import { BUILT_IN_TEMPLATES, summarize, type FormTemplate } from './templates.js';
import type { WalkEntry } from './model.js';
import type { FormSchema } from '@formx/forms-core';
import { pageStatesOf, pageValue, withPageValue } from './page-states.js';

const CSS = `
.vb-gallery { width: min(980px, 100%); height: auto; max-height: min(860px, 100%); }
.vb-gallery-body { padding: 14px 18px; display: grid; gap: 12px; overflow: auto; max-height: 70vh; align-content: start; }
.vb-gallery-filters { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.vb-gallery-filters .vb-input { flex: 1 1 200px; min-width: 0; }
.vb-gallery-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
.vb-tpl { display: grid; gap: 6px; align-content: start; text-align: left; font: inherit; color: var(--b-text); background: #fff; border: 1px solid var(--b-border); border-radius: 10px; padding: 14px; cursor: pointer; min-height: 120px; position: relative; }
.vb-tpl:hover, .vb-tpl:focus-visible { border-color: var(--b-primary); box-shadow: 0 0 0 1px var(--b-primary); outline: none; }
.vb-tpl b { font-size: 14px; }
.vb-tpl-cat { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: var(--b-muted); }
.vb-tpl-del { position: absolute; top: 8px; right: 8px; }
.vb-chip-btn { font: inherit; font-size: 12px; border: 1px solid var(--b-border); background: #fff; border-radius: 999px; padding: 3px 10px; cursor: pointer; color: var(--b-text); }
.vb-chip-btn[aria-pressed="true"] { background: var(--b-primary-soft); border-color: var(--b-primary); color: var(--b-primary); }
.vb-outline { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; align-content: start; min-width: 0; }
.vb-outline-list li > div { min-width: 0; }
.vb-outline-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; min-width: 0; }
.vb-outline-item { flex: 1 1 auto; display: flex; align-items: center; gap: 6px; width: 100%; font: inherit; font-size: 13px; text-align: left; border: 0; background: transparent; color: var(--b-text); border-radius: 6px; padding: 4px 6px; cursor: pointer; min-width: 0; }
.vb-outline-item:hover { background: var(--b-bg); }
.vb-outline-item[aria-current="true"] { background: var(--b-primary-soft); color: var(--b-primary); }
.vb-outline-item .vb-ol-label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vb-outline-item .vb-ol-key { color: var(--b-muted); font-size: 11px; flex: 0 1 auto; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vb-ol-flag { flex: none; font-size: 11px; border-radius: 4px; padding: 0 4px; }
.vb-ol-calc { color: var(--b-calc); }
.vb-ol-cond { color: var(--b-cond); }
.vb-ol-logic { color: var(--b-logic); }
.vb-ol-hidden { color: var(--b-muted); }
`;
const Style = () => <HoistedStyle id="formx-builder-nav" css={CSS} />;

// ------------------------------------------------------------------ Template gallery

export interface GalleryProps {
  /** The app's or team's templates (FormBuilder templates). */
  team: FormTemplate[];
  /** Team templates can be deleted from the gallery when this is given. */
  onDeleteTeam?: ((id: string) => void) | undefined;
  /** Show the built-in templates. Default true. */
  builtIns?: boolean;
  onUse: (t: FormTemplate) => void;
  onClose: () => void;
  /** Saves the form being built as a team template (absent: saving is not offered). */
  onSaveCurrent?: ((title: string, description: string) => void) | undefined;
  /** Whether the form being built has anything to save. */
  canSaveCurrent?: boolean;
  /** Opens the form wizard instead (absent: not offered). */
  onWizard?: (() => void) | undefined;
}

export function TemplateGallery({ team, onDeleteTeam, builtIns = true, onUse, onClose, onSaveCurrent, canSaveCurrent, onWizard }: GalleryProps) {
  const [search, setSearch] = useState('');
  const [saveTitle, setSaveTitle] = useState('');
  const [saveDesc, setSaveDesc] = useState('');
  const [cat, setCat] = useState<string>('All');
  const all = useMemo(() => [...(builtIns ? BUILT_IN_TEMPLATES : []), ...team.map((t) => ({ ...t, category: t.category ?? 'Team' }))], [builtIns, team]);
  const cats = ['All', ...new Set(all.map((t) => t.category ?? 'Forms'))];
  const q = search.trim().toLowerCase();
  const shown = all.filter((t) => (cat === 'All' || (t.category ?? 'Forms') === cat) && (!q || `${t.title} ${t.description ?? ''}`.toLowerCase().includes(q)));
  const teamIds = new Set(team.map((t) => t.id));
  return (
    <div className="vb-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <Style />
      <div className="vb-modal vb-gallery" role="dialog" aria-modal="true" aria-label="Start from a template" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header className="vb-ed-head">
          <div className="vb-ed-title">Start from a template</div>
          {onWizard && (
            <button type="button" className="vb-btn vb-primary" onClick={onWizard}>
              Build it with the form wizard
            </button>
          )}
          <button type="button" className="vb-btn" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="vb-gallery-body">
          <div className="vb-gallery-filters">
            <input className="vb-input" type="search" autoFocus placeholder="Search templates" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search templates" />
            {cats.map((c) => (
              <button key={c} type="button" className="vb-chip-btn" aria-pressed={cat === c} onClick={() => setCat(c)}>
                {c}
              </button>
            ))}
          </div>
          {onSaveCurrent && canSaveCurrent && (
            <form
              className="vb-gallery-filters"
              onSubmit={(e) => {
                e.preventDefault();
                if (!saveTitle.trim()) return;
                onSaveCurrent(saveTitle.trim(), saveDesc.trim());
                setSaveTitle('');
                setSaveDesc('');
              }}
            >
              <input className="vb-input" value={saveTitle} onChange={(e) => setSaveTitle(e.target.value)} placeholder="Name, e.g. Workshop booking" aria-label="Template name" />
              <input className="vb-input" value={saveDesc} onChange={(e) => setSaveDesc(e.target.value)} placeholder="What it is for (optional)" aria-label="Template description" />
              <button type="submit" className="vb-btn" disabled={!saveTitle.trim()}>
                Save this form as a template
              </button>
            </form>
          )}
          {!shown.length && <p className="vb-muted">No template matches.</p>}
          <div className="vb-gallery-grid">
            {shown.map((t) => (
              <div key={t.id} style={{ position: 'relative' }}>
                <button type="button" className="vb-tpl" style={{ width: '100%' }} onClick={() => onUse(t)} aria-label={`Use the template ${t.title}`}>
                  <span className="vb-tpl-cat">{t.category ?? 'Forms'}</span>
                  <b>{t.title}</b>
                  {t.description && <span className="vb-muted">{t.description}</span>}
                  <span className="vb-muted">{summarize(t.schema)}</span>
                </button>
                {onDeleteTeam && teamIds.has(t.id) && (
                  <button type="button" className="vb-btn vb-small vb-tpl-del" onClick={() => onDeleteTeam(t.id)} aria-label={`Delete the template ${t.title}`}>
                    Delete
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Outline

export interface OutlineProps {
  entries: WalkEntry[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onEdit: (id: string) => void;
  labelOfType: (type: string) => string;
}

const nameOf = (c: ComponentSchema) => String(c.label || c.title || c.legend || c.key || c.type);

export function Outline({ entries, selectedId, onSelect, onEdit, labelOfType }: OutlineProps) {
  const [search, setSearch] = useState('');
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const q = search.trim().toLowerCase();
  const items = entries.filter((e) => e.c && typeof e.c === 'object' && 'type' in e.c && e.c.id);
  // Depth = how many components hold it; a collapsed one hides everything inside it.
  const idAtPos = new Map(items.map((e) => [JSON.stringify([...e.at.parent.map((s) => s.index), e.at.index]), String(e.c.id)]));
  const ancestors = (e: WalkEntry) => e.at.parent.map((_, i) => idAtPos.get(JSON.stringify(e.at.parent.slice(0, i + 1).map((s) => s.index)))).filter((x): x is string => !!x);
  const hasChildren = new Set(items.flatMap((e) => ancestors(e)));
  const rows = items.filter((e) => {
    if (q) return `${nameOf(e.c)} ${e.c.key ?? ''} ${e.c.type}`.toLowerCase().includes(q);
    return !ancestors(e).some((a) => closed.has(a));
  });
  const key = (e: KeyboardEvent, id: string) => {
    if (e.key === 'Enter') onEdit(id);
  };
  return (
    <section className="vb-outline" aria-label="Outline">
      <Style />
      <input className="vb-input" type="search" placeholder="Find a component" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Find a component" />
      {!rows.length && <p className="vb-muted">{items.length ? 'Nothing matches.' : 'The form is empty.'}</p>}
      <ul className="vb-outline-list">
        {rows.map((e) => {
          const id = String(e.c.id);
          const depth = q ? 0 : ancestors(e).length;
          const c = e.c;
          const calc = !!(c.calculateValue || c.formx?.calculateValue);
          const cond = !!(c.customConditional || c.conditional?.json || c.conditional?.when || (c.conditional as { conditions?: unknown[] } | undefined)?.conditions?.length);
          const logic = Array.isArray(c.logic) && c.logic.length > 0;
          const open = !closed.has(id);
          return (
            <li key={id} style={{ paddingLeft: depth * 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                {hasChildren.has(id) && !q ? (
                  <button
                    type="button"
                    className="vb-icon-btn vb-small"
                    aria-label={`${open ? 'Collapse' : 'Expand'} ${nameOf(c)}`}
                    aria-expanded={open}
                    onClick={() => setClosed((s) => {
                      const n = new Set(s);
                      if (n.has(id)) n.delete(id);
                      else n.add(id);
                      return n;
                    })}
                  >
                    {open ? '▾' : '▸'}
                  </button>
                ) : (
                  <span style={{ width: 22, flex: 'none' }} aria-hidden="true" />
                )}
                <button
                  type="button"
                  className="vb-outline-item"
                  aria-current={selectedId === id}
                  onClick={() => onSelect(id)}
                  onDoubleClick={() => onEdit(id)}
                  onKeyDown={(ev) => key(ev, id)}
                  title={`${labelOfType(c.type)} · ${e.tplPath || c.key || ''} — Enter opens its settings`}
                >
                  <span className="vb-ol-label">{nameOf(c)}</span>
                  {calc && <span className="vb-ol-flag vb-ol-calc" title="Calculated">ƒx</span>}
                  {cond && <span className="vb-ol-flag vb-ol-cond" title="Shown on a condition">👁</span>}
                  {logic && <span className="vb-ol-flag vb-ol-logic" title="Has logic rules">⚡</span>}
                  {c.hidden && <span className="vb-ol-flag vb-ol-hidden" title="Hidden">hidden</span>}
                  <span className="vb-ol-key">{labelOfType(c.type)}</span>
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ Preview: screen states

/** One menu per screen state the form uses (page.state…): the preview jumps to each value. */
export function PreviewStates({ form, data, onData }: { form: FormSchema; data: Record<string, unknown>; onData: (update: (d: Record<string, unknown>) => Record<string, unknown>) => void }) {
  const states = useMemo(() => pageStatesOf(form), [form]);
  return (
    <>
      {states.slice(0, 3).map((ps) => (
        <select
          key={ps.path}
          className="vb-input vb-small"
          value={pageValue(data, ps.path)}
          onChange={(e) => {
            const v = e.target.value;
            onData((d) => withPageValue(d, ps.path, v));
          }}
          aria-label={`Preview ${ps.path}`}
          title={`Jump to a screen state: ${ps.path}`}
        >
          <option value="">{ps.path}: as it runs</option>
          {[...new Set([...ps.values, pageValue(data, ps.path)].filter(Boolean))].map((v) => (
            <option key={v} value={v}>
              {ps.path} = {v}
            </option>
          ))}
        </select>
      ))}
    </>
  );
}
