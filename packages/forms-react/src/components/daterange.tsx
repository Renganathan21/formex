import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react';
import type { ComponentSchema, FeatureDescriptor } from '@formx/forms-core';
import { IconCalendar, IconClose } from '../icons.js';
import type { DateRangePickerProps } from './daterange-picker.js';
import { useFormContext } from '../context.js';
import { useFeature } from '../features.js';
import { useField, useFormMode } from '../hooks.js';
import { defineComponent, type ComponentRenderProps } from '../registry.js';
import { Field, useInterpolated } from '../render.js';

/**
 * Date range: a start and an end date (or date and time), stored as one value
 * { "start": "2026-03-01", "end": "2026-03-31" } so rules, grids and APIs read it as a pair.
 *
 * Settings live under formx.dateRange: enableTime, minDate / maxDate (may be templates such as
 * "{{data.policyStart}}"), maxDays, startLabel / endLabel. Quick picks (Today, Last 7 days, This
 * month…) are a feature, on by default.
 */
export interface DateRangeValue {
  start: string;
  end: string;
}

export interface DateRangeSettings {
  enableTime?: boolean;
  minDate?: string;
  maxDate?: string;
  /** The longest range allowed, in days. */
  maxDays?: number;
  startLabel?: string;
  endLabel?: string;
  /** Months shown side by side (one on narrow screens). Default 2. */
  months?: 1 | 2;
  /** First day of the week: 1 Monday (default), 0 Sunday. */
  weekStart?: 0 | 1;
  /** Date display locale ("en-GB": 01 Mar 2026, "en-US": Mar 01, 2026). Default: the form language, else en-GB. */
  locale?: string;
}

export const settingsOf = (s: ComponentSchema): DateRangeSettings => (s.formx as { dateRange?: DateRangeSettings } | undefined)?.dateRange ?? {};

export const asRange = (v: unknown): DateRangeValue | null => {
  if (!v) return null;
  if (typeof v === 'string') {
    // ISO 8601 interval "2026-03-01/2026-03-31".
    const [start = '', end = ''] = v.split('/');
    return { start: start.trim(), end: end.trim() };
  }
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return { start: String(o.start ?? o.from ?? ''), end: String(o.end ?? o.to ?? '') };
  }
  return null;
};

const dayMs = 86_400_000;
export const dayOf = (s: string) => s.slice(0, 10);
const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** yyyy-mm-dd (or a date-time) as a local date, or null. */
export const parseDay = (v: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? '');
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
};
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const spanDays = (r: DateRangeValue) => Math.round((Date.parse(dayOf(r.end)) - Date.parse(dayOf(r.start))) / dayMs) + 1;

/** Quick picks, computed in local time. */
export const DATE_RANGE_PRESETS: Array<{ key: string; label: string; range: (today: Date) => [Date, Date] }> = [
  { key: 'today', label: 'Today', range: (t) => [t, t] },
  { key: 'yesterday', label: 'Yesterday', range: (t) => { const y = new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1); return [y, y]; } },
  { key: 'last7', label: 'Last 7 days', range: (t) => [new Date(t.getFullYear(), t.getMonth(), t.getDate() - 6), t] },
  { key: 'last30', label: 'Last 30 days', range: (t) => [new Date(t.getFullYear(), t.getMonth(), t.getDate() - 29), t] },
  { key: 'thisMonth', label: 'This month', range: (t) => [new Date(t.getFullYear(), t.getMonth(), 1), new Date(t.getFullYear(), t.getMonth() + 1, 0)] },
  { key: 'lastMonth', label: 'Last month', range: (t) => [new Date(t.getFullYear(), t.getMonth() - 1, 1), new Date(t.getFullYear(), t.getMonth(), 0)] },
  { key: 'thisYear', label: 'This year', range: (t) => [new Date(t.getFullYear(), 0, 1), new Date(t.getFullYear(), 11, 31)] },
];

export const DATE_RANGE_FEATURES: FeatureDescriptor[] = [
  { name: 'presets', label: 'Quick picks', description: 'A list of common ranges: Today, Last 7 days, This month, Last month, This year…' },
];

// The calendar popover loads the first time a picker opens (prefetched on hover / focus).
let picker: ComponentType<DateRangePickerProps> | null = null;
const loadPicker = () => import('./daterange-picker.js').then((m) => (picker = m.DateRangePicker));
const LazyPicker = lazy(() => loadPicker().then((c) => ({ default: c })));
/** Loads the date range calendar ahead of time (tests, or an app that always shows one). */
export const preloadDateRangePicker = (): Promise<void> => loadPicker().then(() => undefined);

/** "01/03/2026", "1-3-2026", "2026-03-01", optionally " 14:30": yyyy-mm-dd[Thh:mm] or null. */
function parseTyped(part: string, withTime: boolean): string | null {
  const t = part.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(t);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else {
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(t);
    if (!m) return null;
    [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  const day = iso(date);
  if (!withTime) return day;
  const hh = m[4] ? String(Math.min(Number(m[4]), 23)).padStart(2, '0') : null;
  return hh ? `${day}T${hh}:${m[5]}` : `${day}T00:00`;
}

function DateRange({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const { translator, options } = useFormContext();
  const mode = useFormMode();
  const presets = useFeature(node, 'presets');
  const s = settingsOf(state.schema);
  const minDate = useInterpolated(String(s.minDate ?? ''), node.id);
  const maxDate = useInterpolated(String(s.maxDate ?? ''), node.id);
  const value = asRange(state.value) ?? { start: '', end: '' };
  const readOnly = mode === 'view' || state.disabled;
  const withTime = !!s.enableTime;
  const locale = s.locale ?? (options.language && options.language !== 'en' ? options.language : 'en-GB');
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const label = String(state.schema.label ?? node.key);

  const fmt = new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' as const } : {}) });
  const show = (v: string) => {
    const d = parseDay(v);
    if (!d) return v;
    if (withTime && v.length > 10) {
      const [h = '0', mi = '0'] = v.slice(11, 16).split(':');
      d.setHours(Number(h), Number(mi));
    }
    return fmt.format(d);
  };
  const days = value.start && value.end ? spanDays(value) : 0;
  const shown = value.start || value.end ? `${show(value.start)} – ${show(value.end)}` : '';
  const set = (next: DateRangeValue) => field.setValue(next.start || next.end ? next : null);

  // Clicking outside closes the calendar.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as globalThis.Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const commitTyped = () => {
    if (text === null) return;
    const t = text.trim();
    setText(null);
    if (!t) return set({ start: '', end: '' });
    const parts = t.split(/\s+(?:-|–|to)\s+|\s*–\s*/i);
    const a = parseTyped(parts[0] ?? '', withTime);
    const b = parseTyped(parts[1] ?? parts[0] ?? '', withTime);
    if (a && b) set(a <= b ? { start: a, end: b } : { start: b, end: a });
  };

  if (mode === 'view') {
    return (
      <Field node={node} state={state}>
        {({ inputId }) => (
          <div id={inputId} className="vf-readonly-value">
            {shown}
          </div>
        )}
      </Field>
    );
  }
  const Picker = picker ?? LazyPicker;
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy, invalid }) => (
        <div className="vf-dr" ref={box} onPointerEnter={() => void loadPicker()}>
          <div className="vf-pick-box vf-dr-box" data-open={open || undefined}>
            <input
              id={inputId}
              className="vf-input vf-pick-input"
              role="combobox"
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              autoComplete="off"
              disabled={readOnly}
              placeholder={withTime ? 'dd/mm/yyyy hh:mm – dd/mm/yyyy hh:mm' : 'dd/mm/yyyy – dd/mm/yyyy'}
              value={text ?? shown}
              onFocus={() => void loadPicker()}
              onChange={(e) => setText(e.target.value)}
              onBlur={() => {
                commitTyped();
                field.touch();
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || (e.key === 'Enter' && text === null)) {
                  e.preventDefault();
                  setOpen(true);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  commitTyped();
                } else if (e.key === 'Escape') {
                  setText(null);
                  setOpen(false);
                }
              }}
            />
            {days > 0 && text === null && (
              <span className="vf-dr-days" aria-hidden="true">
                {days} {translator.t(days === 1 ? 'day' : 'days')}
              </span>
            )}
            {!readOnly && shown && (
              <button type="button" className="vf-pick-btn" aria-label={`${translator.t('Clear')} ${label}`} onClick={() => set({ start: '', end: '' })}>
                <IconClose />
              </button>
            )}
            {!readOnly && (
              <button type="button" className="vf-pick-btn" aria-label={translator.t(open ? 'Close calendar' : 'Open calendar')} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                <IconCalendar />
              </button>
            )}
          </div>
          {open && !readOnly && (
            <Suspense fallback={<div className="vf-dr-pop vf-loading" style={{ width: 300, height: 300 }} />}>
              <Picker
                value={value}
                enableTime={withTime}
                min={minDate ? dayOf(minDate) : undefined}
                max={maxDate ? dayOf(maxDate) : undefined}
                maxDays={s.maxDays ? Number(s.maxDays) : undefined}
                months={Number(s.months) === 1 ? 1 : 2}
                weekStart={String(s.weekStart) === '0' ? 0 : 1}
                presets={presets.enabled}
                locale={locale}
                t={translator.t}
                label={label}
                onApply={(v) => {
                  set(v);
                  setOpen(false);
                  box.current?.querySelector<HTMLInputElement>('input')?.focus();
                }}
                onCancel={() => {
                  setOpen(false);
                  box.current?.querySelector<HTMLInputElement>('input')?.focus();
                }}
              />
            </Suspense>
          )}
        </div>
      )}
    </Field>
  );
}

const rangeText = (v: unknown) => {
  const r = asRange(v);
  return r && (r.start || r.end) ? `${r.start} – ${r.end}` : '';
};

export const dateRangeComponents = [
  defineComponent({
    type: 'dateRange',
    kind: 'input',
    schema: { input: true, label: 'Date range', formx: { dateRange: {} } },
    emptyValue: () => null,
    writesEmptyOnLoad: false,
    normalize: (v) => {
      const r = asRange(v);
      return r && (r.start || r.end) ? r : null;
    },
    isEmpty: (v) => {
      const r = asRange(v);
      return !r || (!r.start && !r.end);
    },
    validate: (v, { schema }) => {
      const r = asRange(v);
      if (!r || (!r.start && !r.end)) return true;
      const s = settingsOf(schema);
      if (!r.start || !r.end) return 'Enter both the start and the end date.';
      if (r.end < r.start) return 'The end date must be on or after the start date.';
      if (s.maxDays && spanDays(r) > Number(s.maxDays)) return `The range can be at most ${Number(s.maxDays)} days.`;
      // Fixed bounds only (templated ones are checked by the inputs' min / max).
      if (s.minDate && !s.minDate.includes('{{') && dayOf(r.start) < dayOf(s.minDate)) return `The range cannot start before ${dayOf(s.minDate)}.`;
      if (s.maxDate && !s.maxDate.includes('{{') && dayOf(r.end) > dayOf(s.maxDate)) return `The range cannot end after ${dayOf(s.maxDate)}.`;
      return true;
    },
    toString: (v) => rangeText(v),
    features: DATE_RANGE_FEATURES,
    render: DateRange,
    cell: { render: ({ value }) => <span>{rangeText(value)}</span>, exportValue: rangeText },
    builder: { title: 'Date Range', group: 'advanced', icon: '📆', weight: 45 },
    editForm: {
      tabs: [
        {
          key: 'range',
          label: 'Range',
          components: [
            { type: 'checkbox', key: 'formx.dateRange.enableTime', label: 'Include the time', input: true },
            { type: 'textfield', key: 'formx.dateRange.minDate', label: 'Earliest date', input: true, placeholder: '2026-01-01 or {{data.policyStart}}' },
            { type: 'textfield', key: 'formx.dateRange.maxDate', label: 'Latest date', input: true, placeholder: '2026-12-31 or {{data.policyEnd}}' },
            { type: 'number', key: 'formx.dateRange.maxDays', label: 'Longest range (days)', input: true },
            { type: 'textfield', key: 'formx.dateRange.startLabel', label: 'Start label', input: true, placeholder: 'Start date' },
            { type: 'select', key: 'formx.dateRange.months', label: 'Months shown', input: true, widget: 'html5', dataSrc: 'values', data: { values: [{ label: 'Two (default)', value: '' }, { label: 'One', value: '1' }] } },
            { type: 'select', key: 'formx.dateRange.weekStart', label: 'Week starts on', input: true, widget: 'html5', dataSrc: 'values', data: { values: [{ label: 'Monday (default)', value: '' }, { label: 'Sunday', value: '0' }] } },
            { type: 'select', key: 'formx.dateRange.locale', label: 'Date display', input: true, widget: 'html5', dataSrc: 'values', data: { values: [{ label: 'Form language', value: '' }, { label: '01 Mar 2026 (en-GB)', value: 'en-GB' }, { label: 'Mar 01, 2026 (en-US)', value: 'en-US' }, { label: '01-Mar-2026 (en-IN)', value: 'en-IN' }] } },
          ],
        },
      ],
    },
  }),
];
