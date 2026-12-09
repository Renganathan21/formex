import { lazy, Suspense, useState, type ChangeEvent, type ComponentType } from 'react';
import { maskOf, type ComponentSchema } from '@formx/forms-core';
import { MaskedInput } from './masked.js';
import { useField, useFormMode } from '../hooks.js';
import { defineComponent, type ComponentRenderProps } from '../registry.js';
import { Field, Html, useText } from '../render.js';
import { useFormContext } from '../context.js';
import type { RichTextProps, RichTextSettings } from './richtext.js';

// The rich text editor loads the first time a form shows one (forms prefetch it).
let richEditor: ComponentType<RichTextProps> | null = null;
const loadRich = () => import('./richtext.js').then((m) => (richEditor = m.RichText));
/** Loads the rich text editor ahead of time. */
export const preloadRichText = (): Promise<void> => loadRich().then(() => undefined);
const LazyRich = lazy(() => loadRich().then((c) => ({ default: c })));

const RICH_EDITORS = new Set(['quill', 'ckeditor', 'tiptap']);
/** Form.io editor "quill" / "ckeditor" (and "tiptap", wysiwyg settings, formx.richText.enabled): the rich text editor. */
export function isRichText(schema: ComponentSchema): boolean {
  if (schema.type !== 'textarea') return false;
  const ed = String(schema.editor ?? '');
  if (RICH_EDITORS.has(ed)) return true;
  if (ed === 'ace') return false;
  return !!schema.wysiwyg || (schema.formx as { richText?: { enabled?: boolean } } | undefined)?.richText?.enabled === true;
}

import { IconClose } from '../icons.js';
/** Applies Form.io text transforms: case and truncateMultipleSpaces. */
function transformText(schema: ComponentSchema, v: string): string {
  let out = v;
  if (schema.case === 'uppercase') out = out.toUpperCase();
  else if (schema.case === 'lowercase') out = out.toLowerCase();
  if (schema.truncateMultipleSpaces) out = out.replace(/\s{2,}/g, ' ');
  return out;
}

function useReadOnly(disabled: boolean): boolean {
  return useFormMode() === 'view' || disabled;
}

/** A list of single inputs with add / remove for `multiple: true` (Form.io multivalue). */
function MultiValue({ values, onChange, render, addLabel, readOnly }: {
  values: unknown[];
  onChange: (next: unknown[]) => void;
  render: (value: unknown, set: (v: unknown) => void, index: number) => React.ReactNode;
  addLabel: string;
  readOnly: boolean;
}) {
  const list = values.length ? values : [''];
  return (
    <div className="vf-multi">
      {list.map((v, i) => (
        <div className="vf-multi-row" key={i}>
          {render(v, (nv) => onChange(list.map((x, j) => (j === i ? nv : x))), i)}
          {!readOnly && list.length > 1 && (
            <button type="button" className="vf-btn vf-btn-remove" aria-label="Remove" onClick={() => onChange(list.filter((_, j) => j !== i))}>
              <IconClose />
            </button>
          )}
        </div>
      ))}
      {!readOnly && (
        <button type="button" className="vf-btn vf-btn-add" onClick={() => onChange([...list, ''])}>
          {addLabel}
        </button>
      )}
    </div>
  );
}

function TextLike({ node, state, inputType }: ComponentRenderProps & { inputType: string }) {
  const field = useField(node);
  const schema = state.schema;
  const readOnly = useReadOnly(state.disabled);
  const placeholder = useText(schema.placeholder, node);
  const addLabel = useText(schema.addAnother || 'Add Another', node);
  const type = inputType === 'textfield' ? String(schema.inputType ?? 'text') : inputType;
  const onBlur = () => field.touch();
  // Input masks (Form.io inputMask / allowMultipleMasks, formx.mask): formatted as typed.
  const masks = schema.allowMultipleMasks && Array.isArray(schema.inputMasks) ? (schema.inputMasks as Array<{ label: string; mask: string }>) : null;
  const input = (value: unknown, set: (v: unknown) => void, ids: { inputId?: string; describedBy?: string | undefined; invalid?: boolean }) => {
    if (masks?.length) {
      // The value is { value, maskName } (Form.io), the user picks which mask applies.
      const v = (value && typeof value === 'object' ? value : { value: value ?? '', maskName: masks[0]!.label }) as { value?: unknown; maskName?: string };
      const name = v.maskName ?? masks[0]!.label;
      const mask = maskOf(schema, name)!;
      return (
        <div className="vf-masks">
          <select className="vf-input vf-mask-pick" aria-label="Format" value={name} disabled={readOnly} onChange={(e) => set({ value: '', maskName: e.target.value })}>
            {masks.map((m) => (
              <option key={m.label} value={m.label}>
                {m.label}
              </option>
            ))}
          </select>
          <MaskedInput id={ids.inputId} className="vf-input form-control" mask={mask} value={v.value} onValue={(nv) => set({ value: nv, maskName: name })} placeholder={placeholder} disabled={readOnly} readOnly={readOnly} aria-invalid={ids.invalid || undefined} aria-describedby={ids.describedBy} onBlur={onBlur} />
        </div>
      );
    }
    const mask = maskOf(schema);
    if (mask)
      return (
        <MaskedInput
          id={ids.inputId}
          className="vf-input form-control"
          mask={mask}
          value={value}
          onValue={set}
          placeholder={placeholder}
          disabled={readOnly}
          readOnly={readOnly}
          autoFocus={!!schema.autofocus}
          aria-invalid={ids.invalid || undefined}
          aria-describedby={ids.describedBy}
          onBlur={onBlur}
          {...((schema.attributes as Record<string, string>) ?? {})}
        />
      );
    return (
    <input
      id={ids.inputId}
      className="vf-input form-control"
      type={type}
      value={value === null || value === undefined ? '' : String(value)}
      placeholder={placeholder}
      disabled={readOnly}
      readOnly={readOnly}
      spellCheck={schema.spellcheck !== false}
      autoFocus={!!schema.autofocus}
      aria-invalid={ids.invalid || undefined}
      aria-describedby={ids.describedBy}
      maxLength={schema.validate?.maxLength ? Number(schema.validate.maxLength) : undefined}
      onChange={(e: ChangeEvent<HTMLInputElement>) => set(transformText(schema, e.target.value))}
      onBlur={onBlur}
      {...((schema.attributes as Record<string, string>) ?? {})}
    />
    );
  };
  return (
    <Field node={node} state={state}>
      {(ids) =>
        schema.multiple ? (
          <MultiValue values={Array.isArray(state.value) ? state.value : []} onChange={field.setValue} readOnly={readOnly} addLabel={addLabel} render={(v, set) => input(v, set, {})} />
        ) : (
          input(state.value, field.setValue, ids)
        )
      }
    </Field>
  );
}

function TextArea({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const schema = state.schema;
  const readOnly = useReadOnly(state.disabled);
  const placeholder = useText(schema.placeholder, node);
  const mode = useFormMode();
  const { options, translator } = useFormContext();
  const label = useText(schema.label, node);
  if (isRichText(schema)) {
    const html = typeof state.value === 'string' ? state.value : '';
    if (mode === 'view')
      return (
        <Field node={node} state={state}>
          {({ inputId }) => (
            <div id={inputId}>
              <Html html={html} className="vf-rt-content vf-rt-view" />
            </div>
          )}
        </Field>
      );
    const Rich = richEditor ?? LazyRich;
    const settings = ((schema.formx as { richText?: RichTextSettings } | undefined)?.richText ?? {}) as RichTextSettings;
    return (
      <Field node={node} state={state}>
        {({ inputId, describedBy, invalid }) => (
          <Suspense fallback={<div className="vf-loading" style={{ minHeight: 200 }} aria-busy="true" />}>
            <Rich
              value={html}
              onChange={(v) => field.setValue(v)}
              onBlur={() => field.touch()}
              settings={settings}
              placeholder={placeholder}
              readOnly={readOnly}
              inputId={inputId}
              describedBy={describedBy}
              invalid={invalid}
              label={label}
              uploadImage={options.uploadImage}
              t={translator.t}
            />
          </Suspense>
        )}
      </Field>
    );
  }
  const asJson = schema.as === 'json';
  const display = asJson && state.value && typeof state.value === 'object' ? JSON.stringify(state.value, null, 2) : (state.value ?? '');
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy, invalid }) => (
        <textarea
          id={inputId}
          className="vf-input vf-textarea form-control"
          rows={Number(schema.rows ?? 3)}
          value={String(display)}
          placeholder={placeholder}
          disabled={readOnly}
          readOnly={readOnly}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => {
            const text = transformText(schema, e.target.value);
            if (!asJson) return field.setValue(text);
            try {
              field.setValue(JSON.parse(text));
            } catch {
              field.setValue(text);
            }
          }}
          onBlur={() => field.touch()}
        />
      )}
    </Field>
  );
}

function parseNumber(text: string, schema: ComponentSchema): number | null | undefined {
  const delimiter = schema.delimiter ? ',' : '';
  const clean = delimiter ? text.split(delimiter).join('') : text;
  if (clean.trim() === '' || clean === '-') return null;
  const n = Number(clean);
  if (!Number.isFinite(n)) return undefined;
  if (schema.requireDecimal === false || schema.validate?.integer) return Math.trunc(n);
  return n;
}

function formatNumber(value: unknown, schema: ComponentSchema): string {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  const decimals = schema.decimalLimit !== undefined && schema.decimalLimit !== '' ? Number(schema.decimalLimit) : undefined;
  if (!schema.delimiter && decimals === undefined && !schema.requireDecimal) return String(n);
  return n.toLocaleString('en-US', {
    useGrouping: !!schema.delimiter,
    ...(decimals !== undefined ? { maximumFractionDigits: decimals } : {}),
    ...(schema.requireDecimal && decimals !== undefined ? { minimumFractionDigits: decimals } : {}),
  });
}

/**
 * Number and currency: shows the formatted value; while typing keeps the raw text so
 * partial input ("1.", "-") is not lost, and stores a number (Form.io data shape).
 */
function NumberInput({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const schema = state.schema;
  const readOnly = useReadOnly(state.disabled);
  const [draft, setDraft] = useState<string | null>(null);
  const placeholder = useText(schema.placeholder, node);
  const currency = node.type === 'currency' ? String(schema.currency ?? 'USD') : '';
  const value = draft ?? formatNumber(state.value, schema);
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy, invalid }) => (
        <div className={currency ? 'vf-input-group' : undefined}>
          {currency && <span className="vf-prefix">{currency}</span>}
          <input
            id={inputId}
            className="vf-input form-control"
            type="text"
            inputMode="decimal"
            value={value}
            placeholder={placeholder}
            disabled={readOnly}
            readOnly={readOnly}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            onChange={(e) => {
              setDraft(e.target.value);
              const n = parseNumber(e.target.value, schema);
              if (n !== undefined) field.setValue(n);
            }}
            onBlur={() => {
              setDraft(null);
              field.touch();
            }}
          />
        </div>
      )}
    </Field>
  );
}

const pad = (n: number | string, w = 2) => String(n).padStart(w, '0');

/** datetime: stores an ISO string; edits in local time (displayInTimezone "viewer"). */
function DateTime({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const schema = state.schema;
  const readOnly = useReadOnly(state.disabled);
  const enableTime = schema.enableTime !== false;
  const enableDate = schema.enableDate !== false;
  const type = enableDate && enableTime ? 'datetime-local' : enableDate ? 'date' : 'time';
  const d = typeof state.value === 'string' && state.value ? new Date(state.value) : null;
  const local =
    d && !Number.isNaN(d.getTime())
      ? type === 'date'
        ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
        : type === 'time'
          ? `${pad(d.getHours())}:${pad(d.getMinutes())}`
          : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
      : '';
  const picker = (schema.datePicker ?? {}) as { minDate?: string; maxDate?: string };
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy, invalid }) => (
        <input
          id={inputId}
          className="vf-input form-control"
          type={type}
          value={local}
          min={picker.minDate ?? undefined}
          max={picker.maxDate ?? undefined}
          disabled={readOnly}
          readOnly={readOnly}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => {
            const v = e.target.value;
            if (!v) return field.setValue('');
            const date = type === 'time' ? new Date(`1970-01-01T${v}`) : new Date(v);
            field.setValue(Number.isNaN(date.getTime()) ? '' : date.toISOString());
          }}
          onBlur={() => field.touch()}
        />
      )}
    </Field>
  );
}

/** time: "HH:mm:ss" (dataFormat default). */
function TimeInput({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const readOnly = useReadOnly(state.disabled);
  const v = typeof state.value === 'string' ? state.value.slice(0, 8) : '';
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy, invalid }) => (
        <input
          id={inputId}
          className="vf-input form-control"
          type="time"
          step={1}
          value={v}
          disabled={readOnly}
          readOnly={readOnly}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => field.setValue(e.target.value ? (e.target.value.length === 5 ? `${e.target.value}:00` : e.target.value) : '')}
          onBlur={() => field.touch()}
        />
      )}
    </Field>
  );
}

/** day: "MM/DD/YYYY" ("DD/MM/YYYY" with dayFirst), parts may be "00" when hidden or blank. */
function DayInput({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const schema = state.schema;
  const readOnly = useReadOnly(state.disabled);
  const dayFirst = !!schema.dayFirst;
  const fields = (schema.fields ?? {}) as Record<'day' | 'month' | 'year', { hide?: boolean; placeholder?: string }>;
  const parts = typeof state.value === 'string' && state.value ? state.value.split('/') : ['', '', ''];
  const [a, b, year] = parts;
  const month = dayFirst ? b : a;
  const day = dayFirst ? a : b;
  const set = (next: { day?: string; month?: string; year?: string }) => {
    const dd = pad(next.day ?? day ?? '00');
    const mm = pad(next.month ?? month ?? '00');
    const yy = String(next.year ?? year ?? '').padStart(4, '0');
    const allEmpty = [dd, mm].every((x) => x === '00') && /^0+$/.test(yy);
    field.setValue(allEmpty ? '' : dayFirst ? `${dd}/${mm}/${yy}` : `${mm}/${dd}/${yy}`);
  };
  const part = (name: 'day' | 'month' | 'year', value: string | undefined, max: number) =>
    fields[name]?.hide ? null : (
      <input
        aria-label={name}
        className="vf-input vf-day-part form-control"
        inputMode="numeric"
        value={value && !/^0+$/.test(value) ? String(Number(value)) : ''}
        placeholder={fields[name]?.placeholder ?? name}
        disabled={readOnly}
        readOnly={readOnly}
        maxLength={name === 'year' ? 4 : 2}
        onChange={(e) => {
          const n = e.target.value.replace(/\D/g, '');
          if (name !== 'year' && Number(n) > max) return;
          set({ [name]: n });
        }}
        onBlur={() => field.touch()}
      />
    );
  return (
    <Field node={node} state={state}>
      {({ inputId }) => (
        <div className="vf-day" id={inputId}>
          {dayFirst ? part('day', day, 31) : part('month', month, 12)}
          {dayFirst ? part('month', month, 12) : part('day', day, 31)}
          {part('year', year, 9999)}
        </div>
      )}
    </Field>
  );
}

/** tags: stored as a delimited string (delimeter, sic) or an array (storeas: "array"). */
function TagsInput({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const schema = state.schema;
  const readOnly = useReadOnly(state.disabled);
  const delimiter = String(schema.delimeter ?? ',');
  const asArray = schema.storeas === 'array';
  const tags = Array.isArray(state.value) ? (state.value as string[]) : typeof state.value === 'string' && state.value ? state.value.split(delimiter) : [];
  const [text, setText] = useState('');
  const store = (next: string[]) => field.setValue(asArray ? next : next.join(delimiter));
  const commit = () => {
    const t = text.trim();
    if (!t) return;
    if (schema.maxTags && tags.length >= Number(schema.maxTags)) return;
    store([...tags, t]);
    setText('');
  };
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy }) => (
        <div className="vf-tags">
          {tags.map((t, i) => (
            <span key={`${t}-${i}`} className="vf-tag">
              {t}
              {!readOnly && (
                <button type="button" aria-label={`Remove ${t}`} onClick={() => store(tags.filter((_, j) => j !== i))}>
                  <IconClose />
                </button>
              )}
            </span>
          ))}
          {!readOnly && (
            <input
              id={inputId}
              className="vf-input form-control"
              value={text}
              aria-describedby={describedBy}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === delimiter) {
                  e.preventDefault();
                  commit();
                }
              }}
              onBlur={() => {
                commit();
                field.touch();
              }}
            />
          )}
        </div>
      )}
    </Field>
  );
}

/** hidden: stores computed values, renders nothing (spec section 5). */
function Hidden() {
  return null;
}

export const inputComponents = [
  defineComponent({ type: 'textfield', render: (p: ComponentRenderProps) => <TextLike {...p} inputType="textfield" />, builder: { title: 'Text Field', group: 'basic', icon: 'terminal', weight: 0 } }),
  defineComponent({ type: 'password', render: (p: ComponentRenderProps) => <TextLike {...p} inputType="password" />, builder: { title: 'Password', group: 'basic', icon: 'asterisk', weight: 40 } }),
  defineComponent({ type: 'email', render: (p: ComponentRenderProps) => <TextLike {...p} inputType="email" />, builder: { title: 'Email', group: 'advanced', icon: 'at', weight: 10 } }),
  defineComponent({ type: 'url', render: (p: ComponentRenderProps) => <TextLike {...p} inputType="url" />, builder: { title: 'Url', group: 'advanced', icon: 'link', weight: 20 } }),
  defineComponent({ type: 'phoneNumber', render: (p: ComponentRenderProps) => <TextLike {...p} inputType="tel" />, builder: { title: 'Phone Number', group: 'advanced', icon: 'phone-square', weight: 30 } }),
  defineComponent({
    type: 'textarea',
    render: TextArea,
    builder: { title: 'Text Area', group: 'basic', icon: 'font', weight: 20 },
    // Rich text settings on the Display tab (Form.io's editor setting keeps its values).
    editForm: {
      add: {
        display: [
          {
            type: 'select', key: 'editor', label: 'Editor', input: true, widget: 'html5', dataSrc: 'values',
            data: { values: [{ label: 'Plain text', value: '' }, { label: 'Rich text (Word-like editor)', value: 'quill' }] },
          },
          {
            type: 'selectboxes', key: 'formx.richText.toolbar', label: 'Toolbar', input: true, inline: true,
            conditional: { json: { in: [{ var: 'data.editor' }, ['quill', 'ckeditor', 'tiptap']] } },
            description: 'None ticked: everything.',
            values: [
              { label: 'Undo / redo', value: 'history' }, { label: 'Headings', value: 'block' }, { label: 'Font and size', value: 'font' },
              { label: 'Bold, italic…', value: 'marks' }, { label: 'Sub / superscript', value: 'script' }, { label: 'Colours', value: 'color' },
              { label: 'Alignment', value: 'align' }, { label: 'Lists, quotes, code', value: 'lists' }, { label: 'Links, images, tables', value: 'insert' },
              { label: 'Table tools', value: 'table' }, { label: 'Clear formatting', value: 'clear' },
            ],
          },
          { type: 'number', key: 'formx.richText.minHeight', label: 'Editor height (px)', input: true, placeholder: '160', conditional: { json: { in: [{ var: 'data.editor' }, ['quill', 'ckeditor', 'tiptap']] } } },
          { type: 'checkbox', key: 'formx.richText.showCount', label: 'Show the word count', input: true, conditional: { json: { in: [{ var: 'data.editor' }, ['quill', 'ckeditor', 'tiptap']] } } },
          { type: 'checkbox', key: 'formx.richText.uploadImages', label: 'Allow image upload', input: true, defaultValue: true, conditional: { json: { in: [{ var: 'data.editor' }, ['quill', 'ckeditor', 'tiptap']] } } },
        ],
      },
    },
  }),
  defineComponent({ type: 'number', render: NumberInput, builder: { title: 'Number', group: 'basic', icon: 'hashtag', weight: 30 } }),
  defineComponent({ type: 'currency', render: NumberInput, builder: { title: 'Currency', group: 'advanced', icon: 'usd', weight: 70 } }),
  defineComponent({ type: 'datetime', render: DateTime, builder: { title: 'Date / Time', group: 'advanced', icon: 'calendar', weight: 40 } }),
  defineComponent({ type: 'time', render: TimeInput, builder: { title: 'Time', group: 'advanced', icon: 'clock-o', weight: 55 } }),
  defineComponent({ type: 'day', render: DayInput, builder: { title: 'Day', group: 'advanced', icon: 'calendar', weight: 50 } }),
  defineComponent({ type: 'tags', render: TagsInput, builder: { title: 'Tags', group: 'advanced', icon: 'tags', weight: 60 } }),
  defineComponent({ type: 'hidden', render: Hidden, builder: { title: 'Hidden', group: 'data', icon: 'user-secret', weight: 0 } }),
];
