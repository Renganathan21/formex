import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { IconChevronLeft, IconChevronRight } from '../icons.js';
import { DATE_RANGE_CSS } from './daterange-styles.js';
import { addDays, DATE_RANGE_PRESETS, iso, parseDay, sameDay, type DateRangeValue } from "./daterange.js";
import { HoistedStyle } from '../react-compat.js';

/**
 * The date range picker's popover (loaded the first time a picker opens): quick picks, one or
 * two month calendars with a hover preview of the range, times for date-time ranges, and
 * Apply / Cancel. Keyboard: arrows move a day / week, PageUp / PageDown a month, Home / End the
 * week, Enter picks, Esc closes.
 */
export interface DateRangePickerProps {
  value: DateRangeValue;
  enableTime: boolean;
  /** yyyy-mm-dd bounds (already resolved). */
  min?: string | undefined;
  max?: string | undefined;
  maxDays?: number | undefined;
  months: 1 | 2;
  weekStart: 0 | 1;
  presets: boolean;
  locale: string;
  t: (s: string) => string;
  label: string;
  onApply: (v: DateRangeValue) => void;
  onCancel: () => void;
}

const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const timeOf = (s: string, fallback: string) => (s.length > 10 ? s.slice(11, 16) : fallback);

export function DateRangePicker(p: DateRangePickerProps) {
  const today = useMemo(() => new Date(), []);
  const initialStart = parseDay(p.value.start);
  const initialEnd = parseDay(p.value.end);
  const [start, setStart] = useState<Date | null>(initialStart);
  const [end, setEnd] = useState<Date | null>(initialEnd);
  const [hover, setHover] = useState<Date | null>(null);
  const [startTime, setStartTime] = useState(timeOf(p.value.start, '00:00'));
  const [endTime, setEndTime] = useState(timeOf(p.value.end, '23:59'));
  const [view, setView] = useState<Date>(startOfMonth(initialStart ?? today));
  const [focusDay, setFocusDay] = useState<Date>(initialStart ?? today);
  const grid = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  // Not enough room on the right: line the calendar up with the field's right edge instead.
  const [alignRight, setAlignRight] = useState(false);
  useLayoutEffect(() => {
    const el = pop.current;
    if (!el || typeof window === 'undefined') return;
    const r = el.getBoundingClientRect();
    if (r.right > window.innerWidth - 8 && r.width < window.innerWidth) setAlignRight(true);
  }, []);
  const minD = parseDay(p.min ?? '');
  const maxD = parseDay(p.max ?? '');

  // Keyboard focus follows the focused day (and the month view follows it).
  useEffect(() => {
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${iso(focusDay)}"]`)?.focus();
  }, [focusDay, view]);

  const disabled = (d: Date) => {
    if (minD && d < minD) return true;
    if (maxD && d > maxD) return true;
    // Picking the end: no further than maxDays from the start.
    if (p.maxDays && start && !end) {
      const span = Math.abs(Math.round((d.getTime() - start.getTime()) / 86_400_000)) + 1;
      if (span > p.maxDays) return true;
    }
    return false;
  };

  const apply = (s: Date | null, e: Date | null, keepOpen = p.enableTime) => {
    if (!s || !e) return;
    const v = p.enableTime ? { start: `${iso(s)}T${startTime || '00:00'}`, end: `${iso(e)}T${endTime || '23:59'}` } : { start: iso(s), end: iso(e) };
    if (!keepOpen) p.onApply(v);
  };

  const pick = (d: Date) => {
    if (disabled(d)) return;
    if (!start || end) {
      setStart(d);
      setEnd(null);
      return;
    }
    const [a, b] = d < start ? [d, start] : [start, d];
    setStart(a);
    setEnd(b);
    setHover(null);
    // A date range applies at once; with times, Apply confirms.
    apply(a, b);
  };

  const move = (d: Date) => {
    setFocusDay(d);
    const first = view;
    const last = addMonths(view, p.months - 1);
    if (d < first) setView(startOfMonth(d));
    else if (d >= addMonths(last, 1)) setView(addMonths(startOfMonth(d), -(p.months - 1)));
  };

  const onKey = (e: KeyboardEvent) => {
    const k = e.key;
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (k in step) {
      e.preventDefault();
      move(addDays(focusDay, step[k]!));
    } else if (k === 'PageUp' || k === 'PageDown') {
      e.preventDefault();
      const n = k === 'PageUp' ? -1 : 1;
      move(new Date(focusDay.getFullYear(), focusDay.getMonth() + n, Math.min(focusDay.getDate(), 28)));
    } else if (k === 'Home' || k === 'End') {
      e.preventDefault();
      const dow = (focusDay.getDay() - p.weekStart + 7) % 7;
      move(addDays(focusDay, k === 'Home' ? -dow : 6 - dow));
    } else if (k === 'Enter' || k === ' ') {
      e.preventDefault();
      pick(focusDay);
    }
  };

  const fmtMonth = new Intl.DateTimeFormat(p.locale, { month: 'long', year: 'numeric' });
  const fmtDay = new Intl.DateTimeFormat(p.locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fmtShort = new Intl.DateTimeFormat(p.locale, { day: '2-digit', month: 'short', year: 'numeric' });
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(p.locale, { weekday: 'short' }).format(new Date(2024, 0, 7 + ((i + p.weekStart) % 7))));

  const rangeEnd = end ?? (start && hover ? hover : null);
  const [lo, hi] = start && rangeEnd ? (rangeEnd < start ? [rangeEnd, start] : [start, rangeEnd]) : [start, start];
  const days = start && end ? Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1 : 0;

  const month = (m: Date) => {
    const offset = (m.getDay() - p.weekStart + 7) % 7;
    const first = addDays(m, -offset);
    const cells = Array.from({ length: 42 }, (_, i) => addDays(first, i));
    const weeks = Array.from({ length: 6 }, (_, w) => cells.slice(w * 7, w * 7 + 7)).filter((w) => w.some((d) => d.getMonth() === m.getMonth()));
    return (
      <div className="vf-dr-month" key={iso(m)}>
        <div className="vf-dr-title" aria-hidden="true">
          {fmtMonth.format(m)}
        </div>
        <table className="vf-dr-grid" role="grid" aria-label={fmtMonth.format(m)}>
          <thead>
            <tr>
              {weekdays.map((w) => (
                <th key={w} scope="col" abbr={w}>
                  {w.slice(0, 2)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((w, i) => (
              <tr key={i}>
                {w.map((d) => {
                  const out = d.getMonth() !== m.getMonth();
                  if (out) return <td key={iso(d)} role="gridcell" aria-hidden="true" />;
                  const isStart = !!lo && sameDay(d, lo);
                  const isEnd = !!hi && sameDay(d, hi);
                  const inRange = !!lo && !!hi && d > lo && d < hi;
                  const off = disabled(d);
                  const cls = ['vf-dr-day', isStart ? 'vf-dr-start' : '', isEnd ? 'vf-dr-end' : '', inRange ? 'vf-dr-in' : '', sameDay(d, today) ? 'vf-dr-today' : '', !end && hover && (isEnd || inRange) ? 'vf-dr-preview' : ''].filter(Boolean).join(' ');
                  return (
                    <td key={iso(d)} role="gridcell" aria-selected={isStart || isEnd || inRange} className={inRange || ((isStart || isEnd) && lo && hi && !sameDay(lo, hi)) ? `vf-dr-band${isStart ? ' vf-dr-band-start' : ''}${isEnd ? ' vf-dr-band-end' : ''}` : undefined}>
                      <button
                        type="button"
                        className={cls}
                        data-day={iso(d)}
                        tabIndex={sameDay(d, focusDay) ? 0 : -1}
                        disabled={off}
                        aria-label={fmtDay.format(d)}
                        aria-current={sameDay(d, today) ? 'date' : undefined}
                        onClick={() => {
                          setFocusDay(d);
                          pick(d);
                        }}
                        onMouseEnter={() => start && !end && setHover(d)}
                      >
                        {d.getDate()}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div
      ref={pop}
      className={`vf-dr-pop${alignRight ? ' vf-dr-pop-right' : ''}`}
      role="dialog"
      aria-label={`${p.label}: ${p.t('choose dates')}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          p.onCancel();
        }
      }}
    >
      <HoistedStyle id="formx-daterange" css={DATE_RANGE_CSS} />
      {p.presets && (
        <ul className="vf-dr-presets" aria-label={p.t('Quick picks')}>
          {DATE_RANGE_PRESETS.map((x) => {
            const [a, b] = x.range(today);
            const on = !!start && !!end && sameDay(a, start) && sameDay(b, end);
            return (
              <li key={x.key}>
                <button
                  type="button"
                  className={`vf-dr-preset${on ? ' vf-dr-preset-on' : ''}`}
                  aria-pressed={on}
                  disabled={(minD && a < minD) || (maxD && b > maxD) || (!!p.maxDays && Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1 > p.maxDays) || false}
                  onClick={() => {
                    setStart(a);
                    setEnd(b);
                    setView(startOfMonth(p.months === 2 ? addMonths(b, -1) : b));
                    setFocusDay(b);
                    apply(a, b);
                  }}
                >
                  {p.t(x.label)}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="vf-dr-main">
        <div className="vf-dr-nav">
          <button type="button" className="vf-dr-navbtn" aria-label={p.t('Previous month')} onClick={() => setView(addMonths(view, -1))}>
            <IconChevronLeft />
          </button>
          <span className="vf-sr-only" aria-live="polite">
            {fmtMonth.format(view)}
          </span>
          <button type="button" className="vf-dr-navbtn" aria-label={p.t('Next month')} onClick={() => setView(addMonths(view, 1))}>
            <IconChevronRight />
          </button>
        </div>
        <div className="vf-dr-months" ref={grid} onKeyDown={onKey} onMouseLeave={() => setHover(null)}>
          {month(view)}
          {p.months === 2 && month(addMonths(view, 1))}
        </div>
        {p.enableTime && (
          <div className="vf-dr-times">
            <label>
              <span>{p.t('Start time')}</span>
              <input className="vf-input" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            </label>
            <label>
              <span>{p.t('End time')}</span>
              <input className="vf-input" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
            </label>
          </div>
        )}
        <div className="vf-dr-foot">
          <span className="vf-dr-summary" aria-live="polite">
            {start && end ? `${fmtShort.format(start)} – ${fmtShort.format(end)} · ${days} ${p.t(days === 1 ? 'day' : 'days')}` : start ? p.t('Now pick the end date') : p.t('Pick the start date')}
          </span>
          <button
            type="button"
            className="vf-btn"
            onClick={() => {
              setStart(null);
              setEnd(null);
            }}
          >
            {p.t('Clear')}
          </button>
          <button type="button" className="vf-btn" onClick={p.onCancel}>
            {p.t('Cancel')}
          </button>
          <button
            type="button"
            className="vf-btn btn-primary"
            disabled={!!start !== !!end}
            onClick={() => {
              if (!start && !end) return p.onApply({ start: '', end: '' });
              const v = p.enableTime ? { start: `${iso(start!)}T${startTime || '00:00'}`, end: `${iso(end!)}T${endTime || '23:59'}` } : { start: iso(start!), end: iso(end!) };
              p.onApply(v);
            }}
          >
            {p.t('Apply')}
          </button>
        </div>
      </div>
    </div>
  );
}

export default DateRangePicker;
