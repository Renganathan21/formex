import type { CascadeConfig, CascadeParent, ComponentSchema } from '@formx/forms-core';
import type { FieldRef } from './tabs.js';

/** Field · parameter / property · optional · remove. */
const COLS = { gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr) 56px 28px' };

/**
 * "Depends on" for a select (formx.cascade): the fields whose values its options follow
 * (Country → State → City, each its own dropdown). Per parent: which field, the query parameter
 * an API receives, the option property a fixed list matches, and whether it may be empty.
 */
export function CascadeEditor({ c, set, fields }: { c: ComponentSchema; set: (patch: Partial<ComponentSchema>) => void; fields: FieldRef[] }) {
  const cfg = (c.formx?.cascade ?? { dependsOn: [] }) as CascadeConfig;
  const parents = cfg.dependsOn ?? [];
  const src = String(c.dataSrc ?? 'values');
  const save = (next: { [K in keyof CascadeConfig]?: CascadeConfig[K] | undefined }) => {
    const merged = { ...cfg, ...next } as CascadeConfig;
    const formx = { ...((c.formx as Record<string, unknown> | undefined) ?? {}) };
    if (merged.dependsOn.length) formx.cascade = Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== undefined && v !== ''));
    else delete formx.cascade;
    set({ formx: (Object.keys(formx).length ? formx : undefined) as never });
  };
  const setParent = (i: number, patch: { [K in keyof CascadeParent]?: CascadeParent[K] | undefined }) =>
    save({ dependsOn: parents.map((p, j) => (j === i ? (Object.fromEntries(Object.entries({ ...p, ...patch }).filter(([, v]) => v !== undefined && v !== '' && v !== false)) as unknown as CascadeParent) : p)) });
  // A field is stored without "data." (the same row comes first anyway).
  const refOf = (f: FieldRef) => f.ref.replace(/^data\./, '');
  const choices = fields.filter((f) => refOf(f) !== c.key);
  const isUrl = src === 'url';
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <p className="vb-hint">
        {isUrl
          ? 'Each field’s value is sent to the API as a query parameter (or put {{ cascade.<parameter> }} in the URL or body). The list is fetched again when it changes.'
          : src === 'custom'
            ? 'Custom options read the data themselves; here the select only waits for these fields and is cleared when they change.'
            : 'Only options whose property (default “parent”) equals the field’s value are listed; options without it are listed for every value.'}{' '}
        Until a required field has a value this select is disabled; when it changes, this value is cleared (and so on down the chain).
      </p>
      {parents.length > 0 && (
        <div className="vb-table-edit">
          <div className="vb-te-head" style={COLS}>
            <span>Field</span>
            <span>{isUrl ? 'Parameter' : 'Option property'}</span>
            <span>Optional</span>
            <span />
          </div>
          {parents.map((p, i) => (
            <div key={i} className="vb-te-row" style={COLS}>
              <select className="vb-input" aria-label={`Field ${i + 1}`} value={p.field} onChange={(e) => setParent(i, { field: e.target.value })}>
                {!choices.some((f) => refOf(f) === p.field) && <option value={p.field}>{p.field || 'Choose a field…'}</option>}
                {choices.map((f) => (
                  <option key={f.ref} value={refOf(f)}>
                    {f.label} ({refOf(f)})
                  </option>
                ))}
              </select>
              {isUrl ? (
                <input className="vb-input vb-mono" aria-label={`Parameter ${i + 1}`} value={p.param ?? ''} placeholder={p.field.split('.').pop() || 'param'} onChange={(e) => setParent(i, { param: e.target.value })} />
              ) : (
                <input className="vb-input vb-mono" aria-label={`Option property ${i + 1}`} value={p.match ?? ''} placeholder="parent" disabled={src === 'custom'} onChange={(e) => setParent(i, { match: e.target.value })} />
              )}
              <input type="checkbox" aria-label={`Optional ${i + 1}`} checked={!!p.optional} onChange={(e) => setParent(i, { optional: e.target.checked })} />
              <button type="button" className="vb-icon-btn" aria-label={`Remove ${p.field || 'field'}`} onClick={() => save({ dependsOn: parents.filter((_, j) => j !== i) })}>
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      <button type="button" className="vb-link" onClick={() => save({ dependsOn: [...parents, { field: choices[0] ? refOf(choices[0]) : '' }] })}>
        + Add a field this select depends on
      </button>
      {parents.length > 0 && (
        <div className="vb-grid2">
          <label className="vb-row">
            <span className="vb-row-label">Message while waiting</span>
            <input className="vb-input" value={cfg.waitText ?? ''} placeholder="Choose {{ parent }} first" onChange={(e) => save({ waitText: e.target.value || undefined })} />
          </label>
          <label className="vb-check">
            <input type="checkbox" checked={cfg.clear !== false} onChange={(e) => save({ clear: e.target.checked ? undefined : false })} />
            <span>Clear the value when a field above changes</span>
          </label>
        </div>
      )}
    </div>
  );
}
