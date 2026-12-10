import type { ReactNode } from 'react';
import { type FilterOp, type QueryField } from '@formx/forms-core';
import { OPERATORS } from '@formx/forms-core/grid';
import type { PickFilter, PickListConfig, SelectFilter, SelectFilterConfig } from '@formx/forms-react';

import { IconClose } from '@formx/forms-react';
/**
 * Pick List search settings (Phase 3): where the search runs, the fields the dialog's filter
 * builder offers, fixed / default filters (values may read other fields), and filter values sent
 * as their own params, headers or body fields.
 */

type Cfg = Pick<PickListConfig, 'fields' | 'filters' | 'searchOn' | 'filterMap' | 'clearOnFilterChange'>;

const OPS: Array<[FilterOp | '', string]> = [['', 'default (equals)']];
for (const list of Object.values(OPERATORS)) for (const o of list) if (!OPS.some(([v]) => v === o.op)) OPS.push([o.op, o.label]);

const TYPES: Array<[string, string]> = [['text', 'Text'], ['number', 'Number'], ['date', 'Date'], ['datetime-local', 'Date and time'], ['checkbox', 'Yes / no']];
const PLACES: Array<[string, string]> = [['query', 'URL param'], ['header', 'Header'], ['body', 'Body field']];

const input = (value: unknown, onChange: (v: string) => void, label: string, placeholder?: string, mono = true) => (
  <input className={`vb-input${mono ? ' vb-mono' : ''}`} aria-label={label} placeholder={placeholder} value={value === undefined || value === null ? '' : String(value)} onChange={(e) => onChange(e.target.value)} />
);
const select = (value: string | undefined, options: Array<[string, string]>, onChange: (v: string) => void, label: string) => (
  <select className="vb-input" aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
    {options.map(([v, l]) => (
      <option key={v} value={v}>
        {l}
      </option>
    ))}
  </select>
);

/** Drops keys set to undefined (an option back to its default). */
const clean = <T,>(o: T): T => Object.fromEntries(Object.entries(o as object).filter(([, v]) => v !== undefined)) as T;

/** Rows of cells with a remove button each, and an add button. */
function Rows<T>({ rows, columns, head, cells, onChange, blank, addLabel }: { rows: T[]; columns: string; head: string[]; cells: (row: T, set: (patch: { [K in keyof T]?: T[K] | undefined }) => void, i: number) => ReactNode; onChange: (rows: T[]) => void; blank: T; addLabel: string }) {
  return (
    <div className="vb-rows">
      {rows.length > 0 && (
        <div className="vb-rows-row vb-rows-head" style={{ gridTemplateColumns: `${columns} 28px` }}>
          {head.map((h) => (
            <span key={h}>{h}</span>
          ))}
          <span />
        </div>
      )}
      {rows.map((r, i) => (
        <div key={i} className="vb-rows-row" style={{ gridTemplateColumns: `${columns} 28px` }}>
          {cells(r, (patch) => onChange(rows.map((x, j) => (j === i ? clean({ ...x, ...patch }) : x))), i)}
          <button type="button" className="vb-icon-btn" aria-label={`Remove row ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            <IconClose />
          </button>
        </div>
      ))}
      <button type="button" className="vb-link" onClick={() => onChange([...rows, { ...blank }])}>
        {addLabel}
      </button>
    </div>
  );
}

export function PickListFilters({ cfg, setCfg, specFields }: { cfg: Cfg; setCfg: (patch: { [K in keyof Cfg]?: Cfg[K] | undefined }) => void; specFields: number }) {
  const list = <T,>(rows: T[]) => (rows.length ? rows : undefined);
  return (
    <>
      <label className="vb-row">
        <span className="vb-row-label">Search runs</span>
        {select(cfg.searchOn ?? 'server', [['server', 'On the server: text, filters and sort are sent with the request'], ['client', 'In the browser: the list is loaded once, then searched here']], (v) => setCfg({ searchOn: v === 'client' ? 'client' : undefined }), 'Search runs')}
      </label>
      <p className="vb-hint">
        Request templates: <code>{'{{where}}'}</code> SQL where text (&quot;1=1&quot; when empty), <code>{'{{filter}}'}</code> the conditions as a react-querybuilder query (JSON), <code>{'{{filter.field}}'}</code> one field&apos;s value, <code>{'{{sortBy}}'}</code> / <code>{'{{sortDir}}'}</code>.
      </p>
      <h4 className="vb-sub">Filter fields</h4>
      <p className="vb-hint">
        Fields the dialog&apos;s Filters panel offers (name as the API knows it).
        {specFields > 0 && !cfg.fields?.length ? ` Empty: the ${specFields} host application searchspec fields are used.` : ' Empty: the dialog columns.'}
      </p>
      <Rows<QueryField>
        rows={cfg.fields ?? []}
        columns="minmax(0,1.2fr) minmax(0,1fr) minmax(0,.9fr)"
        head={['Field', 'Label', 'Type']}
        blank={{ name: '', label: '', inputType: 'text' }}
        addLabel="+ Add filter field"
        onChange={(rows) => setCfg({ fields: list(rows) })}
        cells={(r, set, i) => (
          <>
            {input(r.name, (v) => set({ name: v }), `Field ${i + 1}`, 'currency.code')}
            {input(r.label, (v) => set({ label: v }), `Label ${i + 1}`, 'Currency', false)}
            {select(r.inputType ?? 'text', TYPES, (v) => set({ inputType: v }), `Type ${i + 1}`)}
          </>
        )}
      />
      <h4 className="vb-sub">Fixed and default filters</h4>
      <p className="vb-hint">
        Fixed: always applied (shown with a lock). Default: preset in the dialog, the user can change it. The value may read other fields, e.g. <code>{'{{data.country.code}}'}</code>; an empty value skips the filter.
      </p>
      <Rows<PickFilter>
        rows={cfg.filters ?? []}
        columns="minmax(0,1fr) minmax(0,.9fr) minmax(0,1.2fr) 64px"
        head={['Field', 'Operator', 'Value', 'Fixed']}
        blank={{ field: '', value: '' }}
        addLabel="+ Add filter"
        onChange={(rows) => setCfg({ filters: list(rows) })}
        cells={(r, set, i) => (
          <>
            {input(r.field, (v) => set({ field: v }), `Filter field ${i + 1}`, 'country')}
            {select(r.op ?? '', OPS, (v) => set({ op: (v || undefined) as FilterOp | undefined }), `Operator ${i + 1}`)}
            {input(r.value, (v) => set({ value: v }), `Value ${i + 1}`, '{{data.country}}')}
            <input type="checkbox" aria-label={`Fixed ${i + 1}`} checked={r.fixed !== false} onChange={(e) => set({ fixed: e.target.checked ? undefined : false })} />
          </>
        )}
      />
      <label className="vb-check">
        <input type="checkbox" checked={!!cfg.clearOnFilterChange} onChange={(e) => setCfg({ clearOnFilterChange: e.target.checked || undefined })} />
        Clear the pick when a fixed filter&apos;s value changes
      </label>
      <h4 className="vb-sub">Send filter values on their own</h4>
      <p className="vb-hint">For APIs that take filters as separate params instead of a where text.</p>
      <Rows<{ field: string; name: string; in?: 'query' | 'header' | 'body' }>
        rows={cfg.filterMap ?? []}
        columns="minmax(0,1fr) minmax(0,1fr) minmax(0,.8fr)"
        head={['Filter field', 'Sent as', 'In']}
        blank={{ field: '', name: '' }}
        addLabel="+ Map a filter"
        onChange={(rows) => setCfg({ filterMap: list(rows) })}
        cells={(r, set, i) => (
          <>
            {input(r.field, (v) => set({ field: v }), `Mapped field ${i + 1}`, 'country')}
            {input(r.name, (v) => set({ name: v }), `Param name ${i + 1}`, 'countryCode')}
            {select(r.in ?? 'query', PLACES, (v) => set({ in: v === 'query' ? undefined : (v as 'header' | 'body') }), `Sent in ${i + 1}`)}
          </>
        )}
      />
    </>
  );
}

/**
 * Select filters: which options are offered, from the same filter model. Values may read other
 * fields ({{data.country}}); a filter without a value yet is not applied.
 */
export function SelectFilters({ cfg, setCfg, isUrl }: { cfg: SelectFilterConfig; setCfg: (patch: { [K in keyof SelectFilterConfig]?: SelectFilterConfig[K] | undefined }) => void; isUrl: boolean }) {
  return (
    <>
      <p className="vb-hint">
        Only options that pass every filter are offered. Field is a path in each option ({isUrl ? 'item' : <><code>label</code> / <code>value</code> for listed values</>}); a value like <code>{'{{data.country}}'}</code> reads another field.
      </p>
      <Rows<SelectFilter>
        rows={cfg.filters ?? []}
        columns="minmax(0,1fr) minmax(0,1fr) minmax(0,1.4fr)"
        head={['Field', 'Operator', 'Value']}
        blank={{ field: '' }}
        addLabel="+ Add filter"
        onChange={(rows) => setCfg({ filters: rows.length ? rows : undefined })}
        cells={(r, set, i) => (
          <>
            {input(r.field, (v) => set({ field: v }), `Filter ${i + 1} field`, 'country')}
            {select(r.op, [['', 'is (exact)'], ...OPS.slice(1)], (v) => set({ op: v || undefined }), `Filter ${i + 1} operator`)}
            {input(r.value, (v) => set({ value: v === '' ? undefined : v }), `Filter ${i + 1} value`, '{{data.country}}')}
          </>
        )}
      />
      {isUrl && (
        <label className="vb-row">
          <span className="vb-row-label">Filters run</span>
          {select(cfg.filterOn ?? 'server', [['server', 'On the server: use {{where}}, {{filter}} or {{filter.field}} in the request'], ['client', 'In the browser: the loaded list is filtered here']], (v) => setCfg({ filterOn: v === 'client' ? 'client' : undefined }), 'Filters run')}
        </label>
      )}
      <label className="vb-check">
        <input type="checkbox" checked={!!cfg.clearOnFilterChange} onChange={(e) => setCfg({ clearOnFilterChange: e.target.checked || undefined })} />
        Clear the value when a filter&apos;s value changes
      </label>
    </>
  );
}
