import { useCallback, useSyncExternalStore, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { getPath, useFormContext } from '@formx/forms-react';

/** The value at a data path, kept current (re-renders only when that value changes). */
export function useDataAt(path: string | undefined): unknown {
  const { engine } = useFormContext();
  const get = useCallback(() => (path ? engine.getValue(path) : undefined), [engine, path]);
  return useSyncExternalStore(path ? engine.subscribe : noSubscription, get, get);
}
const noSubscription = () => () => undefined;

export const pick = (item: unknown, path: string | undefined): unknown => (path ? getPath(item, path) : undefined);

/** "{{ planVal }} by {{ insurer }}": fields of one record. */
export function fillItem(text: string | undefined, item: unknown): string {
  return String(text ?? '').replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, p: string) => {
    // Only the offer's own fields; {{ data.x }} is left for the form's templates.
    const root = p.split('.')[0]!;
    if (!item || typeof item !== 'object' || !(root in (item as object))) return m;
    const v = pick(item, p);
    return v === undefined || v === null ? '' : String(v);
  });
}

export type Format = 'text' | 'number' | 'currency' | 'percent' | 'compact';

export interface FormatOptions {
  format?: Format | undefined;
  currency?: string | undefined;
  locale?: string | undefined;
}

/** Shows a value: 12500 → "AED 12,500", 0.952 or 95.2 → "95.2%", 1500000 → "1.5M". */
export function show(v: unknown, o: FormatOptions = {}): string {
  if (v === undefined || v === null || v === '') return '—';
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.-]/g, ''));
  const locale = o.locale || undefined;
  switch (o.format) {
    case 'currency':
      if (!Number.isFinite(n)) return String(v);
      return o.currency ? `${o.currency} ${n.toLocaleString(locale, { maximumFractionDigits: 2 })}` : n.toLocaleString(locale, { maximumFractionDigits: 2 });
    case 'number':
      return Number.isFinite(n) ? n.toLocaleString(locale) : String(v);
    case 'percent':
      return Number.isFinite(n) ? `${n <= 1 && n > 0 ? +(n * 100).toFixed(1) : +n.toFixed(1)}%` : String(v);
    case 'compact':
      return Number.isFinite(n) ? new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(n) : String(v);
    default:
      return String(v);
  }
}

export const num = (v: unknown): number => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^\d.-]/g, '')));

/** How a feature value reads: covered / not covered / something else (a limit, a text). */
export function verdict(v: unknown): 'yes' | 'no' | 'other' {
  if (v === true) return 'yes';
  if (v === false || v === null || v === undefined || v === '') return 'no';
  const s = String(v).trim().toLowerCase();
  if (/^(not\s|no\b|excluded|not covered|not included|n\/a|-)/.test(s) || s.includes('not covered') || s.includes('not included')) return 'no';
  if (/^(yes|covered|included|available|✓)/.test(s) || s === 'covered') return 'yes';
  return 'other';
}

/** Drawn icons (one stroke weight) for cards and statuses; chosen by name in the builder. */
const P: Record<string, ReactNode> = {
  car: <><path d="M5 16.5V12l1.8-4.2A2 2 0 0 1 8.6 6.6h6.8a2 2 0 0 1 1.8 1.2L19 12v4.5" /><path d="M3.5 12h17v4.5h-17z" /><circle cx="7.5" cy="16.8" r="1.6" /><circle cx="16.5" cy="16.8" r="1.6" /></>,
  health: <><path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10C19.5 15.6 12 20 12 20z" /><path d="M8 12h2l1-2 2 4 1-2h2" /></>,
  life: <><path d="M3 12a9 9 0 0 1 18 0z" /><path d="M12 12v6.5a2 2 0 0 1-4 0" /><path d="M12 3v1" /></>,
  travel: <path d="M10.5 13.5 4 11l1.5-1.5 7 .8 4-4a2 2 0 0 1 2.8 2.8l-4 4 .8 7L16.6 21l-2.5-6.5-3 3v2.5L9.6 21l-1-3.6L5 16.4 6 15h2.5z" />,
  home: <><path d="M4 11 12 4l8 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></>,
  business: <><path d="M4 8h16v11H4z" /><path d="M9 8V5.5h6V8M4 13h16" /></>,
  marine: <><path d="M3 17c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 6 0" /><path d="M5 14l1.5-5h11L19 14" /><path d="M12 9V4l4 3" /></>,
  shield: <><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z" /><path d="m8.8 12 2.3 2.3 4.3-4.6" /></>,
  user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>,
  family: <><circle cx="8" cy="8" r="2.8" /><circle cx="16.5" cy="9" r="2.3" /><path d="M3 19a5 5 0 0 1 10 0M13 19a4 4 0 0 1 8 0" /></>,
  doc: <><path d="M14 3H6.5v18h11V6.5z" /><path d="M14 3v3.5h3.5M9 12h6M9 15.5h6" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  minus: <path d="M6 12h12" />,
  bolt: <path d="M13 3 5 13.5h6L10.5 21 19 10h-6z" />,
  star: <path d="m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z" />,
  compare: <path d="M8 4v16M16 4v16M4 8h4M16 16h4" />,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
};
export const ICON_NAMES = Object.keys(P).filter((k) => !['check', 'x', 'minus'].includes(k));

export function Icon({ name, filled }: { name: string | undefined; filled?: boolean }) {
  const d = P[String(name ?? '')];
  if (!d) return null;
  return (
    <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d}
    </svg>
  );
}

/** Runs a change as a view transition where supported, so lists re-order smoothly. */
export function smooth(change: () => void): void {
  const doc = typeof document !== 'undefined' ? (document as Document & { startViewTransition?: (cb: () => void) => unknown }) : undefined;
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (doc?.startViewTransition && !reduce) doc.startViewTransition(() => flushSync(change));
  else change();
}

/** Builder select options for icons. */
export const iconChoices = () => ({ values: [{ label: 'None', value: '' }, ...ICON_NAMES.map((n) => ({ label: n.charAt(0).toUpperCase() + n.slice(1), value: n }))] });
