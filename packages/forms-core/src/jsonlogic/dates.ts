/**
 * Date operations (spec 8.5). Same names and argument order as the Moment-based ops in
 * the IntelliCreator app; implemented on native Date so the core has no date dependency.
 *
 * Inputs: ISO strings, "YYYY-MM-DD", epoch milliseconds or Date. Outputs: ISO strings,
 * except `today` / `currentDate` ("YYYY-MM-DD") and the getters (numbers). Local time,
 * like Moment's default.
 *
 * Open item: when the app's 37 Moment ops are shared, each gets a parity test across
 * time zones (spec section 18 acceptance list) and any behaviour gap is fixed here.
 */

type Unit = 'year' | 'years' | 'y' | 'month' | 'months' | 'M' | 'week' | 'weeks' | 'w' | 'day' | 'days' | 'd' | 'hour' | 'hours' | 'h' | 'minute' | 'minutes' | 'm' | 'second' | 'seconds' | 's';

function toDate(v: unknown): Date | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return new Date(v.getTime());
  if (typeof v === 'number') return new Date(v);
  const s = String(v);
  // "YYYY-MM-DD" is a local calendar date (Moment semantics), not UTC midnight.
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function normUnit(u: unknown): 'year' | 'month' | 'week' | 'day' | 'hour' | 'minute' | 'second' {
  const s = String(u ?? 'day') as Unit;
  if (['year', 'years', 'y'].includes(s)) return 'year';
  if (['month', 'months', 'M'].includes(s)) return 'month';
  if (['week', 'weeks', 'w'].includes(s)) return 'week';
  if (['hour', 'hours', 'h'].includes(s)) return 'hour';
  if (['minute', 'minutes', 'm'].includes(s)) return 'minute';
  if (['second', 'seconds', 's'].includes(s)) return 'second';
  return 'day';
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function addTo(v: unknown, amount: unknown, unit: unknown): string | null {
  const d = toDate(v);
  if (!d) return null;
  const n = Number(amount) || 0;
  switch (normUnit(unit)) {
    case 'year':
      d.setFullYear(d.getFullYear() + n);
      break;
    case 'month': {
      // Moment clamps to the last day of the target month (Jan 31 + 1 month = Feb 28/29).
      const day = d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + n);
      d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
      break;
    }
    case 'week':
      d.setDate(d.getDate() + 7 * n);
      break;
    case 'day':
      d.setDate(d.getDate() + n);
      break;
    case 'hour':
      d.setHours(d.getHours() + n);
      break;
    case 'minute':
      d.setMinutes(d.getMinutes() + n);
      break;
    case 'second':
      d.setSeconds(d.getSeconds() + n);
      break;
  }
  return d.toISOString();
}

function startOf(v: unknown, unit: unknown): Date | null {
  const d = toDate(v);
  if (!d) return null;
  switch (normUnit(unit)) {
    case 'year':
      return new Date(d.getFullYear(), 0, 1);
    case 'month':
      return new Date(d.getFullYear(), d.getMonth(), 1);
    case 'week':
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
    case 'hour':
      return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours());
    case 'minute':
      return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes());
    case 'second':
      return new Date(Math.floor(d.getTime() / 1000) * 1000);
    default:
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
}

function endOf(v: unknown, unit: unknown): Date | null {
  const s = startOf(v, unit);
  if (!s) return null;
  const next = toDate(addTo(s, 1, unit));
  return next ? new Date(next.getTime() - 1) : null;
}

/** Moment-style diff: whole units, truncated toward zero. */
function diff(a: unknown, b: unknown, unit: unknown): number | null {
  const da = toDate(a);
  const db = toDate(b);
  if (!da || !db) return null;
  const u = normUnit(unit);
  if (u === 'year' || u === 'month') {
    let months = (da.getFullYear() - db.getFullYear()) * 12 + (da.getMonth() - db.getMonth());
    const anchor = toDate(addTo(db, months, 'month'))!;
    if (months > 0 && anchor > da) months--;
    if (months < 0 && anchor < da) months++;
    return u === 'year' ? Math.trunc(months / 12) : months;
  }
  const ms = da.getTime() - db.getTime();
  const per = { week: 604800000, day: 86400000, hour: 3600000, minute: 60000, second: 1000 }[u];
  return Math.trunc(ms / per);
}

/** Moment-style format tokens: YYYY YY MM M DD D HH H hh h mm ss A. */
function formatDate(v: unknown, fmt = 'YYYY-MM-DD'): string | null {
  const d = toDate(v);
  if (!d) return null;
  const h12 = d.getHours() % 12 || 12;
  const tokens: Record<string, string> = {
    YYYY: String(d.getFullYear()),
    YY: String(d.getFullYear()).slice(-2),
    MM: pad(d.getMonth() + 1),
    M: String(d.getMonth() + 1),
    DD: pad(d.getDate()),
    D: String(d.getDate()),
    HH: pad(d.getHours()),
    H: String(d.getHours()),
    hh: pad(h12),
    h: String(h12),
    mm: pad(d.getMinutes()),
    ss: pad(d.getSeconds()),
    A: d.getHours() < 12 ? 'AM' : 'PM',
  };
  return fmt.replace(/\[([^\]]*)]|YYYY|YY|MM|M|DD|D|HH|H|hh|h|mm|ss|A/g, (m, literal) => literal ?? tokens[m] ?? m);
}

const units = ['Years', 'Months', 'Weeks', 'Days', 'Hours', 'Minutes', 'Seconds'] as const;
const shorthand: Record<string, (...a: any[]) => unknown> = {};
for (const u of units) {
  shorthand[`add${u}`] = (v: unknown, n: unknown) => addTo(v, n, u.toLowerCase());
  shorthand[`subtract${u}`] = (v: unknown, n: unknown) => addTo(v, -(Number(n) || 0), u.toLowerCase());
}

export const dateOperations: Record<string, (...a: any[]) => unknown> = {
  today: () => ymd(new Date()),
  currentDate: () => ymd(new Date()),
  now: () => new Date().toISOString(),
  add: (v: unknown, n: unknown, unit: unknown) => addTo(v, n, unit),
  subtract: (v: unknown, n: unknown, unit: unknown) => addTo(v, -(Number(n) || 0), unit),
  ...shorthand,
  startOf: (v: unknown, unit: unknown) => startOf(v, unit)?.toISOString() ?? null,
  endOf: (v: unknown, unit: unknown) => endOf(v, unit)?.toISOString() ?? null,
  diff,
  isBefore: (a: unknown, b: unknown) => {
    const da = toDate(a), db = toDate(b);
    return !!da && !!db && da < db;
  },
  isAfter: (a: unknown, b: unknown) => {
    const da = toDate(a), db = toDate(b);
    return !!da && !!db && da > db;
  },
  isSame: (a: unknown, b: unknown, unit?: unknown) => {
    if (unit === undefined) {
      const da = toDate(a), db = toDate(b);
      return !!da && !!db && da.getTime() === db.getTime();
    }
    const sa = startOf(a, unit), sb = startOf(b, unit);
    return !!sa && !!sb && sa.getTime() === sb.getTime();
  },
  isBetween: (v: unknown, from: unknown, to: unknown) => {
    const d = toDate(v), f = toDate(from), t = toDate(to);
    return !!d && !!f && !!t && d > f && d < t;
  },
  formatDate,
  getYear: (v: unknown) => toDate(v)?.getFullYear() ?? null,
  getMonth: (v: unknown) => toDate(v)?.getMonth() ?? null,
  getDay: (v: unknown) => toDate(v)?.getDate() ?? null,
  getDayOfWeek: (v: unknown) => toDate(v)?.getDay() ?? null,
  getHour: (v: unknown) => toDate(v)?.getHours() ?? null,
  getMinute: (v: unknown) => toDate(v)?.getMinutes() ?? null,
  // Form.io additions (@formio/core jsonlogic): ISO strings, relative to now, in days.
  getDate: (v: unknown) => toDate(v)?.toISOString() ?? null,
  relativeMinDate: (days: unknown) => addTo(new Date(), -(Number(days) || 0), 'day'),
  relativeMaxDate: (days: unknown) => addTo(new Date(), Number(days) || 0, 'day'),
};
