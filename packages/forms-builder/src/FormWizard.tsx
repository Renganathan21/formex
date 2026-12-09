/**
 * The form wizard: builds a whole form in five steps, without dragging.
 *
 *   1 Fields   pick elements and how many, describe the form in words, or start from a template;
 *              edit names, types, options; "Suggest what is missing" fills in the rest
 *   2 Layout   one page, sections, tabs or wizard steps; each section's name and columns
 *   3 Place    which section each field goes in, its width (full, half, third) and its order
 *   4 Rules    required, "show only when", table totals
 *   5 Review   a live preview; create the form, or add it to the one being built
 *
 * Loaded on first use. The engine is assistant.ts (headless, tested).
 */
import { useMemo, useState } from 'react';
import type { FormSchema } from '@formx/forms-core';
import { Form, HoistedStyle, type ReactComponentRegistry } from '@formx/forms-react';
import { buildFromPlan, ELEMENTS, elementLabel, planFieldOf, planFieldsFromDescription, planFieldsFromForm, planFieldsOfType, planId, suggestFields, type FormPlan, type PlanField, type PlanSection } from './assistant.js';
import { BUILT_IN_TEMPLATES, type FormTemplate } from './templates.js';

const CSS = `
.vb-wiz { width: min(1120px, 100%); height: min(860px, 100%); grid-template-rows: auto auto minmax(0, 1fr) auto; }
.vb-wiz-steps { display: flex; gap: 4px; padding: 10px 18px; border-bottom: 1px solid var(--b-border); flex-wrap: wrap; }
.vb-wiz-step { font: inherit; font-size: 13px; border: 1px solid var(--b-border); background: var(--b-bg); color: var(--b-muted); border-radius: 999px; padding: 4px 12px; cursor: pointer; }
.vb-wiz-step[aria-current="step"] { background: var(--b-primary); border-color: var(--b-primary); color: #fff; }
.vb-wiz-body { padding: 14px 18px; overflow: auto; display: grid; gap: 14px; align-content: start; min-height: 0; }
.vb-wiz-cols { display: grid; grid-template-columns: minmax(0, 340px) minmax(0, 1fr); gap: 16px; align-items: start; }
.vb-wiz-box { border: 1px solid var(--b-border); border-radius: 10px; padding: 12px; display: grid; gap: 10px; background: #fff; align-content: start; min-width: 0; }
.vb-wiz-box h3 { margin: 0; font-size: 14px; }
.vb-wiz-tabs { display: flex; gap: 4px; }
.vb-wiz-elements { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 6px; }
.vb-wiz-el { display: flex; align-items: center; gap: 6px; border: 1px solid var(--b-border); border-radius: 8px; padding: 4px 6px 4px 10px; font-size: 13px; }
.vb-wiz-el span { flex: 1; min-width: 0; }
.vb-wiz-el input { width: 46px; }
.vb-wiz-list { display: grid; gap: 6px; }
.vb-wiz-row { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) auto auto; gap: 6px; align-items: center; border: 1px solid var(--b-border); border-radius: 8px; padding: 6px 8px; }
.vb-wiz-row.vb-wiz-place { grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, .8fr) auto; }
.vb-wiz-row.vb-wiz-rule { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) minmax(0, 1fr); }
.vb-wiz-extra { grid-column: 1 / -1; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.vb-wiz-extra .vb-input { flex: 1 1 200px; min-width: 0; }
.vb-wiz-layouts { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 8px; }
.vb-wiz-layout { font: inherit; text-align: left; border: 1px solid var(--b-border); border-radius: 10px; background: #fff; padding: 12px; cursor: pointer; display: grid; gap: 4px; color: var(--b-text); }
.vb-wiz-layout[aria-pressed="true"] { border-color: var(--b-primary); box-shadow: 0 0 0 1px var(--b-primary); }
.vb-wiz-preview { border: 1px solid var(--b-border); border-radius: 10px; padding: 14px; background: #fff; min-width: 0; }
.vb-wiz-foot { display: flex; gap: 8px; justify-content: space-between; align-items: center; padding: 12px 18px; border-top: 1px solid var(--b-border); flex-wrap: wrap; }
.vb-wiz-note { font-size: 12px; color: var(--b-muted); }
.vb-wiz .vb-inline { display: flex; gap: 4px; align-items: center; }
.vb-wiz .vb-sep { border: 0; border-top: 1px solid var(--b-border); margin: 4px 0; width: 100%; }
@media (max-width: 800px) { .vb-wiz-cols { grid-template-columns: 1fr; } .vb-wiz-row, .vb-wiz-row.vb-wiz-place, .vb-wiz-row.vb-wiz-rule { grid-template-columns: 1fr 1fr; } }
`;

const STEPS = ['Fields', 'Layout', 'Place', 'Rules', 'Review'] as const;
const LAYOUTS: Array<[FormPlan['layout'], string, string]> = [
  ['single', 'One page', 'All fields on one page, in columns if you like.'],
  ['sections', 'Sections', 'Panels with a title, one under the other.'],
  ['tabs', 'Tabs', 'One tab per section.'],
  ['wizard', 'Wizard steps', 'One page per section, with Next and Back.'],
];
const list = (s: string) => s.split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean);

export interface FormWizardProps {
  registry: ReactComponentRegistry;
  /** The team's templates (beside the built-in ones). */
  templates: FormTemplate[];
  /** The form being built: "Add to this form" appends to it; its fields can be the starting point. */
  current: FormSchema;
  onCreate: (form: FormSchema, how: 'replace' | 'append') => void;
  onClose: () => void;
}

export function FormWizard({ registry, templates, current, onCreate, onClose }: FormWizardProps) {
  const [step, setStep] = useState(0);
  const [source, setSource] = useState<'pick' | 'describe' | 'template'>('pick');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [description, setDescription] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [note, setNote] = useState('');
  const [plan, setPlan] = useState<FormPlan>({ layout: 'single', sections: [{ id: planId('s'), title: 'Details', columns: 2 }], fields: [] });
  const fields = plan.fields;
  const setFields = (f: PlanField[]) => setPlan((p) => ({ ...p, fields: f }));
  const patch = (id: string, change: Partial<PlanField>) => setFields(fields.map((f) => (f.id === id ? { ...f, ...change } : f)));
  const move = (id: string, by: -1 | 1) => {
    const i = fields.findIndex((f) => f.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= fields.length) return;
    const next = [...fields];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setFields(next);
  };
  const add = (more: PlanField[], how: string) => {
    const first = plan.sections[0]?.id;
    setFields([...fields, ...more.map((f) => ({ ...f, ...(f.section ? {} : first ? { section: first } : {}) }))]);
    setNote(more.length ? `${how}: ${more.length} field${more.length === 1 ? '' : 's'} added.` : `${how}: nothing to add.`);
  };
  const allTemplates = [...BUILT_IN_TEMPLATES.filter((t) => t.schema.components.length), ...templates];
  const built = useMemo(() => buildFromPlan(plan), [plan]);

  const suggest = () => {
    const s = suggestFields(built);
    const more: PlanField[] = [];
    let columns = 0;
    const next = fields.map((f) => ({ ...f }));
    for (const x of s) {
      if (x.id === 'submit') continue; // the layout adds it
      if (x.into) {
        // An Amount column: the plan's table calculates it already when it has Qty and Price.
        columns++;
        continue;
      }
      for (const c of x.add ?? []) {
        if (typeof c.calculateValue === 'string' && /reduce\(/.test(c.calculateValue)) {
          const grid = next.find((f) => f.type === 'datagrid' && c.calculateValue && String(c.calculateValue).includes(`data.${f.schema?.key ?? ''}`)) ?? next.find((f) => f.type === 'datagrid' && !f.total);
          if (grid) grid.total = true;
          continue;
        }
        more.push(planFieldOf(c));
      }
    }
    setPlan((p) => ({ ...p, fields: [...next, ...more.map((f) => ({ ...f, section: p.sections[0]?.id ?? '' }))] }));
    setNote(more.length || columns ? `Suggested: ${more.map((f) => f.label).join(', ') || 'table totals'}.` : 'Nothing obvious is missing.');
  };

  // ------------------------------------------------------------ steps
  const fieldsStep = (
    <div className="vb-wiz-cols">
      <div className="vb-wiz-box">
        <h3>Start from</h3>
        <div className="vb-wiz-tabs" role="tablist" aria-label="Start from">
          {(
            [
              ['pick', 'Pick elements'],
              ['describe', 'Describe it'],
              ['template', 'A template'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={source === k} className={`vb-nav-tab${source === k ? ' vb-nav-tab-on' : ''}`} onClick={() => setSource(k)}>
              {l}
            </button>
          ))}
        </div>
        {source === 'pick' && (
          <>
            <p className="vb-hint">How many of each do you want?</p>
            <div className="vb-wiz-elements">
              {ELEMENTS.map((e) => (
                <label key={e.type} className="vb-wiz-el">
                  <span>{e.label}</span>
                  <input className="vb-input vb-small" type="number" min={0} max={50} value={counts[e.type] ?? 0} onChange={(ev) => setCounts({ ...counts, [e.type]: Math.max(0, Math.min(50, Number(ev.target.value) || 0)) })} aria-label={`How many ${e.label}`} />
                </label>
              ))}
            </div>
            <button
              type="button"
              className="vb-btn vb-primary"
              disabled={!Object.values(counts).some((n) => n > 0)}
              onClick={() => {
                let all = [...fields];
                const more: PlanField[] = [];
                for (const e of ELEMENTS) {
                  const n = counts[e.type] ?? 0;
                  if (!n) continue;
                  const made = planFieldsOfType(e.type, n, all);
                  all = [...all, ...made];
                  more.push(...made);
                }
                add(more, 'Picked');
                setCounts({});
              }}
            >
              Add these fields
            </button>
          </>
        )}
        {source === 'describe' && (
          <>
            <p className="vb-hint">Write what the form needs, in your own words. Steps or sections on their own lines.</p>
            <textarea
              className="vb-input vb-code"
              rows={8}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              aria-label="Describe the form"
              placeholder={'Motor claim: policy number, claimant name, email, phone, accident date,\nstatus (open, approved, rejected),\nlist of repairs with item, qty and price,\nshow rejection reason when status is rejected,\nupload photos, all required'}
            />
            <button
              type="button"
              className="vb-btn vb-primary"
              disabled={!description.trim()}
              onClick={() => {
                const r = planFieldsFromDescription(description);
                add(r.fields, 'From your description');
                if (r.skipped.length) setNote(`Added ${r.fields.length} fields. Not understood: ${r.skipped.join('; ')}.`);
              }}
            >
              Read it
            </button>
          </>
        )}
        {source === 'template' && (
          <>
            <p className="vb-hint">Its fields come in; you choose the layout and add what else you need.</p>
            <select className="vb-input" value={templateId} onChange={(e) => setTemplateId(e.target.value)} aria-label="Template">
              <option value="">Choose a template…</option>
              {current.components.length > 0 && <option value="__current">The form being built</option>}
              {allTemplates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="vb-btn vb-primary"
              disabled={!templateId}
              onClick={() => {
                const t = templateId === '__current' ? current : allTemplates.find((x) => x.id === templateId)?.schema;
                if (!t) return;
                add(planFieldsFromForm(t), 'From the template');
                if (t.display === 'wizard' || t.components.some((c) => c.type === 'panel')) {
                  // Keep its sections: one per top-level panel.
                  const panels = t.components.filter((c) => c.type === 'panel');
                  if (panels.length > 1) setNote(`Its ${panels.length} sections can be set up under Layout.`);
                }
              }}
            >
              Use its fields
            </button>
          </>
        )}
        <hr className="vb-sep" />
        <button type="button" className="vb-btn" onClick={suggest} disabled={!fields.length}>
          Suggest what is missing
        </button>
        {note && (
          <p className="vb-wiz-note" role="status">
            {note}
          </p>
        )}
      </div>
      <div className="vb-wiz-box">
        <h3>
          Fields <span className="vb-muted">({fields.length})</span>
        </h3>
        {!fields.length && <p className="vb-muted">No fields yet. Pick elements, describe the form, or start from a template.</p>}
        <div className="vb-wiz-list">
          {fields.map((f, i) => (
            <div key={f.id} className="vb-wiz-row">
              <input className="vb-input" value={f.label} onChange={(e) => patch(f.id, { label: e.target.value })} aria-label={`Name of field ${i + 1}`} />
              <select className="vb-input" value={f.type} onChange={(e) => patch(f.id, { type: e.target.value })} aria-label={`Type of ${f.label}`}>
                {!ELEMENTS.some((e) => e.type === f.type) && <option value={f.type}>{f.type}</option>}
                {ELEMENTS.map((e) => (
                  <option key={e.type} value={e.type}>
                    {e.label}
                  </option>
                ))}
              </select>
              <span className="vb-inline">
                <button type="button" className="vb-icon-btn vb-small" aria-label={`Move ${f.label} up`} onClick={() => move(f.id, -1)} disabled={i === 0}>
                  ↑
                </button>
                <button type="button" className="vb-icon-btn vb-small" aria-label={`Move ${f.label} down`} onClick={() => move(f.id, 1)} disabled={i === fields.length - 1}>
                  ↓
                </button>
              </span>
              <button type="button" className="vb-icon-btn vb-small" aria-label={`Remove ${f.label}`} onClick={() => setFields(fields.filter((x) => x.id !== f.id))}>
                ×
              </button>
              {(f.type === 'select' || f.type === 'radio') && (
                <div className="vb-wiz-extra">
                  <span className="vb-muted">Options</span>
                  <input className="vb-input" defaultValue={(f.options ?? []).join(', ')} onBlur={(e) => patch(f.id, { options: list(e.target.value) })} aria-label={`Options of ${f.label}`} placeholder="Open, In progress, Closed" />
                </div>
              )}
              {f.type === 'datagrid' && (
                <div className="vb-wiz-extra">
                  <span className="vb-muted">Columns</span>
                  <input
                    className="vb-input"
                    defaultValue={(f.columns ?? []).map((c) => c.label).join(', ')}
                    onBlur={(e) => {
                      const names = list(e.target.value);
                      const old = f.columns ?? [];
                      patch(f.id, { columns: names.map((n) => old.find((c) => c.label === n) ?? planFieldsFromDescription(n).fields[0] ?? { id: planId(), label: n, type: 'textfield' }).map((c, k) => ({ ...c, label: names[k]! })) });
                    }}
                    aria-label={`Columns of ${f.label}`}
                    placeholder="Item, Qty, Price"
                  />
                  <span className="vb-muted">Qty and Price get an Amount column</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const layoutStep = (
    <div className="vb-wiz-box">
      <h3>How is the form laid out?</h3>
      <div className="vb-wiz-layouts">
        {LAYOUTS.map(([k, l, d]) => (
          <button key={k} type="button" className="vb-wiz-layout" aria-pressed={plan.layout === k} onClick={() => setPlan((p) => ({ ...p, layout: k }))}>
            <b>{l}</b>
            <span className="vb-muted">{d}</span>
          </button>
        ))}
      </div>
      <h3>{plan.layout === 'single' ? 'Columns' : plan.layout === 'wizard' ? 'Steps' : plan.layout === 'tabs' ? 'Tabs' : 'Sections'}</h3>
      <div className="vb-wiz-list">
        {(plan.layout === 'single' ? plan.sections.slice(0, 1) : plan.sections).map((s, i) => (
          <div key={s.id} className="vb-wiz-row">
            {plan.layout === 'single' ? (
              <span className="vb-muted">The whole page</span>
            ) : (
              <input className="vb-input" value={s.title} onChange={(e) => setPlan((p) => ({ ...p, sections: p.sections.map((x) => (x.id === s.id ? { ...x, title: e.target.value } : x)) }))} aria-label={`Name of section ${i + 1}`} />
            )}
            <select className="vb-input" value={s.columns} onChange={(e) => setPlan((p) => ({ ...p, sections: p.sections.map((x) => (x.id === s.id ? { ...x, columns: Number(e.target.value) as PlanSection['columns'] } : x)) }))} aria-label={`Columns in ${s.title || 'the page'}`}>
              <option value={1}>1 column</option>
              <option value={2}>2 columns</option>
              <option value={3}>3 columns</option>
            </select>
            <span />
            {plan.layout !== 'single' && plan.sections.length > 1 ? (
              <button type="button" className="vb-icon-btn vb-small" aria-label={`Remove ${s.title}`} onClick={() => setPlan((p) => ({ ...p, sections: p.sections.filter((x) => x.id !== s.id), fields: p.fields.map((f) => (f.section === s.id ? { ...f, section: p.sections[0]!.id } : f)) }))}>
                ×
              </button>
            ) : (
              <span />
            )}
          </div>
        ))}
      </div>
      {plan.layout !== 'single' && (
        <button type="button" className="vb-btn" onClick={() => setPlan((p) => ({ ...p, sections: [...p.sections, { id: planId('s'), title: `${p.layout === 'wizard' ? 'Step' : 'Section'} ${p.sections.length + 1}`, columns: 1 }] }))}>
          Add {plan.layout === 'wizard' ? 'a step' : plan.layout === 'tabs' ? 'a tab' : 'a section'}
        </button>
      )}
    </div>
  );

  const placeStep = (
    <div className="vb-wiz-box">
      <h3>Where does each field go?</h3>
      <p className="vb-hint">Width: "Auto" follows the section's columns; tables, long text and uploads take the whole width.</p>
      <div className="vb-wiz-list">
        {fields.map((f, i) => (
          <div key={f.id} className="vb-wiz-row vb-wiz-place">
            <span>
              <b>{f.label}</b> <span className="vb-muted">{elementLabel(f.type)}</span>
            </span>
            {plan.layout === 'single' ? (
              <span className="vb-muted">The page</span>
            ) : (
              <select className="vb-input" value={plan.sections.some((s) => s.id === f.section) ? f.section : plan.sections[0]?.id} onChange={(e) => patch(f.id, { section: e.target.value })} aria-label={`Section of ${f.label}`}>
                {plan.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            )}
            <select className="vb-input" value={f.width ?? ''} onChange={(e) => {
                const { width: _w, ...rest } = f;
                setFields(fields.map((x) => (x.id === f.id ? (e.target.value ? { ...rest, width: e.target.value as NonNullable<PlanField['width']> } : rest) : x)));
              }} aria-label={`Width of ${f.label}`}>
              <option value="">Auto</option>
              <option value="full">Full row</option>
              <option value="half">Half</option>
              <option value="third">Third</option>
            </select>
            <span className="vb-inline">
              <button type="button" className="vb-icon-btn vb-small" aria-label={`Move ${f.label} up`} onClick={() => move(f.id, -1)} disabled={i === 0}>
                ↑
              </button>
              <button type="button" className="vb-icon-btn vb-small" aria-label={`Move ${f.label} down`} onClick={() => move(f.id, 1)} disabled={i === fields.length - 1}>
                ↓
              </button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );

  const rulesStep = (
    <div className="vb-wiz-box">
      <h3>Rules</h3>
      <p className="vb-hint">Required fields, fields shown only for some answers, and totals under tables. Calculations and more rules can be added later in each field's settings.</p>
      <div className="vb-wiz-list">
        {fields.map((f) => {
          const dep = fields.find((x) => x.id === f.showWhen?.field);
          return (
            <div key={f.id} className="vb-wiz-row vb-wiz-rule">
              <span>
                <b>{f.label}</b>
              </span>
              <label className="vb-check">
                <input type="checkbox" checked={!!f.required} onChange={(e) => patch(f.id, { required: e.target.checked })} /> Required
              </label>
              <select
                className="vb-input"
                value={f.showWhen?.field ?? ''}
                onChange={(e) => {
                  const target = fields.find((x) => x.id === e.target.value);
                  const { showWhen: _old, ...rest } = f;
                  setFields(fields.map((x) => (x.id === f.id ? (e.target.value ? { ...rest, showWhen: { field: e.target.value, value: target?.options?.[0] ?? (target?.type === 'checkbox' ? 'true' : '') } } : rest) : x)));
                }}
                aria-label={`Show ${f.label} only when`}
              >
                <option value="">Always shown</option>
                {fields
                  .filter((x) => x.id !== f.id && x.type !== 'datagrid' && x.type !== 'file' && x.type !== 'signature')
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      Only when {x.label} is…
                    </option>
                  ))}
              </select>
              {dep ? (
                dep.options?.length ? (
                  <select className="vb-input" value={f.showWhen!.value} onChange={(e) => patch(f.id, { showWhen: { field: dep.id, value: e.target.value } })} aria-label={`${dep.label} value that shows ${f.label}`}>
                    {dep.options.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : dep.type === 'checkbox' ? (
                  <select className="vb-input" value={f.showWhen!.value} onChange={(e) => patch(f.id, { showWhen: { field: dep.id, value: e.target.value } })} aria-label={`${dep.label} value that shows ${f.label}`}>
                    <option value="true">ticked</option>
                    <option value="false">not ticked</option>
                  </select>
                ) : (
                  <input className="vb-input" value={f.showWhen!.value} onChange={(e) => patch(f.id, { showWhen: { field: dep.id, value: e.target.value } })} aria-label={`${dep.label} value that shows ${f.label}`} />
                )
              ) : f.type === 'datagrid' ? (
                <label className="vb-check">
                  <input type="checkbox" checked={!!f.total} onChange={(e) => patch(f.id, { total: e.target.checked })} /> Total under it
                </label>
              ) : (
                <span />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  const reviewStep = (
    <div className="vb-wiz-cols">
      <div className="vb-wiz-box">
        <h3>Ready</h3>
        <p className="vb-muted">
          {fields.length} fields · {LAYOUTS.find((l) => l[0] === plan.layout)?.[1]}
          {plan.layout !== 'single' ? ` · ${plan.sections.length} ${plan.layout === 'wizard' ? 'steps' : plan.layout === 'tabs' ? 'tabs' : 'sections'}` : ''}
        </p>
        <button type="button" className="vb-btn vb-primary" disabled={!fields.length} onClick={() => onCreate(built, 'replace')}>
          Create the form
        </button>
        {current.components.length > 0 && (
          <button type="button" className="vb-btn" disabled={!fields.length} onClick={() => onCreate(built, 'append')}>
            Add to the form being built
          </button>
        )}
        <p className="vb-hint">Everything stays editable in the builder, and one Undo brings the previous form back.</p>
      </div>
      <div className="vb-wiz-preview" aria-label="Preview of the new form">
        {fields.length ? <Form schema={built} registry={registry} /> : <p className="vb-muted">Add fields first.</p>}
      </div>
    </div>
  );

  const bodies = [fieldsStep, layoutStep, placeStep, rulesStep, reviewStep];
  return (
    <div className="vb-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <HoistedStyle id="formx-builder-wizard" css={CSS} />
      <div className="vb-modal vb-wiz" role="dialog" aria-modal="true" aria-label="Form wizard" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header className="vb-ed-head">
          <div className="vb-ed-title">Form wizard</div>
          <button type="button" className="vb-btn" onClick={onClose}>
            Close
          </button>
        </header>
        <nav className="vb-wiz-steps" aria-label="Steps">
          {STEPS.map((s, i) => (
            <button key={s} type="button" className="vb-wiz-step" aria-current={step === i ? 'step' : undefined} onClick={() => setStep(i)} disabled={i > 0 && !fields.length}>
              {i + 1}. {s}
            </button>
          ))}
        </nav>
        <div className="vb-wiz-body">{bodies[step]}</div>
        <footer className="vb-wiz-foot">
          <button type="button" className="vb-btn" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
            Back
          </button>
          <span className="vb-muted">
            Step {step + 1} of {STEPS.length}
          </span>
          {step < STEPS.length - 1 ? (
            <button type="button" className="vb-btn vb-primary" onClick={() => setStep((s) => s + 1)} disabled={!fields.length}>
              Next
            </button>
          ) : (
            <span />
          )}
        </footer>
      </div>
    </div>
  );
}
