/**
 * IntelliCreator's custom JSON Logic operations (the app's utils/formioDateOperations.js), on the
 * new engine. The date operations are the app's own Moment code, line for line, so results match
 * exactly: same names, argument order, defaults ("YYYY-MM-DD" when no format is given, getMonth
 * 1–12, '' for an invalid date). They are JSON Logic ops and JavaScript functions (fn.addDays).
 *
 * modify_data / modifyData / applyManualValue write other fields, through the form instance
 * (component setValue, as the app does), never by mutating the data object.
 */
import moment, { type Moment } from 'moment';
import { defaultFunctions, type FunctionRegistry } from '@formx/forms-core';

type Fn = (...args: any[]) => unknown;

/** The app's parseDate: '' / null → null; "now" / "today" → now without milliseconds. */
const parseDate = (dateVal: unknown): Moment | null => {
  if (dateVal === null || dateVal === undefined || dateVal === '') return null;
  if (dateVal === 'now' || dateVal === 'today') return moment().milliseconds(0);
  const m = moment(dateVal as moment.MomentInput);
  return m.isValid() ? m : null;
};

/** The app's formatResult: a format (also wrapped in an array) or "YYYY-MM-DD". */
const formatResult = (m: Moment | null, format?: unknown): string => {
  if (!m || !m.isValid()) return '';
  const f = Array.isArray(format) ? format[0] : format;
  if (typeof f === 'string' && f.trim()) return m.format(f.trim());
  return m.format('YYYY-MM-DD');
};

const shift = (dir: 'add' | 'subtract', unit: moment.unitOfTime.DurationConstructor): Fn => (dateVal: unknown, amount: unknown = 0, format?: unknown) => {
  const m = parseDate(dateVal);
  return m ? formatResult(m[dir](Number(amount) || 0, unit), format) : '';
};

const addOrSubtract = (dir: 'add' | 'subtract'): Fn => (dateVal: unknown, amountOrObj: unknown, unitOrFormat?: unknown, format?: unknown) => {
  const m = parseDate(dateVal);
  if (!m) return '';
  if (typeof amountOrObj === 'object' && amountOrObj !== null) {
    const fmt = typeof unitOrFormat === 'string' ? unitOrFormat : format;
    return formatResult(m[dir](amountOrObj as moment.DurationInputObject), fmt);
  }
  const unit = (typeof unitOrFormat === 'string' ? unitOrFormat : 'days') as moment.unitOfTime.DurationConstructor;
  return formatResult(m[dir](Number(amountOrObj) || 0, unit), format);
};

const duration = (dir: 'add' | 'subtract'): Fn => (dateVal: unknown, durationObj: unknown, format?: unknown) => {
  const m = parseDate(dateVal);
  if (!m) return '';
  const d = typeof durationObj === 'object' && durationObj !== null ? (durationObj as moment.DurationInputObject) : {};
  return formatResult(m[dir](d), format);
};

const compare = (method: 'isBefore' | 'isAfter' | 'isSame'): Fn => (date1: unknown, date2: unknown, unit?: unknown) => {
  const m1 = parseDate(date1);
  const m2 = parseDate(date2);
  if (!m1 || !m2) return false;
  return m1[method](m2, unit as moment.unitOfTime.StartOf | undefined);
};

/** Every date operation of the app, by name. */
export const INTELICREATOR_DATE_OPERATIONS: Record<string, Fn> = {
  currentDate: (format?: unknown) => formatResult(moment().milliseconds(0), format),
  today: (format?: unknown) => formatResult(moment().startOf('day'), format),
  now: (format?: unknown) => formatResult(moment().milliseconds(0), format),
  add: addOrSubtract('add'),
  subtract: addOrSubtract('subtract'),
  addDuration: duration('add'),
  subtractDuration: duration('subtract'),
  addDays: shift('add', 'days'),
  subtractDays: shift('subtract', 'days'),
  addWeeks: shift('add', 'weeks'),
  subtractWeeks: shift('subtract', 'weeks'),
  addMonths: shift('add', 'months'),
  subtractMonths: shift('subtract', 'months'),
  addYears: shift('add', 'years'),
  subtractYears: shift('subtract', 'years'),
  addHours: shift('add', 'hours'),
  subtractHours: shift('subtract', 'hours'),
  addMinutes: shift('add', 'minutes'),
  subtractMinutes: shift('subtract', 'minutes'),
  startOf: (dateVal: unknown, unit: unknown = 'day', format?: unknown) => {
    const m = parseDate(dateVal);
    return m ? formatResult(m.startOf(unit as moment.unitOfTime.StartOf), format) : '';
  },
  endOf: (dateVal: unknown, unit: unknown = 'day', format?: unknown) => {
    const m = parseDate(dateVal);
    return m ? formatResult(m.endOf(unit as moment.unitOfTime.StartOf), format) : '';
  },
  diff: (date1: unknown, date2: unknown, unit: unknown = 'days', precise: unknown = false) => {
    const m1 = parseDate(date1);
    const m2 = parseDate(date2);
    if (!m1 || !m2) return 0;
    return m1.diff(m2, unit as moment.unitOfTime.Diff, Boolean(precise));
  },
  isBefore: compare('isBefore'),
  isAfter: compare('isAfter'),
  isSame: compare('isSame'),
  isBetween: (dateVal: unknown, startDate: unknown, endDate: unknown, unit?: unknown, inclusivity: unknown = '()') => {
    const m = parseDate(dateVal);
    const s = parseDate(startDate);
    const e = parseDate(endDate);
    if (!m || !s || !e) return false;
    return m.isBetween(s, e, unit as moment.unitOfTime.StartOf | undefined, inclusivity as '()' | '[)' | '(]' | '[]');
  },
  formatDate: (dateVal: unknown, format?: unknown) => {
    const m = parseDate(dateVal);
    return m ? formatResult(m, format) : '';
  },
  getYear: (dateVal: unknown) => parseDate(dateVal)?.year() ?? null,
  getMonth: (dateVal: unknown) => {
    const m = parseDate(dateVal);
    return m ? m.month() + 1 : null;
  },
  getDay: (dateVal: unknown) => parseDate(dateVal)?.date() ?? null,
  getDayOfWeek: (dateVal: unknown) => parseDate(dateVal)?.day() ?? null,
  getHour: (dateVal: unknown) => parseDate(dateVal)?.hour() ?? null,
  getMinute: (dateVal: unknown) => parseDate(dateVal)?.minute() ?? null,
  /** Any Moment method by name: { moment: [date, "add", 3, "days", "DD/MM/YYYY"] }. */
  moment: (dateVal: unknown, method?: unknown, arg1?: unknown, arg2?: unknown, format?: unknown) => {
    const m = parseDate(dateVal);
    if (!m) return '';
    const fn = typeof method === 'string' ? (m as unknown as Record<string, unknown>)[method] : undefined;
    if (typeof fn !== 'function') return formatResult(m, format);
    const result = (fn as Fn).call(m, arg1, arg2);
    return moment.isMoment(result) ? formatResult(result, format) : result;
  },
};

// ------------------------------------------------------------------ writing other fields

type FormInstance = Record<string, unknown> & {
  getComponent?: (key: string) => (Record<string, unknown> & { getValue?: () => unknown; setValue?: (v: unknown, flags?: unknown) => void }) | undefined;
  setDataValue?: (path: string, value: unknown) => void;
  data?: Record<string, unknown>;
  root?: FormInstance;
};

/** The form that last became ready (the app's getActiveRootForm fallback). */
let activeForm: FormInstance | null = null;
/** Called by the compatible <Form> when a form is ready; modifyData without an instance writes there. */
export function setActiveForm(instance: Record<string, unknown> | null): void {
  activeForm = instance as FormInstance | null;
}

const isEqual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The app's applyFieldModifications: for each field, set its component's value when it differs
 * (a user-style change, so calculations and logic that depend on it run); a key with no component
 * is written to the data.
 */
function applyFieldModifications(assignments: unknown, root: FormInstance | null | undefined): unknown {
  if (!assignments || typeof assignments !== 'object') return assignments;
  const form = root?.root ?? (typeof root?.getComponent === 'function' ? root : null) ?? activeForm;
  if (!form) return assignments;
  for (const [key, value] of Object.entries(assignments as Record<string, unknown>)) {
    if (!key || value === undefined) continue;
    const comp = form.getComponent?.(key);
    const current = comp?.getValue ? comp.getValue() : form.data?.[key];
    const isObject = typeof value === 'object' && value !== null;
    const same = !(isObject && current === value) && isEqual(current, value) && (comp ? true : !!form.data && key in form.data);
    if (same) continue;
    const copy = isObject ? (JSON.parse(JSON.stringify(value)) as unknown) : value;
    if (comp?.setValue) comp.setValue(copy, { modified: true });
    else form.setDataValue?.(key, copy);
  }
  return assignments;
}

/** window.modifyData / modify_data and the JS function: (assignments, instance?) → assignments. */
export function modifyData(assignments: unknown, instance?: Record<string, unknown>): unknown {
  return applyFieldModifications(assignments, (instance as FormInstance | undefined) ?? null);
}

const unwrap = (args: unknown[]) => {
  const first = args[0];
  return Array.isArray(first) ? first[0] : first;
};

/**
 * Adds the app's operations to a function registry (default: the process-wide one every form
 * uses). Call once at start-up, before the first form renders.
 */
export function registerInteliCreatorOperations(registry: FunctionRegistry = defaultFunctions): void {
  for (const [name, fn] of Object.entries(INTELICREATOR_DATE_OPERATIONS)) registry.register(name, fn);
  const modify = (args: unknown[], scope: unknown) => {
    const ctx = scope as { instance?: FormInstance; self?: FormInstance; form?: FormInstance } | undefined;
    return applyFieldModifications(unwrap(args), ctx?.instance ?? ctx?.self ?? ctx?.form ?? null);
  };
  registry.registerScoped('modify_data', modify);
  registry.registerScoped('modifyData', modify);
  // applyManualValue: the fields of the current grid row (or the form) take the given values.
  registry.registerScoped('applyManualValue', (args, scope) => {
    const assignments = unwrap(args);
    if (typeof assignments !== 'object' || assignments === null) return assignments;
    const ctx = scope as { instance?: FormInstance } | undefined;
    const inst = ctx?.instance;
    for (const [key, value] of Object.entries(assignments as Record<string, unknown>)) {
      if (!key || value === undefined) continue;
      // The component instance's getComponent looks in its own row first (Form.io order).
      const comp = inst?.getComponent?.(key);
      if (comp?.setValue) comp.setValue(value, { modified: true });
      else (inst?.root ?? activeForm)?.setDataValue?.(key, value);
    }
    return assignments;
  });
}

/** Variables the app's schemas use in JavaScript: modify_data / modifyData (for options.evalContext). */
export const intelicreatorEvalContext = { modify_data: modifyData, modifyData };
