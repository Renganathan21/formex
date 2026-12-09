import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ComponentSchema, FormEngine, LogicRule } from '@formx/forms-core';
import {
  blank,
  COND_OPS,
  describe as read,
  FORMULA_KINDS,
  formulaToLogic,
  groupToLogic,
  logicToFormula,
  logicToGroup,
  unsupportedReason,
  varsOf,
  type CondGroup,
  type CondRule,
  type Formula,
} from './logic.js';
import type { ActionStep, PickListConfig, RequestConfig, SelectFilterConfig } from '@formx/forms-react';
import { KeyValueTable, RequestEditor } from './RequestEditor.js';
import { JSON_PAUSE_MS } from './settle.js';
import { PickListFilters, SelectFilters } from './PickListFilters.js';
import { CascadeEditor } from './CascadeEditor.js';
import { MaskSettings } from './MaskSettings.js';
import { useToast } from './toast.js';
import { ScriptHelp } from './ScriptHelp.js';
import { CssScopeNote, CustomCssEditor } from './CssEditor.js';
import { ButtonRequestSettingsEditor } from './ButtonRequest.js';
import { ActionsEditor } from './ActionsEditor.js';
import { DataSourceEditor } from './DataSourceEditor.js';
import { CodeEditor, type BuilderPermissions } from './CodeEditor.js';
import { IconArrowDown, IconArrowUp, IconTrash } from '@formx/forms-react';

/**
 * The component settings editor's tabs (Form.io's edit form: Display, Data, Validation,
 * API, Conditional, Logic, Layout, plus JSON). Each tab edits a draft through `set`.
 */
export interface FieldRef {
  ref: string;
  label: string;
  type: string;
}

export interface TabContext {
  fields: FieldRef[];
  engine: FormEngine | null;
  evalPath: string;
  keyTaken: (key: string) => boolean;
  /** Components of the same grid row when this one is a grid column. */
  rowSiblings: ComponentSchema[];
  inGrid: boolean;
  /** Label of the enclosing grid, for hints. */
  gridLabel?: string;
  /** Custom CSS classes used anywhere in the form (for the stylesheet editor). */
  formClasses?: string[];
  /** What the user may do with code blocks (FormBuilder permissions). */
  permissions?: BuilderPermissions;
  /** Id of a <datalist> with every data path and page.* key: suggestions for path settings. */
  pathList?: string;
}

export interface TabProps {
  c: ComponentSchema;
  set: (patch: Partial<ComponentSchema>) => void;
  ctx: TabContext;
}

const LAYOUT_TYPES = new Set(['panel', 'fieldset', 'well', 'columns', 'tabs', 'table', 'htmlelement', 'content']);
export const isInputLike = (c: ComponentSchema) => c.input !== false && !LAYOUT_TYPES.has(c.type) && c.type !== 'button';
export const isContainer = (c: ComponentSchema) => ['panel', 'fieldset', 'well', 'container', 'columns', 'tabs', 'table', 'datagrid', 'editgrid', 'formxDataSheet'].includes(c.type);

// ------------------------------------------------------------------ small inputs

export function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="vb-row">
      <span className="vb-row-label">{label}</span>
      {children}
      {hint && <span className="vb-hint">{hint}</span>}
    </label>
  );
}

export const Text = ({ value, onChange, placeholder, mono, type }: { value: unknown; onChange: (v: string) => void; placeholder?: string; mono?: boolean; type?: string }) => (
  <input className={`vb-input${mono ? ' vb-mono' : ''}`} type={type ?? 'text'} value={value === undefined || value === null ? '' : String(value)} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
);

export const Check = ({ label, value, onChange, hint }: { label: string; value: unknown; onChange: (v: boolean) => void; hint?: string }) => (
  <label className="vb-check" title={hint}>
    <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
    {label}
  </label>
);

export function Choice<T extends string>({ value, options, onChange, label }: { value: T | undefined; options: Array<[T, string]>; onChange: (v: T) => void; label?: string }) {
  return (
    <select className="vb-input" value={value ?? ''} onChange={(e) => onChange(e.target.value as T)} aria-label={label}>
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

const numOrEmpty = (v: string) => (v.trim() === '' ? '' : Number(v));

function Section({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <fieldset className="vb-fs">
      <legend>{title}</legend>
      {hint && <p className="vb-hint">{hint}</p>}
      {children}
    </fieldset>
  );
}

export function ModeSwitch({ value, options, onChange }: { value: string; options: Array<[string, string]>; onChange: (v: string) => void }) {
  return (
    <div className="vb-modes" role="radiogroup">
      {options.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={`vb-mode${value === v ? ' vb-mode-on' : ''}`} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

/** Editable list of { label, value } pairs. */
type OptionRow = { label: string; value: string } & Record<string, unknown>;

/** Label / value rows; with `parentKey` (a cascading select) a third column: the parent value each option belongs to. */
function OptionsEditor({ values, onChange, parentKey }: { values: OptionRow[]; onChange: (v: OptionRow[]) => void; parentKey?: string | undefined }) {
  // A third column for the parent value.
  const cols = parentKey ? { gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, .8fr) 28px' } : undefined;
  return (
    <div className="vb-table-edit">
      <div className="vb-te-head" style={cols}>
        <span>Label</span>
        <span>Value</span>
        {parentKey && <span title={`Option property "${parentKey}": the value of the field above this option belongs to (empty: every value)`}>Parent value</span>}
        <span />
      </div>
      {values.map((o, i) => (
        <div key={i} className="vb-te-row" style={cols}>
          <Text value={o.label} placeholder="Label" onChange={(v) => onChange(values.map((x, j) => (j === i ? { ...x, label: v } : x)))} />
          <Text value={o.value} placeholder="Value" mono onChange={(v) => onChange(values.map((x, j) => (j === i ? { ...x, value: v } : x)))} />
          {parentKey && (
            <Text
              value={o[parentKey]}
              placeholder="any"
              mono
              onChange={(v) =>
                onChange(
                  values.map((x, j) => {
                    if (j !== i) return x;
                    const { [parentKey]: _old, ...rest } = x;
                    return (v ? { ...rest, [parentKey]: v } : rest) as OptionRow;
                  }),
                )
              }
            />
          )}
          <button type="button" className="vb-icon-btn" aria-label={`Remove ${o.label}`} onClick={() => onChange(values.filter((_, j) => j !== i))}>
            ×
          </button>
        </div>
      ))}
      <button type="button" className="vb-link" onClick={() => onChange([...values, { label: `Option ${values.length + 1}`, value: `option${values.length + 1}` }])}>
        + Add another
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ Display

/**
 * Step lists a component type offers, edited with the visual step editor:
 * [path in the schema, section title, hint]. Custom components can add theirs.
 */
export const ACTION_SLOTS: Record<string, Array<[string, string, string]>> = {
  formxCard: [['formx.card.onClick', 'When the card is clicked', 'Inside a list, steps can use {{ item.x }}; e.g. Toggle page.compare with {{ item.id }}, or Go to a page.']],
  formxTreeGrid: [['formx.tree.onRowClick', 'When a row is clicked', 'Steps see the row as {{ item }}: e.g. Set page.account to {{ item.id }}, or Go to a page.']],
  formxCompare: [['formx.compare.pick.steps', 'Column button', 'Runs with that column’s item: e.g. Set page.plan to {{ item.id }}, then Go to a page.']],
};

/** The value at a dotted path of a component's schema. */
function getPath(c: ComponentSchema, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), c);
}

/** A patch that sets a dotted path (copies the objects on the way; undefined removes the key). */
function patchAt(c: ComponentSchema, path: string, value: unknown): Partial<ComponentSchema> {
  const [head, ...rest] = path.split('.') as [string, ...string[]];
  const put = (obj: unknown, keys: string[]): unknown => {
    const copy = { ...((obj && typeof obj === 'object' ? obj : {}) as Record<string, unknown>) };
    const [k, ...more] = keys as [string, ...string[]];
    if (more.length) copy[k] = put(copy[k], more);
    else if (value === undefined) delete copy[k];
    else copy[k] = value;
    return copy;
  };
  return { [head]: rest.length ? put((c as Record<string, unknown>)[head], rest) : value } as Partial<ComponentSchema>;
}

export function DisplayTab({ c, set, ctx }: TabProps) {
  const input = isInputLike(c);
  return (
    <>
      {c.type === 'panel' ? (
        <Row label="Title">
          <Text value={c.title} onChange={(v) => set({ title: v })} />
        </Row>
      ) : c.type === 'fieldset' ? (
        <Row label="Legend">
          <Text value={c.legend} onChange={(v) => set({ legend: v })} />
        </Row>
      ) : c.type !== 'htmlelement' && c.type !== 'content' ? (
        <Row label="Label">
          <Text value={c.label} onChange={(v) => set({ label: v })} />
        </Row>
      ) : null}
      {input && (
        <>
          <div className="vb-grid2">
            <Row label="Label position">
              <Choice value={(c.labelPosition as 'top') ?? 'top'} options={[['top', 'Top'], ['left-left', 'Left (left-aligned)'], ['left-right', 'Left (right-aligned)'], ['right-right', 'Right'], ['bottom', 'Bottom']]} onChange={(v) => set({ labelPosition: v })} />
            </Row>
            <Row label="Placeholder">
              <Text value={c.placeholder} onChange={(v) => set({ placeholder: v })} />
            </Row>
          </div>
          <Row label="Description" hint="Shown below the field.">
            <Text value={c.description} onChange={(v) => set({ description: v })} />
          </Row>
          <Row label="Tooltip">
            <Text value={c.tooltip} onChange={(v) => set({ tooltip: v })} />
          </Row>
          <div className="vb-grid2">
            <Row label="Prefix">
              <Text value={c.prefix} onChange={(v) => set({ prefix: v })} />
            </Row>
            <Row label="Suffix">
              <Text value={c.suffix} onChange={(v) => set({ suffix: v })} />
            </Row>
          </div>
        </>
      )}
      {(c.type === 'number' || c.type === 'currency') && (
        <Section title="Number format">
          <div className="vb-grid2">
            <Row label="Decimal places">
              <Text type="number" value={c.decimalLimit} onChange={(v) => set({ decimalLimit: numOrEmpty(v) })} />
            </Row>
            {c.type === 'currency' && (
              <Row label="Currency">
                <Text value={c.currency ?? 'USD'} onChange={(v) => set({ currency: v })} />
              </Row>
            )}
          </div>
          <div className="vb-inline">
            <Check label="Thousands separator" value={c.delimiter} onChange={(v) => set({ delimiter: v })} />
            <Check label="Always show decimals" value={c.requireDecimal} onChange={(v) => set({ requireDecimal: v })} />
          </div>
        </Section>
      )}
      {c.type === 'textarea' && (
        <div className="vb-grid2">
          <Row label="Rows">
            <Text type="number" value={c.rows ?? 3} onChange={(v) => set({ rows: Number(v) || 3 } as never)} />
          </Row>
          <Check label="Auto expand" value={c.autoExpand} onChange={(v) => set({ autoExpand: v })} />
        </div>
      )}
      {c.type === 'datetime' && (
        <div className="vb-grid2">
          <Row label="Display format" hint="dd, MM, yyyy, hh, mm, a">
            <Text value={c.format ?? 'yyyy-MM-dd hh:mm a'} mono onChange={(v) => set({ format: v })} />
          </Row>
          <div className="vb-inline">
            <Check label="Enable date" value={c.enableDate !== false} onChange={(v) => set({ enableDate: v })} />
            <Check label="Enable time" value={c.enableTime !== false} onChange={(v) => set({ enableTime: v })} />
          </div>
        </div>
      )}
      {c.type === 'panel' && (
        <div className="vb-grid2">
          <Row label="Theme">
            <Choice value={(c.theme as 'default') ?? 'default'} options={[['default', 'Default'], ['primary', 'Primary'], ['info', 'Info'], ['success', 'Success'], ['warning', 'Warning'], ['danger', 'Danger']]} onChange={(v) => set({ theme: v })} />
          </Row>
          <div className="vb-inline">
            <Check label="Collapsible" value={c.collapsible} onChange={(v) => set({ collapsible: v })} />
            {!!c.collapsible && <Check label="Start collapsed" value={c.collapsed} onChange={(v) => set({ collapsed: v })} />}
          </div>
        </div>
      )}
      {c.type === 'htmlelement' && String(c.tag ?? '').toLowerCase() === 'style' && (
        <>
          <Row label="HTML tag" hint="A stylesheet: nothing is shown in the form and it takes no space.">
            <Choice value="style" options={[['style', 'style (CSS for this form)'], ['div', 'div (show HTML instead)']]} onChange={(v) => set({ tag: v })} />
          </Row>
          <CustomCssEditor value={String(c.content ?? '')} onChange={(v) => set({ content: v })} classes={ctx.formClasses ?? []} />
        </>
      )}
      {c.type === 'htmlelement' && String(c.tag ?? '').toLowerCase() !== 'style' && (
        <>
          <div className="vb-grid2">
            <Row label="HTML tag">
              <Choice value={(c.tag as 'p') ?? 'p'} options={[...(['p', 'div', 'span', 'h1', 'h2', 'h3', 'h4', 'small', 'strong', 'em', 'ul', 'ol', 'blockquote', 'pre', 'hr', 'img', 'a', 'label', 'section'] as const).map((t): [string, string] => [t, t]), ['style', 'style (CSS for this form)']]} onChange={(v) => set({ tag: v })} />
            </Row>
            <Row label="CSS class">
              <Text value={c.className} mono onChange={(v) => set({ className: v })} />
            </Row>
          </div>
          <Row label="Content" hint={<>HTML is sanitised. <code>{'{{ data.key }}'}</code> placeholders are filled in.</>}>
            <textarea className="vb-input vb-mono vb-code" rows={6} value={String(c.content ?? '')} onChange={(e) => set({ content: e.target.value })} />
          </Row>
          <CssScopeNote html={String(c.content ?? '')} />
          <Section title="Attributes">
            <OptionsEditor values={((c.attrs as Array<{ attr: string; value: string }>) ?? []).map((a) => ({ label: a.attr, value: a.value }))} onChange={(v) => set({ attrs: v.map((x) => ({ attr: x.label, value: x.value })) })} />
          </Section>
        </>
      )}
      {c.type === 'content' && (
        <Row label="Content (HTML)">
          <textarea className="vb-input vb-mono vb-code" rows={8} value={String(c.html ?? '')} onChange={(e) => set({ html: e.target.value })} />
          <CssScopeNote html={String(c.html ?? '')} />
        </Row>
      )}
      {ctx.inGrid && (
        <Section title="In the table">
          <Check
            label="Show under the row (expandable details) instead of as a column"
            value={!!(c.formx as { detail?: unknown } | undefined)?.detail}
            onChange={(v) => set(patchAt(c, 'formx.detail', v ? true : undefined))}
          />
          <p className="vb-hint">For long text, documents, or a whole nested table: each row gets an arrow that opens its details.</p>
        </Section>
      )}
      {(ACTION_SLOTS[c.type] ?? []).map(([path, title, hint]) => (
        <Section key={path} title={title}>
          <p className="vb-hint">{hint}</p>
          <ActionsEditor steps={getPath(c, path) as ActionStep[] | undefined} onChange={(steps) => set(patchAt(c, path, steps.length ? steps : undefined))} ctx={ctx} />
        </Section>
      ))}
      {(c.type === 'formxCode' || c.type === 'formxReact') && (
        <Section title="Code">
          <CodeEditor c={c} set={set} ctx={ctx} />
        </Section>
      )}
      {c.type === 'formxDataSource' && (
        <Section title="Data source">
          <DataSourceEditor c={c} set={set} ctx={ctx} />
        </Section>
      )}
      {c.type === 'button' && (
        <Section title="Button">
          <div className="vb-grid2">
            <Row label="Action">
              <Choice value={(c.action as 'submit') ?? 'submit'} options={[['submit', 'Submit'], ['actions', 'Run actions (no code)'], ['request', 'API request (no code)'], ['saveState', 'Save in state'], ['event', 'Event'], ['custom', 'Custom (JavaScript)'], ['reset', 'Reset'], ['url', 'URL']]} onChange={(v) => set({ action: v })} />
            </Row>
            <Row label="Theme">
              <Choice value={(c.theme as 'primary') ?? 'primary'} options={[['primary', 'Primary'], ['secondary', 'Secondary'], ['info', 'Info'], ['success', 'Success'], ['danger', 'Danger'], ['warning', 'Warning']]} onChange={(v) => set({ theme: v })} />
            </Row>
            <Row label="Size">
              <Choice value={(c.size as 'md') ?? 'md'} options={[['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large']]} onChange={(v) => set({ size: v })} />
            </Row>
            {c.action === 'event' && (
              <Row label="Event name">
                <Text value={c.event} mono onChange={(v) => set({ event: v })} />
              </Row>
            )}
          </div>
          <Check label="Full width" value={c.block} onChange={(v) => set({ block: v })} />
          <Check label="Disable when the form is invalid" value={c.disableOnInvalid} onChange={(v) => set({ disableOnInvalid: v })} />
          {c.action === 'request' && <ButtonRequestSettingsEditor c={c} set={set} ctx={ctx} />}
          {c.action === 'actions' && (
            <div className="vb-btnreq">
              <p className="vb-hint">Steps run in order when the button is pressed; a failed step (an API error, an invalid form) stops the rest.</p>
              <ActionsEditor steps={(c.formx as { actions?: ActionStep[] } | undefined)?.actions} onChange={(steps) => set({ formx: { ...((c.formx as Record<string, unknown> | undefined) ?? {}), actions: steps } as never })} ctx={ctx} />
            </div>
          )}
          {c.action === 'custom' && (
            <Row label="Button JavaScript">
              <textarea className="vb-input vb-mono vb-code" rows={5} value={String(c.custom ?? '')} onChange={(e) => set({ custom: e.target.value })} />
              <ScriptHelp returns="none" />
            </Row>
          )}
        </Section>
      )}
      <Section title="Behaviour">
        <div className="vb-inline">
          <Check label="Hidden" value={c.hidden} onChange={(v) => set({ hidden: v })} hint="Not shown; keeps its value (use Conditional to hide and clear)." />
          {input && <Check label="Disabled" value={c.disabled} onChange={(v) => set({ disabled: v })} />}
          {input && <Check label="Hide label" value={c.hideLabel} onChange={(v) => set({ hideLabel: v })} />}
          {input && <Check label="Autofocus" value={c.autofocus} onChange={(v) => set({ autofocus: v })} />}
          {input && <Check label="Show in table / grid views" value={c.tableView !== false} onChange={(v) => set({ tableView: v })} />}
          {(c.type === 'textarea' || c.type === 'textfield') && <Check label="Show character count" value={c.showCharCount} onChange={(v) => set({ showCharCount: v })} />}
        </div>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ Data

/** The option property a cascading select's first parent matches (fixed values), or undefined. */
function cascadeMatch(c: ComponentSchema): string | undefined {
  const first = (c.formx?.cascade as { dependsOn?: Array<{ match?: string }> } | undefined)?.dependsOn?.[0];
  return first ? first.match || 'parent' : undefined;
}

const selectCfg = (c: ComponentSchema): SelectFilterConfig => ((c.formx as { select?: SelectFilterConfig } | undefined)?.select ?? {});

export function DataTab({ c, set, ctx }: TabProps) {
  const isSelect = c.type === 'select';
  const optionList = (isSelect ? (c.data as { values?: Array<{ label: string; value: string }> } | undefined)?.values : (c.values as Array<{ label: string; value: string }> | undefined)) ?? null;
  const setValues = (v: Array<{ label: string; value: string }>) => (isSelect ? set({ data: { ...((c.data as object) ?? {}), values: v } }) : set({ values: v }));
  const data = (c.data ?? {}) as { url?: string; json?: unknown; custom?: string; headers?: Array<{ key: string; value: string }> };
  const src = String(c.dataSrc ?? 'values');
  return (
    <>
      {isInputLike(c) && !['datagrid', 'editgrid', 'formxDataSheet', 'container'].includes(c.type) && (
        <div className="vb-grid2">
          <Row label="Default value">
            <Text value={typeof c.defaultValue === 'object' ? JSON.stringify(c.defaultValue) : c.defaultValue} onChange={(v) => set({ defaultValue: c.type === 'number' || c.type === 'currency' ? numOrEmpty(v) : v })} />
          </Row>
          <Row label="Save the value">
            <Choice value={String(c.persistent ?? true) as 'true'} options={[['true', 'Yes (stored in the submission)'], ['false', 'No (not submitted)'], ['client-only', 'Client only (in data, not submitted)']]} onChange={(v) => set({ persistent: v === 'true' ? true : v === 'false' ? false : 'client-only' })} />
          </Row>
        </div>
      )}
      {(c.type === 'datagrid' || c.type === 'formxDataSheet' || c.type === 'editgrid') && (
        <Section title="Rows">
          <div className="vb-inline">
            <Check label="Start with no rows" value={c.initEmpty} onChange={(v) => set({ initEmpty: v })} />
            <Check label="Users cannot add or remove rows" value={c.disableAddingRemovingRows} onChange={(v) => set({ disableAddingRemovingRows: v })} />
            {c.type === 'datagrid' && <Check label="Users can reorder rows" value={c.reorder} onChange={(v) => set({ reorder: v })} />}
          </div>
          <Row label="Add button text">
            <Text value={c.addAnother ?? 'Add Another'} onChange={(v) => set({ addAnother: v })} />
          </Row>
          <Row label="Show the add button only when (JavaScript, set show)">
            <Text value={c.conditionalAddButton} mono onChange={(v) => set({ conditionalAddButton: v })} placeholder="show = data.status !== 'Closed';" />
          </Row>
        </Section>
      )}
      {isSelect && (
        <Section title="Options source">
          <Row label="Data source">
            <Choice value={src as 'values'} options={[['values', 'Values (listed below)'], ['json', 'Raw JSON'], ['url', 'URL'], ['custom', 'Custom (JavaScript)']]} onChange={(v) => set({ dataSrc: v })} />
          </Row>
          {src === 'url' && (
            <>
              <RequestEditor
                value={selectRequest(c)}
                onChange={(r) => set(fromSelectRequest(c, r))}
                engine={ctx.engine}
                evalPath={ctx.evalPath}
                variables={selectCfg(c).filters?.length ? [['where', 'SQL where text of the filters'], ['filter', 'the filters as a query (JSON)']] : []}
              />
              <div className="vb-grid2">
                <Row label="Value property" hint="The item field stored as the value; empty stores the whole item.">
                  <Text value={c.valueProperty} mono onChange={(v) => set({ valueProperty: v })} placeholder="value" />
                </Row>
                <Check label="Do not cache the response" value={c.ignoreCache} onChange={(v) => set({ ignoreCache: v })} />
              </div>
            </>
          )}
          {src === 'json' && (
            <Row label="JSON list">
              <RawJson value={data.json ?? []} onChange={(v) => set({ data: { ...data, json: v } })} />
            </Row>
          )}
          {src === 'custom' && (
            <Row label="JavaScript">
              <textarea className="vb-input vb-mono vb-code" rows={4} value={String(data.custom ?? '')} onChange={(e) => set({ data: { ...data, custom: e.target.value } })} />
              <ScriptHelp returns="values" />
            </Row>
          )}
          {(src === 'json' || src === 'url') && (
            <Row label="Item template">
              <Text value={c.template ?? '<span>{{ item.label }}</span>'} mono onChange={(v) => set({ template: v })} />
            </Row>
          )}
          <div className="vb-inline">
            <Check label="Allow multiple" value={c.multiple} onChange={(v) => set({ multiple: v })} />
          </div>
        </Section>
      )}
      {isSelect && (
        <Section title="Depends on (cascading)">
          <CascadeEditor c={c} set={set} fields={[...ctx.fields]} />
        </Section>
      )}
      {isSelect && (
        <Section title="Filters">
          <SelectFilters
            cfg={selectCfg(c)}
            isUrl={src === 'url'}
            setCfg={(patch) => {
              const formx = { ...((c.formx as Record<string, unknown> | undefined) ?? {}) };
              const next = Object.fromEntries(Object.entries({ ...selectCfg(c), ...patch }).filter(([, v]) => v !== undefined));
              if (Object.keys(next).length) formx.select = next;
              else delete formx.select;
              set({ formx: (Object.keys(formx).length ? formx : undefined) as never });
            }}
          />
        </Section>
      )}
      {['textfield', 'phoneNumber'].includes(c.type) && (
        <Section title="Input mask">
          <MaskSettings c={c} set={set} />
        </Section>
      )}
      {optionList && (!isSelect || src === 'values') && (
        <Section title={isSelect ? 'Values' : 'Options'}>
          <OptionsEditor values={optionList} onChange={setValues} parentKey={isSelect ? cascadeMatch(c) : undefined} />
        </Section>
      )}
      {isInputLike(c) && ['textfield', 'number', 'email', 'url', 'phoneNumber', 'select', 'tags'].includes(c.type) && c.type !== 'select' && (
        <Check label="Multiple values" value={c.multiple} onChange={(v) => set({ multiple: v })} />
      )}
      {(c.type === 'picklist' || c.type === 'PickListComponent') && <PickListSection c={c} set={set} ctx={ctx} />}
      {isInputLike(c) && (
        <Section title="Value behaviour">
          <div className="vb-inline">
            <Check label="Clear the value when hidden" value={c.clearOnHide !== false} onChange={(v) => set({ clearOnHide: v })} />
            <Check label="Protected (never sent back to the browser)" value={c.protected} onChange={(v) => set({ protected: v })} />
            <Check label="Database index" value={c.dbIndex} onChange={(v) => set({ dbIndex: v })} />
          </div>
        </Section>
      )}
      {isInputLike(c) && <DefaultValueSection c={c} set={set} ctx={ctx} />}
      {isInputLike(c) && (
        <Section title="Calculated value">
          <CalculationTab c={c} set={set} ctx={ctx} />
        </Section>
      )}
      {!isInputLike(c) && !['htmlelement', 'content'].includes(c.type) && !GRID_TYPES.has(c.type) && (
        <p className="vb-hint vb-note">{c.type === 'button' ? 'Buttons store no data value. Their action is set on the Display tab.' : 'Layout components hold no value of their own; the components inside them do. Redraw settings below still apply to how this one re-renders.'}</p>
      )}
      <RedrawSection c={c} set={set} ctx={ctx} />
    </>
  );
}

const GRID_TYPES = new Set(['datagrid', 'editgrid', 'formxDataSheet']);

/** Select's URL source as a RequestConfig: Form.io keys plus formx.request (method, params, body). */
function selectRequest(c: ComponentSchema): RequestConfig {
  const data = (c.data ?? {}) as { url?: string; headers?: Array<{ key: string; value: string }> };
  const extra = (c.formx as { request?: Partial<RequestConfig> } | undefined)?.request ?? {};
  return {
    url: data.url ?? '',
    ...(extra.method ? { method: extra.method } : {}),
    params: extra.params ?? [],
    headers: (data.headers ?? []).filter((h) => h && (h.key || h.value)).map((h) => ({ key: h.key, value: h.value, ...((h as { enabled?: boolean }).enabled === false ? { enabled: false } : {}) })),
    ...(extra.body ? { body: extra.body } : {}),
    resultsPath: String(c.selectValues ?? ''),
  };
}

function fromSelectRequest(c: ComponentSchema, r: RequestConfig): Partial<ComponentSchema> {
  const data = (c.data ?? {}) as Record<string, unknown>;
  const formx = { ...((c.formx as object) ?? {}) } as Record<string, unknown>;
  const request: Record<string, unknown> = {};
  if (r.method && r.method !== 'GET') request.method = r.method;
  if (r.params?.length) request.params = r.params;
  if (r.body) request.body = r.body;
  if (Object.keys(request).length) formx.request = request;
  else delete formx.request;
  return { data: { ...data, url: r.url, headers: r.headers ?? [] }, selectValues: r.resultsPath ?? '', formx: formx as never };
}

interface PickCfg extends Pick<PickListConfig, 'fields' | 'filters' | 'searchOn' | 'filterMap' | 'clearOnFilterChange'> {
  search?: RequestConfig;
  autocomplete?: RequestConfig;
  fetchOne?: RequestConfig & { resultPath?: string };
  displayField?: string;
  idField?: string;
  pageSize?: number;
  minChars?: number;
  store?: 'record' | 'id';
}

/** The Pick List's lookup: search / typeahead / full-record requests, display and columns. */
function PickListSection({ c, set, ctx }: TabProps) {
  const cfg = ((c.formx as { picklist?: PickCfg } | undefined)?.picklist ?? {}) as PickCfg;
  const setCfg = (patch: { [K in keyof PickCfg]?: PickCfg[K] | undefined }) => {
    const next = { ...cfg, ...patch } as Record<string, unknown>;
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    set({ formx: { ...((c.formx as object) ?? {}), picklist: next } as never });
  };
  const blankReq: RequestConfig = { url: '', method: 'GET', params: [{ key: 'search', value: '{{text}}', enabled: true }, { key: 'page', value: '{{page}}', enabled: true }, { key: 'size', value: '{{pageSize}}', enabled: true }], headers: [], resultsPath: '' };
  const cols = (c.gridColumns as Array<{ header?: string; accessorKey?: string }>) ?? [];
  const vars: Array<[string, string]> = [
    ['text', 'What the user typed'],
    ['page', 'Page number, from 0'],
    ['pageSize', 'Rows per page'],
    ['skip', 'page × pageSize'],
    ['where', 'Filters as SQL where text'],
    ['filter', 'Filters as a react-querybuilder query (JSON)'],
    ['sortBy', 'Sorted column (dialog)'],
    ['sortDir', 'asc / desc'],
  ];
  return (
    <>
      <Section title="Lookup: search request" hint="Called when the user types (if no typeahead request is set) and by the 🔍 search dialog. Any key can be a param, header or body field.">
        <RequestEditor value={cfg.search ?? blankReq} onChange={(search) => setCfg({ search })} engine={ctx.engine} evalPath={ctx.evalPath} variables={vars} />
      </Section>
      <Section title="Typeahead request (optional)" hint="A lighter call for suggestions while typing. Empty: the search request is used.">
        {cfg.autocomplete ? (
          <>
            <RequestEditor value={cfg.autocomplete} onChange={(autocomplete) => setCfg({ autocomplete })} engine={ctx.engine} evalPath={ctx.evalPath} variables={vars.slice(0, 1)} />
            <button type="button" className="vb-link" onClick={() => setCfg({ autocomplete: undefined })}>
              Remove the typeahead request
            </button>
          </>
        ) : (
          <button type="button" className="vb-link" onClick={() => setCfg({ autocomplete: { ...blankReq, params: [{ key: 'q', value: '{{text}}', enabled: true }] } })}>
            + Use a separate typeahead request
          </button>
        )}
      </Section>
      <Section title="Load the full record after a pick (optional)" hint="For lists that return a summary row: fetch the complete record by its id, e.g. /api/records/{{id}}.">
        {cfg.fetchOne ? (
          <>
            <RequestEditor value={cfg.fetchOne} onChange={(fetchOne) => setCfg({ fetchOne })} engine={ctx.engine} evalPath={ctx.evalPath} variables={[['id', 'Id of the picked row']]} paging={false} testVars={{ id: '1' }} />
            <Row label="Path to the record in the response" hint="Empty: the response is the record.">
              <Text value={cfg.fetchOne.resultPath} mono onChange={(v) => setCfg({ fetchOne: { ...cfg.fetchOne!, resultPath: v } })} placeholder="data" />
            </Row>
            <button type="button" className="vb-link" onClick={() => setCfg({ fetchOne: undefined })}>
              Remove
            </button>
          </>
        ) : (
          <button type="button" className="vb-link" onClick={() => setCfg({ fetchOne: { url: '', method: 'GET', params: [], headers: [] } })}>
            + Fetch the full record by id
          </button>
        )}
      </Section>
      <Section title="What is shown and stored">
        <div className="vb-grid2">
          <Row label="Display field" hint="Shown in the box and the suggestions.">
            <Text value={cfg.displayField ?? 'relateDisplay'} mono onChange={(v) => setCfg({ displayField: v })} />
          </Row>
          <Row label="Id field">
            <Text value={cfg.idField ?? 'id'} mono onChange={(v) => setCfg({ idField: v })} />
          </Row>
          <Row label="Store">
            <Choice value={cfg.store ?? 'record'} options={[['record', 'The whole record (Form.io PickList shape)'], ['id', 'Only the id']]} onChange={(v) => setCfg({ store: v })} />
          </Row>
          <Row label="Rows per page">
            <Text type="number" value={cfg.pageSize ?? 25} onChange={(v) => setCfg({ pageSize: Number(v) || 25 })} />
          </Row>
          <Row label="Search after (characters)">
            <Text type="number" value={cfg.minChars ?? 1} onChange={(v) => setCfg({ minChars: Math.max(0, Number(v) || 0) })} />
          </Row>
        </div>
      </Section>
      <Section title="Search and filters">
        <PickListFilters cfg={cfg} setCfg={setCfg} specFields={((c.searchspec as { fields?: unknown[] } | undefined)?.fields ?? []).length} />
      </Section>
      <Section title="Search dialog columns" hint="Header and the record field shown in that column (dot paths allowed).">
        <KeyValueTable
          rows={cols.map((x) => ({ key: String(x.header ?? ''), value: String(x.accessorKey ?? ''), enabled: true }))}
          onChange={(rows) => set({ gridColumns: rows.map((r) => ({ header: r.key, accessorKey: r.value })) as never })}
          keyPlaceholder="Header"
          valuePlaceholder="field.path"
          addLabel="+ Add column"
        />
      </Section>
    </>
  );
}

function DefaultValueSection({ c, set, ctx }: TabProps) {
  const cdv = c.customDefaultValue as unknown;
  const mode = !cdv ? 'none' : typeof cdv === 'string' ? 'js' : 'json';
  return (
    <Section title="Custom default value" hint="Computed once when the form opens for a new submission.">
      <ModeSwitch
        value={mode}
        options={[
          ['none', 'None'],
          ['json', 'JSON Logic'],
          ['js', 'JavaScript'],
        ]}
        onChange={(m) => set({ customDefaultValue: m === 'none' ? '' : m === 'js' ? (typeof cdv === 'string' && cdv ? cdv : 'value = ;') : ((cdv && typeof cdv === 'object' ? cdv : { var: ctx.fields[0]?.ref ?? 'data.x' }) as never) })}
      />
      {mode === 'js' && (
        <>
          <textarea className="vb-input vb-mono vb-code" rows={3} value={String(cdv)} onChange={(e) => set({ customDefaultValue: e.target.value })} />
          <ScriptHelp returns="value" />
        </>
      )}
      {mode === 'json' && (
        <>
          <RawJson value={cdv} onChange={(v) => set({ customDefaultValue: v as never })} />
          <Explain logic={cdv} ctx={ctx} returns="value" />
        </>
      )}
    </Section>
  );
}

// ------------------------------------------------------------------ Validation

export function ValidationTab({ c, set, ctx }: TabProps) {
  if (!isInputLike(c)) return <p className="vb-hint vb-note">{c.type === 'button' ? 'Buttons have no value to validate. Use “Disable when the form is invalid” on the Display tab to block submitting.' : 'This component holds no value, so it has nothing to validate. Validation is set on the fields inside it.'}</p>;
  const v = (c.validate ?? {}) as Record<string, unknown>;
  const setV = (patch: Record<string, unknown>) => set({ validate: { ...v, ...patch } });
  const isNum = c.type === 'number' || c.type === 'currency';
  const isText = ['textfield', 'textarea', 'email', 'url', 'phoneNumber', 'password'].includes(c.type);
  const jsonRule = v.json as unknown;
  return (
    <>
      <div className="vb-grid2">
        <Row label="Validate on">
          <Choice value={(c.validateOn as 'change') ?? 'change'} options={[['change', 'Change (as the user types)'], ['blur', 'Blur (when leaving the field)']]} onChange={(x) => set({ validateOn: x })} />
        </Row>
        <Row label="Error label" hint="Used in messages instead of the label.">
          <Text value={c.errorLabel} onChange={(x) => set({ errorLabel: x })} />
        </Row>
      </div>
      <div className="vb-inline">
        <Check label="Required" value={v.required} onChange={(x) => setV({ required: x })} />
        <Check label="Unique (server check)" value={c.unique} onChange={(x) => set({ unique: x })} />
        <Check label="Validate even when hidden" value={c.validateWhenHidden} onChange={(x) => set({ validateWhenHidden: x })} />
      </div>
      {isNum && (
        <div className="vb-grid2">
          <Row label="Minimum">
            <Text type="number" value={v.min} onChange={(x) => setV({ min: numOrEmpty(x) })} />
          </Row>
          <Row label="Maximum">
            <Text type="number" value={v.max} onChange={(x) => setV({ max: numOrEmpty(x) })} />
          </Row>
        </div>
      )}
      {isText && (
        <>
          <div className="vb-grid2">
            <Row label="Minimum length">
              <Text type="number" value={v.minLength} onChange={(x) => setV({ minLength: numOrEmpty(x) })} />
            </Row>
            <Row label="Maximum length">
              <Text type="number" value={v.maxLength} onChange={(x) => setV({ maxLength: numOrEmpty(x) })} />
            </Row>
          </div>
          {c.type === 'textarea' && (
            <div className="vb-grid2">
              <Row label="Minimum words">
                <Text type="number" value={v.minWords} onChange={(x) => setV({ minWords: numOrEmpty(x) })} />
              </Row>
              <Row label="Maximum words">
                <Text type="number" value={v.maxWords} onChange={(x) => setV({ maxWords: numOrEmpty(x) })} />
              </Row>
            </div>
          )}
          <div className="vb-grid2">
            <Row label="Regular expression pattern">
              <Text value={v.pattern} mono onChange={(x) => setV({ pattern: x })} placeholder="^[A-Z]{3}-\d+$" />
            </Row>
            <Row label="Pattern error message">
              <Text value={v.patternMessage} onChange={(x) => setV({ patternMessage: x })} />
            </Row>
          </div>
        </>
      )}
      <Row label="Custom error message" hint={<>Replaces every message for this field. <code>{'{{ field }}'}</code> is the label.</>}>
        <Text value={v.customMessage} onChange={(x) => setV({ customMessage: x })} />
      </Row>
      <Section title="Custom validation (JavaScript)">
        <textarea className="vb-input vb-mono vb-code" rows={4} value={String(v.custom ?? '')} placeholder="valid = input > 0 ? true : 'Must be positive';" onChange={(e) => setV({ custom: e.target.value })} />
        <ScriptHelp returns="valid" />
      </Section>
      <Section title="Validation (JSON Logic)" hint="Return true when valid, or an error message string.">
        <ModeSwitch value={jsonRule ? 'on' : 'off'} options={[['off', 'None'], ['on', 'JSON Logic rule']]} onChange={(m) => setV({ json: m === 'on' ? { if: [{ '>': [{ var: 'data.' + (c.key || 'x') }, 0] }, true, `${String(c.label ?? c.key)} must be positive`] } : '' })} />
        {!!jsonRule && (
          <>
            <RawJson value={jsonRule} onChange={(x) => setV({ json: x })} />
            <Explain logic={jsonRule} ctx={ctx} returns="valid" />
          </>
        )}
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ API

const MODES = ['create', 'edit', 'view'] as const;
const MODE_FLAGS: Array<['calculate' | 'logic' | 'conditional', string]> = [
  ['calculate', 'Calculate'],
  ['logic', 'Logic'],
  ['conditional', 'Conditional'],
];

export function ApiTab({ c, set, ctx }: TabProps) {
  const [keyDraft, setKeyDraft] = useState(c.key);
  const keyOk = /^[A-Za-z_][A-Za-z0-9_.-]*$/.test(keyDraft);
  const keyError = !keyOk ? 'Letters, digits, _ . - only; start with a letter.' : keyDraft !== c.key && ctx.keyTaken(keyDraft) ? 'Another component already uses this key.' : '';
  const props = (c.properties ?? {}) as Record<string, string>;
  const formx = (c.formx ?? {}) as Record<string, unknown> & { modes?: Record<string, Record<string, unknown>>; triggers?: { recalculate?: { on?: string[] } }; sync?: { matchOn?: string[] } };
  const setFormX = (patch: Record<string, unknown>) => {
    const next = { ...formx, ...patch };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    set({ formx: next as never });
  };
  const modeFlag = (m: string, f: string) => formx.modes?.[m]?.[f] as boolean | undefined;
  const setModeFlag = (m: string, f: string, v: string) => {
    const modes = { ...(formx.modes ?? {}) };
    const entry = { ...(modes[m] ?? {}) };
    if (v === 'default') delete entry[f];
    else entry[f] = v === 'on';
    if (Object.keys(entry).length) modes[m] = entry;
    else delete modes[m];
    setFormX({ modes: Object.keys(modes).length ? modes : undefined });
  };
  return (
    <>
      <Row label="Property name (key)" hint={keyError ? <span className="vb-error">{keyError}</span> : 'Where the value is stored in the submission. Dots nest it (address.city).'}>
        <Text
          value={keyDraft}
          mono
          onChange={(v) => {
            setKeyDraft(v);
            if (/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(v) && (v === c.key || !ctx.keyTaken(v))) set({ key: v });
          }}
        />
      </Row>
      <Row label="Field tags" hint="Comma-separated.">
        <Text value={(c.tags as string[] | undefined)?.join(', ')} onChange={(v) => set({ tags: v.split(',').map((s) => s.trim()).filter(Boolean) })} />
      </Row>
      <Section title="Custom properties" hint="Free key / value pairs stored in the component's properties.">
        <OptionsEditor
          values={Object.entries(props).map(([k, v]) => ({ label: k, value: String(v) }))}
          onChange={(list) => set({ properties: Object.fromEntries(list.filter((x) => x.label).map((x) => [x.label, x.value])) })}
        />
      </Section>
      <Section title="Behaviour per mode (formx.modes)" hint="Overrides the form's defaults for this component. View mode never calculates unless switched on here.">
        <table className="vb-modes-table">
          <thead>
            <tr>
              <th />
              {MODES.map((m) => (
                <th key={m}>{m}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MODE_FLAGS.map(([f, label]) => (
              <tr key={f}>
                <th scope="row">{label}</th>
                {MODES.map((m) => (
                  <td key={m}>
                    <select className="vb-input vb-small" aria-label={`${label} in ${m} mode`} value={modeFlag(m, f) === undefined ? 'default' : modeFlag(m, f) ? 'on' : 'off'} onChange={(e) => setModeFlag(m, f, e.target.value)}>
                      <option value="default">default</option>
                      <option value="on">on</option>
                      <option value="off">off</option>
                    </select>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      {ctx.inGrid && <SyncSection c={c} set={set} ctx={ctx} />}
    </>
  );
}

function SyncSection({ c, set, ctx }: TabProps) {
  const sync = (c.formx as { sync?: { matchOn?: string[] } } | undefined)?.sync;
  const matchOn = sync?.matchOn ?? [];
  const toggle = (key: string, on: boolean) => {
    const next = on ? [...matchOn, key] : matchOn.filter((k) => k !== key);
    const formx = { ...((c.formx as object) ?? {}) } as Record<string, unknown>;
    if (next.length) formx.sync = { ...sync, matchOn: next };
    else delete formx.sync;
    set({ formx: formx as never });
  };
  return (
    <Section title={`Same value across matching rows${ctx.gridLabel ? ` of ${ctx.gridLabel}` : ''}`} hint="When a user edits this cell, copy the value to every other row where all ticked columns are equal (e.g. Final ROE across rows with the same Currency and Status). Locked cells are skipped; one undo reverts all copies.">
      <div className="vb-inline">
        {ctx.rowSiblings.filter((s) => s.key !== c.key && s.input !== false).map((s) => (
          <Check key={s.key} label={`${String(s.label ?? s.key)}`} value={matchOn.includes(s.key)} onChange={(v) => toggle(s.key, v)} />
        ))}
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------ Layout

type Space = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl';
const SPACES: Array<[Space | '', string]> = [['', 'default'], ['none', 'none'], ['xs', 'XS 4px'], ['sm', 'S 8px'], ['md', 'M 16px'], ['lg', 'L 24px'], ['xl', 'XL 40px']];
const WIDTHS: Array<[string, string]> = [['', 'Auto (share the row)'], ['fill', 'Fill the rest'], ['25%', '1/4'], ['33.333%', '1/3'], ['50%', '1/2'], ['66.666%', '2/3'], ['75%', '3/4'], ['100%', 'Full width']];

export function LayoutTab({ c, set }: TabProps) {
  const layout = ((c.formx as { layout?: Record<string, unknown> } | undefined)?.layout ?? {}) as Record<string, unknown> & { hideOn?: string[] };
  const setLayout = (patch: Record<string, unknown>) => {
    const next = { ...layout, ...patch };
    for (const k of Object.keys(next)) if (next[k] === '' || next[k] === undefined || (Array.isArray(next[k]) && !(next[k] as unknown[]).length)) delete next[k];
    const formx = { ...((c.formx as object) ?? {}) } as Record<string, unknown>;
    if (Object.keys(next).length) formx.layout = next;
    else delete formx.layout;
    set({ formx: formx as never });
  };
  const width = String(layout.width ?? '');
  const custom = width && !WIDTHS.some(([w]) => w === width);
  const flowContainer = ['panel', 'fieldset', 'well', 'container'].includes(c.type);
  return (
    <>
      <Section title="Placement" hint="How this component sizes and aligns inside its parent. In a row container, width is its share of the row.">
        <div className="vb-grid2">
          <Row label="Width">
            <Choice value={custom ? 'custom' : width} options={[...WIDTHS, ['custom', 'Custom…']] as Array<[string, string]>} onChange={(v) => setLayout({ width: v === 'custom' ? '240px' : v })} />
          </Row>
          {custom && (
            <Row label="Custom width" hint="Any CSS length: 320px, 40%, 20rem">
              <Text value={width} mono onChange={(v) => setLayout({ width: v })} />
            </Row>
          )}
          <Row label="Minimum width">
            <Text value={layout.minWidth} mono placeholder="e.g. 200px" onChange={(v) => setLayout({ minWidth: v })} />
          </Row>
          <Row label="Align">
            <Choice value={(layout.align as string) ?? ''} options={[['', 'default'], ['start', 'Start'], ['center', 'Center'], ['end', 'End'], ['stretch', 'Stretch']]} onChange={(v) => setLayout({ align: v })} />
          </Row>
          <Row label="Space above">
            <Choice value={(layout.marginTop as string) ?? ''} options={SPACES} onChange={(v) => setLayout({ marginTop: v })} />
          </Row>
          <Row label="Space below">
            <Choice value={(layout.marginBottom as string) ?? ''} options={SPACES} onChange={(v) => setLayout({ marginBottom: v })} />
          </Row>
        </div>
        <div className="vb-inline">
          <span className="vb-row-label">Hide on</span>
          {(['mobile', 'tablet', 'desktop'] as const).map((d) => (
            <Check key={d} label={d} value={layout.hideOn?.includes(d)} onChange={(on) => setLayout({ hideOn: on ? [...(layout.hideOn ?? []), d] : (layout.hideOn ?? []).filter((x) => x !== d) })} />
          ))}
        </div>
      </Section>
      {flowContainer && (
        <Section title="Children layout" hint="Row lays the children side by side as flexible items that wrap; each child's width (above) sets its share.">
          <div className="vb-grid2">
            <Row label="Direction">
              <Choice value={(layout.direction as string) ?? 'column'} options={[['column', 'Stacked (column)'], ['row', 'Side by side (row)']]} onChange={(v) => setLayout({ direction: v === 'column' ? '' : v })} />
            </Row>
            <Row label="Gap">
              <Choice value={(layout.gap as string) ?? ''} options={SPACES} onChange={(v) => setLayout({ gap: v })} />
            </Row>
            <Row label="Justify">
              <Choice value={(layout.justify as string) ?? ''} options={[['', 'default'], ['start', 'Start'], ['center', 'Center'], ['end', 'End'], ['between', 'Space between'], ['around', 'Space around']]} onChange={(v) => setLayout({ justify: v })} />
            </Row>
            <Row label="Align items">
              <Choice value={(layout.alignItems as string) ?? ''} options={[['', 'default'], ['start', 'Top'], ['center', 'Middle'], ['end', 'Bottom'], ['stretch', 'Stretch'], ['baseline', 'Baseline']]} onChange={(v) => setLayout({ alignItems: v })} />
            </Row>
          </div>
          {layout.direction === 'row' && <Check label="Keep on one line (no wrapping)" value={layout.wrap === false} onChange={(v) => setLayout({ wrap: v ? false : '' })} />}
        </Section>
      )}
      {c.type === 'columns' && <ColumnsEditor c={c} set={set} />}
      {c.type === 'tabs' && <TabsEditor c={c} set={set} />}
      {c.type === 'table' && <TableEditor c={c} set={set} />}
      {c.type === 'formxDataSheet' && (
        <Section title="Data Sheet">
          <div className="vb-grid2">
            <Row label="Height (px)">
              <Text type="number" value={(c.formx as { sheet?: { height?: number } } | undefined)?.sheet?.height ?? 440} onChange={(v) => set({ formx: { ...c.formx, sheet: { ...((c.formx?.sheet as object) ?? {}), height: Number(v) || 440 } } })} />
            </Row>
            <Row label="Row height (px)">
              <Text type="number" value={(c.formx as { sheet?: { rowHeight?: number } } | undefined)?.sheet?.rowHeight ?? 34} onChange={(v) => set({ formx: { ...c.formx, sheet: { ...((c.formx?.sheet as object) ?? {}), rowHeight: Number(v) || 34 } } })} />
            </Row>
            <Row label="Pinned columns">
              <Text type="number" value={(c.formx as { sheet?: { pinColumns?: number } } | undefined)?.sheet?.pinColumns ?? 0} onChange={(v) => set({ formx: { ...c.formx, sheet: { ...((c.formx?.sheet as object) ?? {}), pinColumns: Number(v) || 0 } } })} />
            </Row>
            <Check label="Show the Σ totals row" value={(c.formx as { sheet?: { totals?: boolean } } | undefined)?.sheet?.totals !== false} onChange={(v) => set({ formx: { ...c.formx, sheet: { ...((c.formx?.sheet as object) ?? {}), totals: v } } })} />
          </div>
        </Section>
      )}
      <Section title="Styling">
        <Row label="Custom CSS class" hint="Added to the component's outer element. Style it in Form settings → Custom CSS: that CSS applies only inside this form.">
          <Text value={c.customClass} mono onChange={(v) => set({ customClass: v })} />
        </Row>
      </Section>
    </>
  );
}

const PRESETS: Array<[string, number[]]> = [
  ['1', [12]],
  ['1 : 1', [6, 6]],
  ['1 : 1 : 1', [4, 4, 4]],
  ['1 : 1 : 1 : 1', [3, 3, 3, 3]],
  ['2 : 1', [8, 4]],
  ['1 : 2', [4, 8]],
  ['1 : 3', [3, 9]],
  ['3 : 1', [9, 3]],
  ['1 : 2 : 1', [3, 6, 3]],
];

function ColumnsEditor({ c, set }: Pick<TabProps, 'c' | 'set'>) {
  const cols = (c.columns ?? []) as Array<{ components?: ComponentSchema[]; width?: number; offset?: number; size?: string }>;
  const total = cols.reduce((s, x) => s + Number(x.width ?? 0) + Number(x.offset ?? 0), 0);
  const setCols = (next: typeof cols) => set({ columns: next as never });
  const applyPreset = (widths: number[]) => {
    const next = widths.map((w, i) => ({ ...(cols[i] ?? { components: [] }), width: w, offset: 0, size: cols[0]?.size ?? 'md' }));
    // Components of removed columns move into the last remaining one.
    const extra = cols.slice(widths.length).flatMap((x) => x.components ?? []);
    next[next.length - 1] = { ...next[next.length - 1]!, components: [...(next[next.length - 1]!.components ?? []), ...extra] };
    setCols(next);
  };
  return (
    <Section title="Columns" hint="12-unit grid, like Bootstrap. Columns stack below the breakpoint chosen in “Stack on”.">
      <div className="vb-presets">
        {PRESETS.map(([label, widths]) => (
          <button key={label} type="button" className={`vb-preset${widths.join() === cols.map((x) => x.width).join() ? ' vb-preset-on' : ''}`} onClick={() => applyPreset(widths)} title={label}>
            {widths.map((w, i) => (
              <span key={i} style={{ flex: w }} />
            ))}
          </button>
        ))}
      </div>
      <div className="vb-colbar" aria-hidden="true">
        {cols.map((x, i) => (
          <span key={i} style={{ flex: Number(x.width ?? 1), marginLeft: `${(Number(x.offset ?? 0) / 12) * 100}%` }}>
            {i + 1}
          </span>
        ))}
      </div>
      {cols.map((x, i) => (
        <div key={i} className="vb-colrow">
          <b>Column {i + 1}</b>
          <label className="vb-inline-label">
            width
            <input type="range" min={1} max={12} value={Number(x.width ?? 6)} onChange={(e) => setCols(cols.map((y, j) => (j === i ? { ...y, width: Number(e.target.value) } : y)))} />
            <span className="vb-num">{Number(x.width ?? 6)}/12</span>
          </label>
          <label className="vb-inline-label">
            offset
            <input className="vb-input vb-tiny" type="number" min={0} max={11} value={Number(x.offset ?? 0)} onChange={(e) => setCols(cols.map((y, j) => (j === i ? { ...y, offset: Number(e.target.value) } : y)))} />
          </label>
          <button type="button" className="vb-icon-btn" aria-label={`Remove column ${i + 1}`} disabled={cols.length < 2} onClick={() => {
            const rest = cols.filter((_, j) => j !== i);
            const target = Math.max(0, i - 1);
            rest[target] = { ...rest[target]!, components: [...(rest[target]!.components ?? []), ...(x.components ?? [])] };
            setCols(rest);
          }}>
            ×
          </button>
        </div>
      ))}
      <div className="vb-inline">
        <button type="button" className="vb-link" onClick={() => setCols([...cols, { components: [], width: 3, offset: 0, size: cols[0]?.size ?? 'md' }])}>
          + Add column
        </button>
        <span className={`vb-muted${total > 12 ? ' vb-error' : ''}`}>{total}/12 used{total > 12 ? ' — columns will wrap' : ''}</span>
      </div>
      <Row label="Stack on (breakpoint)" hint="Columns sit side by side above this width and stack below it.">
        <Choice value={(cols[0]?.size as 'md') ?? 'md'} options={[['xs', 'Never stack'], ['sm', 'Phones (< 576px)'], ['md', 'Small tablets (< 768px)'], ['lg', 'Tablets (< 992px)'], ['xl', 'Small laptops (< 1200px)']]} onChange={(v) => setCols(cols.map((y) => ({ ...y, size: v })))} />
      </Row>
    </Section>
  );
}

/** A tab key that no other tab of this component uses: from the label ("Loss details" → "lossDetails"). */
export function uniqueTabKey(label: string, taken: string[]): string {
  const words = label.replace(/[^A-Za-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const base = words.map((w, i) => (i ? w.charAt(0).toUpperCase() + w.slice(1) : w.charAt(0).toLowerCase() + w.slice(1))).join('').replace(/^\d+/, '') || 'tab';
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}${n}`;
  return key;
}

function TabsEditor({ c, set }: Pick<TabProps, 'c' | 'set'>) {
  const tabs = (c.components ?? []) as unknown as Array<{ key: string; label: string; components?: ComponentSchema[] }>;
  const setTabs = (t: typeof tabs) => set({ components: t as unknown as ComponentSchema[] });
  const settings = ((c.formx as { tabs?: { navigation?: boolean; errorBadges?: boolean } } | undefined)?.tabs ?? {});
  const setSettings = (patch: Record<string, unknown>) => {
    const next: Record<string, unknown> = { ...settings, ...patch };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    const formx: Record<string, unknown> = { ...((c.formx as Record<string, unknown> | undefined) ?? {}), tabs: next };
    if (!Object.keys(next).length) delete formx.tabs;
    set({ formx: (Object.keys(formx).length ? formx : undefined) as never });
  };
  const keys = tabs.map((t) => t.key);
  const dupes = new Set(keys.filter((k, i) => keys.indexOf(k) !== i));
  const move = (i: number, d: -1 | 1) => {
    const next = [...tabs];
    [next[i], next[i + d]] = [next[i + d]!, next[i]!];
    setTabs(next);
  };
  return (
    <Section title="Tabs" hint="Each tab holds its own fields. On the canvas, click a tab to work in it; drag a field onto a tab's title to move it there.">
      {tabs.map((t, i) => {
        const count = (t.components ?? []).length;
        return (
          <div key={i} className="vb-te-row vb-te-tab">
            <Text value={t.label} placeholder="Label" onChange={(v) => setTabs(tabs.map((x, j) => (j === i ? { ...x, label: v } : x)))} />
            <Text value={t.key} placeholder="key" mono onChange={(v) => setTabs(tabs.map((x, j) => (j === i ? { ...x, key: v } : x)))} />
            <span className="vb-muted vb-te-count">{count} {count === 1 ? 'field' : 'fields'}</span>
            <button type="button" className="vb-icon-btn" aria-label={`Move tab ${t.label} up`} title="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
              <IconArrowUp />
            </button>
            <button type="button" className="vb-icon-btn" aria-label={`Move tab ${t.label} down`} title="Move down" disabled={i === tabs.length - 1} onClick={() => move(i, 1)}>
              <IconArrowDown />
            </button>
            <button
              type="button"
              className="vb-icon-btn"
              aria-label={`Remove tab ${t.label}`}
              title={count ? `Remove the tab and its ${count} ${count === 1 ? 'field' : 'fields'}` : 'Remove the tab'}
              disabled={tabs.length < 2}
              onClick={() => (!count || globalThis.confirm?.(`Remove the tab "${t.label}" and the ${count} ${count === 1 ? 'field' : 'fields'} in it?`) !== false) && setTabs(tabs.filter((_, j) => j !== i))}
            >
              <IconTrash />
            </button>
          </div>
        );
      })}
      {dupes.size > 0 && (
        <p className="vb-error" role="alert">
          Two tabs use the key {[...dupes].join(', ')}. Each tab needs its own key.{' '}
          <button type="button" className="vb-link" onClick={() => setTabs(tabs.map((t, i) => (keys.indexOf(t.key) === i ? t : { ...t, key: uniqueTabKey(t.label || t.key, keys) })))}>
            Fix keys
          </button>
        </p>
      )}
      <button
        type="button"
        className="vb-link"
        onClick={() => {
          const label = `Tab ${tabs.length + 1}`;
          setTabs([...tabs, { key: uniqueTabKey(label, keys), label, components: [] }]);
        }}
      >
        + Add tab
      </button>
      <Check label="Vertical tabs" value={c.verticalLayout} onChange={(v) => set({ verticalLayout: v })} />
      <Check label="Previous / Next buttons under each tab" value={settings.navigation} onChange={(v) => setSettings({ navigation: v || undefined })} hint="Lets people go through the tabs in order, like steps." />
      <Check label="Show the number of errors on each tab" value={settings.errorBadges !== false} onChange={(v) => setSettings({ errorBadges: v ? undefined : false })} />
    </Section>
  );
}

function TableEditor({ c, set }: Pick<TabProps, 'c' | 'set'>) {
  const rows = (c.rows ?? []) as Array<Array<{ components?: ComponentSchema[] }>>;
  const nRows = rows.length;
  const nCols = rows[0]?.length ?? 0;
  const resize = (r: number, k: number) => set({ rows: Array.from({ length: r }, (_, i) => Array.from({ length: k }, (_, j) => rows[i]?.[j] ?? { components: [] })) as never, numRows: r, numCols: k });
  return (
    <Section title="Table">
      <div className="vb-grid2">
        <Row label="Rows">
          <Text type="number" value={nRows} onChange={(v) => resize(Math.max(1, Number(v) || 1), nCols)} />
        </Row>
        <Row label="Columns">
          <Text type="number" value={nCols} onChange={(v) => resize(nRows, Math.max(1, Number(v) || 1))} />
        </Row>
      </div>
      <div className="vb-inline">
        <Check label="Striped" value={c.striped} onChange={(v) => set({ striped: v })} />
        <Check label="Bordered" value={c.bordered} onChange={(v) => set({ bordered: v })} />
        <Check label="Hover" value={c.hover} onChange={(v) => set({ hover: v })} />
        <Check label="Condensed" value={c.condensed} onChange={(v) => set({ condensed: v })} />
      </div>
    </Section>
  );
}

// ------------------------------------------------------------------ JSON Logic editors

function FieldPicker({ value, fields, onChange }: { value: string; fields: FieldRef[]; onChange: (v: string) => void }) {
  const known = fields.some((f) => f.ref === value);
  return (
    <select className="vb-input vb-field" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Field">
      <option value="">Choose a field…</option>
      {!known && value && <option value={value}>{value}</option>}
      {fields.map((f) => (
        <option key={f.ref} value={f.ref}>
          {f.label} — {f.ref}
        </option>
      ))}
    </select>
  );
}

export function CondGroupEditor({ group, fields, onChange }: { group: CondGroup; fields: FieldRef[]; onChange: (g: CondGroup) => void }) {
  const setRule = (i: number, r: Partial<CondRule>) => onChange({ ...group, rules: group.rules.map((x, j) => (j === i ? { ...x, ...r } : x)) });
  return (
    <div className="vb-cond">
      {group.rules.map((r, i) => {
        const needs = COND_OPS.find((o) => o.op === r.op)?.needsValue !== false;
        return (
          <div key={i} className="vb-cond-rule">
            <span className="vb-cond-join">
              {i === 0 ? (
                'When'
              ) : (
                <select className="vb-input vb-join" value={group.join} aria-label="Join" onChange={(e) => onChange({ ...group, join: e.target.value as 'and' | 'or' })}>
                  <option value="and">and</option>
                  <option value="or">or</option>
                </select>
              )}
            </span>
            <FieldPicker value={r.field} fields={fields} onChange={(v) => setRule(i, { field: v })} />
            <select className="vb-input vb-op" value={r.op} aria-label="Comparison" onChange={(e) => setRule(i, { op: e.target.value as CondRule['op'] })}>
              {COND_OPS.map((o) => (
                <option key={o.op} value={o.op}>
                  {o.label}
                </option>
              ))}
            </select>
            {needs ? <input className="vb-input vb-val" value={r.value} placeholder={r.op === 'in' ? 'a, b, c' : 'value'} aria-label="Value" onChange={(e) => setRule(i, { value: e.target.value })} /> : <span />}
            <button type="button" className="vb-icon-btn" aria-label="Remove condition" onClick={() => onChange({ ...group, rules: group.rules.filter((_, j) => j !== i) })}>
              ×
            </button>
          </div>
        );
      })}
      <button type="button" className="vb-link" onClick={() => onChange({ ...group, rules: [...group.rules, { field: fields[0]?.ref ?? '', op: '==', value: '' }] })}>
        + Add condition
      </button>
    </div>
  );
}

export function FormulaEditor({ f, fields, onChange, depth = 0 }: { f: Formula; fields: FieldRef[]; onChange: (f: Formula) => void; depth?: number }) {
  const grids = fields.filter((x) => x.label.endsWith('(all rows)'));
  const kindSelect = (
    <select className="vb-input vb-kind" value={f.k} onChange={(e) => onChange(blank(e.target.value as Formula['k'], fields[0]?.ref ?? ''))} aria-label="Block type">
      {FORMULA_KINDS.map((k) => (
        <option key={k.k} value={k.k}>
          {k.label}
          {k.formxOnly ? ' (FormX)' : ''}
        </option>
      ))}
    </select>
  );
  let body: ReactNode = null;
  switch (f.k) {
    case 'field':
      body = <FieldPicker value={f.ref} fields={fields} onChange={(ref) => onChange({ ...f, ref })} />;
      break;
    case 'number':
      body = <input className="vb-input vb-val" type="number" aria-label="Number" value={f.value} onChange={(e) => onChange({ ...f, value: Number(e.target.value) })} />;
      break;
    case 'text':
      body = <input className="vb-input vb-val" aria-label="Text" value={f.value} onChange={(e) => onChange({ ...f, value: e.target.value })} />;
      break;
    case 'op':
      body = (
        <div className="vb-formula-args">
          <select className="vb-input vb-op" value={f.op} onChange={(e) => onChange({ ...f, op: e.target.value as typeof f.op })} aria-label="Operator">
            {(['+', '-', '*', '/', 'min', 'max'] as const).map((o) => (
              <option key={o} value={o}>
                {{ '+': 'add +', '-': 'subtract −', '*': 'multiply ×', '/': 'divide ÷', min: 'smallest of', max: 'largest of' }[o]}
              </option>
            ))}
          </select>
          {f.args.map((a, i) => (
            <div key={i} className="vb-formula-arg">
              <FormulaEditor f={a} fields={fields} depth={depth + 1} onChange={(x) => onChange({ ...f, args: f.args.map((y, j) => (j === i ? x : y)) })} />
              {f.args.length > 2 && (
                <button type="button" className="vb-icon-btn" aria-label="Remove operand" onClick={() => onChange({ ...f, args: f.args.filter((_, j) => j !== i) })}>
                  ×
                </button>
              )}
            </div>
          ))}
          <button type="button" className="vb-link" onClick={() => onChange({ ...f, args: [...f.args, { k: 'number', value: 0 }] })}>
            + operand
          </button>
        </div>
      );
      break;
    case 'round':
      body = (
        <div className="vb-formula-args">
          <FormulaEditor f={f.arg} fields={fields} depth={depth + 1} onChange={(arg) => onChange({ ...f, arg })} />
          <label className="vb-inline-label">
            to <input className="vb-input vb-tiny" type="number" min={0} max={10} value={f.places} onChange={(e) => onChange({ ...f, places: Number(e.target.value) })} /> decimals
          </label>
        </div>
      );
      break;
    case 'sum':
      body = (
        <div className="vb-inline">
          <select className="vb-input" value={f.grid} onChange={(e) => onChange({ ...f, grid: e.target.value })} aria-label="Grid">
            <option value="">Grid…</option>
            {grids.map((g) => (
              <option key={g.ref} value={g.ref}>
                {g.label}
              </option>
            ))}
          </select>
          <input className="vb-input vb-val" placeholder="column key" value={f.col} onChange={(e) => onChange({ ...f, col: e.target.value })} aria-label="Column key" />
        </div>
      );
      break;
    case 'if':
      body = (
        <div className="vb-formula-args">
          <CondGroupEditor group={f.cond} fields={fields} onChange={(cond) => onChange({ ...f, cond })} />
          <div className="vb-formula-arg">
            <span className="vb-kw">then</span>
            <FormulaEditor f={f.then} fields={fields} depth={depth + 1} onChange={(t) => onChange({ ...f, then: t })} />
          </div>
          <div className="vb-formula-arg">
            <span className="vb-kw">else</span>
            <FormulaEditor f={f.else} fields={fields} depth={depth + 1} onChange={(x) => onChange({ ...f, else: x })} />
          </div>
        </div>
      );
      break;
  }
  return (
    <div className={`vb-formula vb-depth-${Math.min(depth, 3)}`}>
      {kindSelect}
      {body}
    </div>
  );
}

/** Raw JSON: edits a local draft and applies it only when it parses. */
export function RawJson({ value, onChange, rows = 8 }: { value: unknown; onChange: (v: unknown) => void; rows?: number }) {
  const [draft, setDraft] = useState(() => JSON.stringify(value ?? null, null, 2));
  const [error, setError] = useState('');
  return (
    <>
      <textarea
        className="vb-input vb-mono vb-code"
        rows={rows}
        spellCheck={false}
        value={draft}
        aria-label="JSON"
        onChange={(e) => {
          setDraft(e.target.value);
          try {
            onChange(JSON.parse(e.target.value));
            setError('');
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          }
        }}
      />
      {error && <div className="vb-error">JSON: {error}</div>}
    </>
  );
}

/** Generated JSON Logic, what it reads, and its result on the sample data right now. */
export function Explain({ logic, ctx, returns }: { logic: unknown; ctx: TabContext; returns: 'value' | 'show' | 'result' | 'valid' }) {
  const labelOf = (r: string) => ctx.fields.find((f) => f.ref === r)?.label ?? r;
  let result: string;
  try {
    const v = ctx.engine ? ctx.engine.evaluate(logic, ctx.evalPath || undefined, returns) : undefined;
    result = v === undefined ? 'undefined' : JSON.stringify(v);
  } catch (e) {
    result = `error: ${e instanceof Error ? e.message : String(e)}`;
  }
  const reads = typeof logic === 'string' ? [] : [...varsOf(logic)];
  return (
    <div className="vb-explain">
      <div className="vb-explain-row">
        <span className="vb-explain-k">Reads as</span>
        <span>{typeof logic === 'string' ? 'JavaScript' : read(logic, labelOf)}</span>
      </div>
      {typeof logic !== 'string' && (
        <div className="vb-explain-row">
          <span className="vb-explain-k">Depends on</span>
          <span>{reads.length ? reads.map((r) => <code key={r}>{r}</code>) : 'nothing (constant)'}</span>
        </div>
      )}
      <div className="vb-explain-row">
        <span className="vb-explain-k">With sample data</span>
        <b className="vb-result">{result}</b>
        {ctx.evalPath.includes('[0]') && <span className="vb-muted"> (row 1)</span>}
      </div>
      {typeof logic !== 'string' && (
        <details className="vb-json-details" open>
          <summary>JSON Logic stored in the form</summary>
          <pre className="vb-pre">{JSON.stringify(logic, null, 2)}</pre>
        </details>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Conditional

type CondMode = 'always' | 'builder' | 'json' | 'js';

function conditionalState(c: ComponentSchema): { mode: CondMode; show: boolean; group: CondGroup | null; logic: unknown } {
  if (c.customConditional) return { mode: 'js', show: true, group: null, logic: null };
  const cond = c.conditional as { json?: unknown; when?: string; eq?: unknown; show?: unknown } | undefined;
  if (cond?.json) {
    let logic = cond.json;
    let show = true;
    const neg = logic && typeof logic === 'object' && !Array.isArray(logic) ? (logic as { '!'?: unknown[] })['!'] : undefined;
    if (Array.isArray(neg) && neg[0] && typeof neg[0] === 'object' && !('var' in (neg[0] as object))) {
      logic = neg[0];
      show = false;
    }
    const group = logicToGroup(logic);
    return { mode: group ? 'builder' : 'json', show, group, logic: cond.json };
  }
  if (cond?.when) return { mode: 'builder', show: String(cond.show) !== 'false', group: { join: 'and', rules: [{ field: `data.${cond.when}`, op: '==', value: String(cond.eq ?? '') }] }, logic: null };
  return { mode: 'always', show: true, group: null, logic: null };
}

/** A condition the rule builder can show: a rule group, possibly wrapped in "!" for "hide when". */
function condVisual(l: unknown): boolean {
  const neg = l && typeof l === 'object' && !Array.isArray(l) ? (l as { '!'?: unknown[] })['!'] : undefined;
  const inner = Array.isArray(neg) && neg[0] && typeof neg[0] === 'object' && !('var' in (neg[0] as object)) ? neg[0] : l;
  return !!logicToGroup(inner);
}

export function ConditionalTab({ c, set, ctx }: TabProps) {
  const st = conditionalState(c);
  const legacy = !!(c.conditional as { when?: string } | undefined)?.when;
  const save = (group: CondGroup, show: boolean) => {
    const logic = groupToLogic(group);
    set({ conditional: { json: show ? logic : { '!': [logic] } } as never, customConditional: '' });
  };
  // One value for the mode switch: customConditional (JS), conditional.json, or the legacy shape as a group.
  const current: unknown = c.customConditional || (c.conditional as { json?: unknown } | undefined)?.json || (st.group ? groupToLogic(st.group) : '');
  const [chosen, setMode] = useExprMode(
    current,
    (v) => (typeof v === 'string' ? set({ conditional: {} as never, customConditional: v }) : set({ conditional: { json: v } as never, customConditional: '' })),
    () => groupToLogic({ join: 'and', rules: [{ field: ctx.fields[0]?.ref ?? '', op: '==', value: '' }] }),
    'show = true;',
    condVisual,
  );
  const mode: CondMode = chosen === 'none' ? 'always' : chosen === 'builder' && !st.group ? 'json' : chosen;
  return (
    <>
      <ModeSwitch
        value={mode}
        options={[
          ['always', 'Always shown'],
          ['builder', 'Rule builder'],
          ['json', 'JSON Logic'],
          ['js', 'JavaScript'],
        ]}
        onChange={(m) => setMode(m === 'always' ? 'none' : (m as ExprMode))}
      />
      {mode === 'builder' && st.group && (
        <>
          <div className="vb-inline">
            <select className="vb-input vb-showhide" aria-label="Show or hide" value={st.show ? 'show' : 'hide'} onChange={(e) => save(st.group!, e.target.value === 'show')}>
              <option value="show">Show this component</option>
              <option value="hide">Hide this component</option>
            </select>
            {legacy && <span className="vb-badge vb-badge-warn">Legacy when / eq — saved as JSON Logic on edit</span>}
          </div>
          <CondGroupEditor group={st.group} fields={ctx.fields} onChange={(g) => save(g, st.show)} />
          <Explain logic={(c.conditional as { json?: unknown })?.json ?? groupToLogic(st.group)} ctx={ctx} returns="show" />
          {!st.show && <p className="vb-hint">Stored as <code>{'{ "!": [ … ] }'}</code>: Form.io's conditional JSON returns <i>show</i>.</p>}
        </>
      )}
      {mode === 'json' && (
        <>
          <RawJson value={(c.conditional as { json?: unknown })?.json} onChange={(v) => set({ conditional: { json: v } as never })} />
          <Explain logic={(c.conditional as { json?: unknown })?.json} ctx={ctx} returns="show" />
        </>
      )}
      {mode === 'js' && (
        <>
          <textarea className="vb-input vb-mono vb-code" rows={6} spellCheck={false} value={String(c.customConditional ?? '')} onChange={(e) => set({ customConditional: e.target.value })} />
          <ScriptHelp returns="show" />
        </>
      )}
      <p className="vb-hint">Hidden components clear their value unless “Clear the value when hidden” is off (Data tab).</p>
    </>
  );
}

// ------------------------------------------------------------------ Calculated value

type ExprMode = 'none' | 'builder' | 'json' | 'js';

/**
 * The mode switch for an expression slot (calculated value, condition). The chosen mode is
 * kept as state (the stored value alone cannot tell "JSON Logic" from "formula builder"),
 * switching never loses what was written (each mode's last value is kept), and anything
 * that cannot convert is explained in a toast.
 */
function useExprMode(value: unknown, write: (v: unknown) => void, blankLogic: () => unknown, blankJs: string, canShow: (l: unknown) => boolean = (l) => !!(logicToFormula(l) || logicToGroup(l))) {
  const notify = useToast();
  const initial: ExprMode = !value ? 'none' : typeof value === 'string' ? 'js' : canShow(value) ? 'builder' : 'json';
  const [mode, setMode] = useState<ExprMode>(initial);
  const [kept, setKept] = useState<{ js?: string; logic?: unknown }>({});
  const isJs = typeof value === 'string' && value !== '';
  const isLogic = !!value && typeof value === 'object';
  const change = (next: ExprMode) => {
    if (next === mode) return;
    const keep = { ...kept, ...(isJs ? { js: value as string } : {}), ...(isLogic ? { logic: value } : {}) };
    setKept(keep);
    if (next === 'none') {
      write('');
      setMode('none');
      notify('Cleared. Your previous rule is kept until you close the editor: pick its mode again to restore it.');
      return;
    }
    if (next === 'js') {
      if (isLogic) notify('JSON Logic is not converted to JavaScript. Your JSON Logic is kept: switch back to restore it.');
      write(keep.js ?? blankJs);
      setMode('js');
      return;
    }
    // builder or json
    const logic = isLogic ? value : (keep.logic ?? blankLogic());
    if (isJs) notify(keep.logic !== undefined ? 'Your earlier JSON Logic was restored. The JavaScript is kept: switch back to JavaScript to restore it.' : 'JavaScript cannot be turned into JSON Logic automatically, so a new rule was started. Your JavaScript is kept: switch back to JavaScript to restore it.', keep.logic !== undefined ? 'info' : 'warn');
    if (next === 'builder') {
      const why = unsupportedReason(logic);
      if (!canShow(logic)) {
        notify(`The visual builder cannot show this rule because it uses ${why ?? 'a shape the builder does not edit'}. It stays in the JSON Logic editor.`, 'warn');
        write(logic);
        setMode('json');
        return;
      }
    }
    write(logic);
    setMode(next);
  };
  return [mode, change] as const;
}

export function CalculationTab({ c, set, ctx }: TabProps) {
  const cv = c.calculateValue as unknown;
  const first = ctx.fields[0]?.ref ?? 'data.x';
  const [chosen, setMode] = useExprMode(cv, (v) => set({ calculateValue: v as never }), () => formulaToLogic(blank('op', first)), `value = ${first} * 1;`);
  const formula = cv && typeof cv === 'object' ? logicToFormula(cv) : null;
  // A JSON edit can make the rule something the builder cannot show: fall back to JSON.
  const mode = chosen === 'builder' && !formula ? 'json' : chosen;
  return (
    <>
      <ModeSwitch
        value={mode}
        options={[
          ['none', 'None'],
          ['builder', 'Formula builder'],
          ['json', 'JSON Logic'],
          ['js', 'JavaScript'],
        ]}
        onChange={(m) => setMode(m as ExprMode)}
      />
      {mode === 'builder' && formula && (
        <>
          <FormulaEditor f={formula} fields={ctx.fields} onChange={(f) => set({ calculateValue: formulaToLogic(f) as never })} />
          <Explain logic={cv} ctx={ctx} returns="value" />
        </>
      )}
      {mode === 'json' && (
        <>
          <RawJson value={cv} onChange={(v) => set({ calculateValue: v as never })} />
          <Explain logic={cv} ctx={ctx} returns="value" />
        </>
      )}
      {mode === 'js' && (
        <>
          <textarea className="vb-input vb-mono vb-code" rows={6} spellCheck={false} value={String(cv)} onChange={(e) => set({ calculateValue: e.target.value })} />
          <ScriptHelp returns="value" />
          <Explain logic={cv} ctx={ctx} returns="value" />
        </>
      )}
      {mode !== 'none' && (
        <>
          <Check label="Let users override the calculated value" value={c.allowCalculateOverride} onChange={(v) => set({ allowCalculateOverride: v })} />
          <p className="vb-hint">When it recalculates is set under “Redraw &amp; refresh” below.</p>
        </>
      )}
    </>
  );
}

/** Pick keys from the form (chips), plus “Any change” for Form.io's "data". */
function KeysPicker({ value, onChange, ctx, anyLabel }: { value: unknown; onChange: (v: string | string[]) => void; ctx: TabContext; anyLabel: string }) {
  const list = (Array.isArray(value) ? (value as string[]) : value ? [String(value)] : []).filter(Boolean);
  const save = (next: string[]) => onChange(next.length > 1 ? next : (next[0] ?? ''));
  const keys = [...new Set(ctx.fields.map((f) => f.ref.replace(/^(data|row)\./, '')))].filter((k) => !list.includes(k));
  const labelOf = (k: string) => (k === 'data' ? anyLabel : (ctx.fields.find((f) => f.ref.endsWith(`.${k}`))?.label ?? k));
  return (
    <div className="vb-keys">
      {list.map((k) => (
        <span key={k} className="vb-chip">
          {labelOf(k)} <code>{k}</code>
          <button type="button" aria-label={`Remove ${k}`} onClick={() => save(list.filter((x) => x !== k))}>
            ×
          </button>
        </span>
      ))}
      <select className="vb-input vb-keys-add" aria-label="Add a field" value="" onChange={(e) => e.target.value && save([...list, e.target.value])}>
        <option value="">+ Add…</option>
        {!list.includes('data') && <option value="data">{anyLabel} (data)</option>}
        {keys.map((k) => (
          <option key={k} value={k}>
            {labelOf(k)} — {k}
          </option>
        ))}
      </select>
    </div>
  );
}

/** redrawOn / refreshOn / clearOnRefresh / refreshOnChange (Form.io) for any component. */
function RedrawSection({ c, set, ctx }: TabProps) {
  const content = c.type === 'htmlelement' || c.type === 'content';
  return (
    <Section
      title="Redraw & refresh"
      hint={
        <>
          <b>Redraw on</b>: recalculate and re-render this component only when one of these fields changes (Form.io <code>redrawOn</code>; empty = whenever a field it reads changes).{' '}
          <b>Refresh on</b>: reload options / default and, if ticked, clear the value. Loops are stopped after 4 passes and reported.
        </>
      }
    >
      <Row label="Redraw on">
        <KeysPicker value={c.redrawOn} onChange={(v) => set({ redrawOn: v as never })} ctx={ctx} anyLabel="Any change in the form" />
      </Row>
      {!content && (
        <>
          <Row label="Refresh on">
            <KeysPicker value={c.refreshOn} onChange={(v) => set({ refreshOn: v as never })} ctx={ctx} anyLabel="Any change in the form" />
          </Row>
          <div className="vb-inline">
            <Check label="Clear the value on refresh" value={c.clearOnRefresh} onChange={(v) => set({ clearOnRefresh: v })} />
          </div>
        </>
      )}
      {content && <Check label="Re-render the content on every change (refreshOnChange)" value={c.refreshOnChange} onChange={(v) => set({ refreshOnChange: v })} />}
    </Section>
  );
}

// ------------------------------------------------------------------ Logic

const PROPS: Array<{ value: string; label: string; type: 'boolean' | 'string' }> = [
  { value: 'disabled', label: 'Disabled', type: 'boolean' },
  { value: 'hidden', label: 'Hidden', type: 'boolean' },
  { value: 'validate.required', label: 'Required', type: 'boolean' },
  { value: 'label', label: 'Label', type: 'string' },
  { value: 'title', label: 'Title', type: 'string' },
  { value: 'description', label: 'Description', type: 'string' },
  { value: 'placeholder', label: 'Placeholder', type: 'string' },
];

type Action = LogicRule['actions'][number];

export function LogicTab({ c, set, ctx }: TabProps) {
  const rules = (c.logic ?? []) as LogicRule[];
  const setRules = (r: LogicRule[]) => set({ logic: r });
  const setRule = (i: number, r: LogicRule) => setRules(rules.map((x, j) => (j === i ? r : x)));
  const first = ctx.fields[0]?.ref ?? '';
  return (
    <>
      <p className="vb-hint">When a trigger is true its actions apply; when it turns false the component returns to its saved settings.</p>
      {rules.map((rule, i) => (
        <RuleCard key={i} rule={rule} ctx={ctx} onChange={(r) => setRule(i, r)} onRemove={() => setRules(rules.filter((_, j) => j !== i))} />
      ))}
      <button
        type="button"
        className="vb-btn"
        onClick={() => setRules([...rules, { name: `Rule ${rules.length + 1}`, trigger: { type: 'json', json: groupToLogic({ join: 'and', rules: [{ field: first, op: '==', value: '' }] }) }, actions: [{ name: 'Disable', type: 'property', property: { label: 'Disabled', value: 'disabled', type: 'boolean' }, state: true }] }])}
      >
        + Add logic rule
      </button>
    </>
  );
}

/** One logic rule: trigger (rule builder / JSON Logic / JavaScript / event) and actions. */
function RuleCard({ rule, ctx, onChange, onRemove }: { rule: LogicRule; ctx: TabContext; onChange: (r: LogicRule) => void; onRemove: () => void }) {
  const notify = useToast();
  const t = rule.trigger ?? { type: 'json' };
  const legacySimple = t.type === 'simple' && (t.simple as { when?: string } | undefined)?.when;
  const legacyGroup: CondGroup | null = legacySimple ? { join: 'and', rules: [{ field: `data.${(t.simple as { when: string }).when}`, op: '==', value: String((t.simple as { eq?: unknown }).eq ?? '') }] } : null;
  const logic = t.type === 'json' ? t.json : legacyGroup ? groupToLogic(legacyGroup) : undefined;
  const group = t.type === 'json' ? logicToGroup(t.json) : legacyGroup;
  const [mode, setMode] = useState<'builder' | 'json' | 'js' | 'event'>(t.type === 'event' ? 'event' : t.type === 'javascript' ? 'js' : group ? 'builder' : 'json');
  const [kept, setKept] = useState<{ js?: string; logic?: unknown; event?: string }>({});
  const first = ctx.fields[0]?.ref ?? '';
  const setTrigger = (trigger: LogicRule['trigger']) => onChange({ ...rule, trigger });
  const change = (m: string) => {
    if (m === mode) return;
    const keep = { ...kept, ...(t.type === 'javascript' ? { js: t.javascript } : {}), ...(logic !== undefined ? { logic } : {}), ...(t.type === 'event' ? { event: t.event } : {}) };
    setKept(keep);
    if (m === 'event') {
      setTrigger({ type: 'event', event: keep.event ?? 'change' });
      return setMode('event');
    }
    if (m === 'js') {
      if (logic !== undefined) notify('JSON Logic is not converted to JavaScript. Your JSON Logic is kept: switch back to restore it.');
      setTrigger({ type: 'javascript', javascript: keep.js ?? 'result = true;' });
      return setMode('js');
    }
    if (t.type === 'javascript') notify(keep.logic !== undefined ? 'Your earlier JSON Logic trigger was restored. The JavaScript is kept: switch back to restore it.' : 'JavaScript cannot be turned into JSON Logic automatically, so a new rule was started. Your JavaScript is kept: switch back to restore it.', keep.logic !== undefined ? 'info' : 'warn');
    const next = keep.logic ?? groupToLogic({ join: 'and', rules: [{ field: first, op: '==', value: '' }] });
    if (m === 'builder' && !logicToGroup(next)) {
      notify(`The rule builder cannot show this trigger because it uses ${unsupportedReason(next) ?? 'a shape the builder does not edit'}. It stays in the JSON Logic editor.`, 'warn');
      setTrigger({ type: 'json', json: next });
      return setMode('json');
    }
    setTrigger({ type: 'json', json: next });
    setMode(m as 'builder' | 'json');
  };
  const shown = mode === 'builder' && !group ? 'json' : mode;
  return (
    <div className="vb-card">
      <div className="vb-inline">
        <input className="vb-input vb-grow" value={rule.name ?? ''} placeholder="Rule name" aria-label="Rule name" onChange={(e) => onChange({ ...rule, name: e.target.value })} />
        <button type="button" className="vb-icon-btn" aria-label={`Delete rule ${rule.name ?? ''}`} onClick={onRemove}>
          ×
        </button>
      </div>
      <div className="vb-section-title">Trigger</div>
      <ModeSwitch
        value={shown}
        options={[
          ['builder', 'Rule builder'],
          ['json', 'JSON Logic'],
          ['js', 'JavaScript'],
          ['event', 'Event'],
        ]}
        onChange={change}
      />
      {shown === 'builder' && group && (
        <>
          {legacySimple && <span className="vb-badge vb-badge-warn">Legacy simple trigger — saved as JSON Logic on edit</span>}
          <CondGroupEditor group={group} fields={ctx.fields} onChange={(g) => setTrigger({ type: 'json', json: groupToLogic(g) })} />
          <Explain logic={groupToLogic(group)} ctx={ctx} returns="result" />
        </>
      )}
      {shown === 'json' && (
        <>
          <RawJson value={logic ?? true} onChange={(v) => setTrigger({ type: 'json', json: v })} />
          <Explain logic={logic ?? true} ctx={ctx} returns="result" />
        </>
      )}
      {shown === 'js' && (
        <>
          <textarea className="vb-input vb-mono vb-code" rows={3} aria-label="Trigger JavaScript" value={String(t.javascript ?? '')} onChange={(e) => setTrigger({ ...t, type: 'javascript', javascript: e.target.value })} />
          <ScriptHelp returns="result" />
        </>
      )}
      {shown === 'event' && (
        <select className="vb-input" aria-label="Event" value={String(t.event ?? 'change')} onChange={(e) => setTrigger({ ...t, type: 'event', event: e.target.value })}>
          <option value="change">This component changes (user edit)</option>
          <option value="blur">This component loses focus</option>
        </select>
      )}
      <div className="vb-section-title">Actions</div>
      {(rule.actions ?? []).map((a, k) => (
        <ActionEditor key={k} a={a} fields={ctx.fields} onChange={(na) => onChange({ ...rule, actions: rule.actions.map((x, j) => (j === k ? na : x)) })} onRemove={() => onChange({ ...rule, actions: rule.actions.filter((_, j) => j !== k) })} />
      ))}
      <button type="button" className="vb-link" onClick={() => onChange({ ...rule, actions: [...(rule.actions ?? []), { name: 'Disable', type: 'property', property: { label: 'Disabled', value: 'disabled', type: 'boolean' }, state: true }] })}>
        + Add action
      </button>
    </div>
  );
}

function ActionEditor({ a, fields, onChange, onRemove }: { a: Action; fields: FieldRef[]; onChange: (a: Action) => void; onRemove: () => void }) {
  const prop = PROPS.find((p) => p.value === a.property?.value) ?? PROPS[0]!;
  const valueFormula = a.type === 'value' && a.value && typeof a.value === 'object' ? logicToFormula(a.value) : null;
  return (
    <div className="vb-action">
      <div className="vb-inline">
        <select
          className="vb-input vb-grow"
          value={a.type}
          aria-label="Action type"
          onChange={(e) => onChange(e.target.value === 'value' ? { name: 'Set value', type: 'value', value: formulaToLogic(blank('field', fields[0]?.ref ?? '')) as never } : { name: 'Set property', type: 'property', property: { label: 'Disabled', value: 'disabled', type: 'boolean' }, state: true })}
        >
          <option value="property">Set a property</option>
          <option value="value">Set the value</option>
        </select>
        <button type="button" className="vb-icon-btn" aria-label="Remove action" onClick={onRemove}>
          ×
        </button>
      </div>
      {a.type === 'property' && (
        <div className="vb-inline">
          <select
            className="vb-input vb-grow"
            value={prop.value}
            aria-label="Property"
            onChange={(e) => {
              const p = PROPS.find((x) => x.value === e.target.value)!;
              onChange({ ...a, property: { label: p.label, value: p.value, type: p.type }, ...(p.type === 'boolean' ? { state: true } : { text: '' }) });
            }}
          >
            {PROPS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          {prop.type === 'boolean' ? (
            <select className="vb-input" value={String(a.state === true || a.state === 'true')} aria-label="State" onChange={(e) => onChange({ ...a, state: e.target.value === 'true' })}>
              <option value="true">true</option>
              <option value="false">false</option>
            </select>
          ) : (
            <input className="vb-input vb-grow" value={String(a.text ?? '')} placeholder="New text ({{ data.x }} allowed)" aria-label="Text" onChange={(e) => onChange({ ...a, text: e.target.value })} />
          )}
        </div>
      )}
      {a.type === 'value' &&
        (valueFormula ? (
          <FormulaEditor f={valueFormula} fields={fields} onChange={(f) => onChange({ ...a, value: formulaToLogic(f) as never })} />
        ) : (
          <textarea className="vb-input vb-mono" rows={3} aria-label="Value JavaScript" value={typeof a.value === 'string' ? a.value : JSON.stringify(a.value)} onChange={(e) => onChange({ ...a, value: e.target.value })} />
        ))}
    </div>
  );
}

// ------------------------------------------------------------------ JSON


export function JsonTab({ c, onReplace }: { c: ComponentSchema; onReplace: (c: ComponentSchema) => void }) {
  const [draft, setDraft] = useState(() => JSON.stringify(c, null, 2));
  const [error, setError] = useState('');
  const [typing, setTyping] = useState(false);
  // Checked and applied once typing pauses, not on every keystroke.
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Leaving the tab before the pause ends still applies what was typed.
  const pending = useRef<string | null>(null);
  const applyRef = useRef<(t: string) => void>(() => undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (pending.current !== null) applyRef.current(pending.current);
    },
    [],
  );
  const apply = (text: string) => {
    pending.current = null;
    setTyping(false);
    try {
      const next = JSON.parse(text) as ComponentSchema;
      if (!next || typeof next !== 'object' || !next.type || !next.key) throw new Error('A component needs "type" and "key".');
      setError('');
      onReplace({ ...next, id: c.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  useEffect(() => {
    applyRef.current = apply;
  });
  return (
    <>
      <p className="vb-hint">The component exactly as stored in the form. Edit it here, or in the other tabs: both write the same JSON.</p>
      <textarea
        className="vb-input vb-mono vb-code vb-tall"
        spellCheck={false}
        value={draft}
        aria-label="Component JSON"
        onChange={(e) => {
          const text = e.target.value;
          setDraft(text);
          setTyping(true);
          pending.current = text;
          clearTimeout(timer.current);
          timer.current = setTimeout(() => apply(text), JSON_PAUSE_MS);
        }}
        onBlur={() => {
          if (!typing) return;
          clearTimeout(timer.current);
          apply(draft);
        }}
      />
      {typing ? <div className="vb-muted">Checking when you pause…</div> : error ? <div className="vb-error">{error}</div> : <div className="vb-muted">Valid JSON — applied to the draft when you pause typing.</div>}
    </>
  );
}
