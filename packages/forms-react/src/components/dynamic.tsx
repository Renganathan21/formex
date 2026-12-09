import { useField, useFormMode } from '../hooks.js';
import type { ComponentRenderProps } from '../registry.js';
import { Field, useInterpolated } from '../render.js';
import { useFormContext } from '../context.js';

/**
 * Dynamic field: one input whose kind comes from the data, so a question list (KYC, a survey, an
 * inspection checklist, product attributes) can mix text, numbers, yes/no, choices and dates.
 *
 *   formx.dynamic = { type: "{{ row.answerType }}", options: "{{ row.options }}" }
 *
 * type: text | textarea | number | yesno | select | multi | date | email (anything else: text).
 * options: a list of strings or { label, value } (for select and multi).
 */
export interface DynamicSettings {
  type?: string;
  options?: unknown;
  placeholder?: string;
}

type Opt = { label: string; value: unknown };
const asOptions = (v: unknown): Opt[] =>
  (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? v.split(',') : [])
    .map((o) => (o && typeof o === 'object' ? { label: String((o as Opt).label ?? (o as Opt).value), value: (o as Opt).value } : { label: String(o).trim(), value: typeof o === 'string' ? o.trim() : o }))
    .filter((o) => o.label !== '');

const KINDS = new Set(['text', 'textarea', 'number', 'yesno', 'select', 'multi', 'date', 'email']);
const ALIAS: Record<string, string> = { string: 'text', boolean: 'yesno', bool: 'yesno', checkbox: 'yesno', radio: 'select', choice: 'select', dropdown: 'select', list: 'multi', checkboxes: 'multi', multiselect: 'multi', integer: 'number', decimal: 'number', currency: 'number', datetime: 'date', paragraph: 'textarea' };

export function DynamicField({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const { engine } = useFormContext();
  const s = ((state.schema.formx as { dynamic?: DynamicSettings } | undefined)?.dynamic ?? {}) as DynamicSettings;
  const rawType = useInterpolated(String(s.type ?? 'text'), node.id).trim().toLowerCase();
  const kind = KINDS.has(rawType) ? rawType : (ALIAS[rawType] ?? 'text');
  // Options can be a template giving a list ({{ row.options }}), or "a, b, c".
  const optSrc = typeof s.options === 'string' ? s.options.trim() : '';
  const whole = /^\{\{([\s\S]+)\}\}$/.exec(optSrc);
  const optText = useInterpolated(whole ? '' : optSrc, node.id);
  const options = whole ? asOptions(engine.evaluate(`value = (${whole[1]!.trim()});`, node.id, 'value')) : Array.isArray(s.options) ? asOptions(s.options) : asOptions(optText);
  const readOnly = useFormMode() === 'view' || state.disabled;
  const v = state.value;
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy, invalid }) => {
        const common = { id: inputId, 'aria-describedby': describedBy, 'aria-invalid': invalid || undefined, disabled: readOnly, onBlur: () => field.touch() };
        switch (kind) {
          case 'yesno':
            return (
              <div role="radiogroup" {...common} className="vf-options vf-inline vf-dyn-yesno">
                {[
                  ['Yes', true],
                  ['No', false],
                ].map(([label, val]) => (
                  <label key={String(val)} className="vf-option form-check-label">
                    <input type="radio" name={inputId} checked={v === val || v === String(val)} disabled={readOnly} onChange={() => field.setValue(val)} /> {label as string}
                  </label>
                ))}
              </div>
            );
          case 'select':
            return (
              <select {...common} className="vf-input form-control" value={options.findIndex((o) => o.value === v)} onChange={(e) => field.setValue(Number(e.target.value) >= 0 ? options[Number(e.target.value)]!.value : '')}>
                <option value={-1}>{s.placeholder ?? ''}</option>
                {options.map((o, i) => (
                  <option key={i} value={i}>
                    {o.label}
                  </option>
                ))}
              </select>
            );
          case 'multi': {
            const list = Array.isArray(v) ? v : [];
            return (
              <div role="group" {...common} className="vf-options vf-inline">
                {options.map((o, i) => (
                  <label key={i} className="vf-option form-check-label">
                    <input type="checkbox" checked={list.includes(o.value)} disabled={readOnly} onChange={(e) => field.setValue(e.target.checked ? [...list, o.value] : list.filter((x) => x !== o.value))} /> {o.label}
                  </label>
                ))}
              </div>
            );
          }
          case 'textarea':
            return <textarea {...common} className="vf-input vf-textarea form-control" rows={2} value={v === undefined || v === null ? '' : String(v)} placeholder={s.placeholder} readOnly={readOnly} onChange={(e) => field.setValue(e.target.value)} />;
          case 'number':
            return (
              <input
                {...common}
                className="vf-input form-control"
                type="number"
                inputMode="decimal"
                value={typeof v === 'number' || (typeof v === 'string' && v !== '') ? String(v) : ''}
                placeholder={s.placeholder}
                readOnly={readOnly}
                onChange={(e) => field.setValue(e.target.value === '' ? null : Number(e.target.value))}
              />
            );
          default:
            return (
              <input
                {...common}
                className="vf-input form-control"
                type={kind === 'date' ? 'date' : kind === 'email' ? 'email' : 'text'}
                value={v === undefined || v === null ? '' : String(v)}
                placeholder={s.placeholder}
                readOnly={readOnly}
                onChange={(e) => field.setValue(e.target.value)}
              />
            );
        }
      }}
    </Field>
  );
}
