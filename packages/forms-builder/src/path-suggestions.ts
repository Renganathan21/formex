import type { FormSchema } from '@formx/forms-core';

/**
 * Paths a builder user can type into a "path" setting (set a value, put the answer in, reads and
 * writes): every data field (containers' children as "address.city"; grids as a whole) and every
 * page.* key the form uses. For the path picker's suggestions.
 */
export function pathSuggestions(form: FormSchema, entries: Array<{ c: { type: string; key?: string; label?: unknown; title?: unknown }; path: string; grid?: unknown }>): Array<{ value: string; label: string }> {
  const out = new Map<string, string>();
  for (const e of entries) {
    if (!e.path || e.grid || e.c.type === 'button') continue;
    out.set(e.path, String(e.c.label ?? e.c.title ?? e.c.key ?? e.path));
  }
  const text = JSON.stringify(form.components);
  for (const m of text.matchAll(/\bpage\.([A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*)/g)) {
    const p = `page.${m[1]!.replace(/\?/g, '')}`;
    if (!out.has(p)) out.set(p, 'screen state (not submitted)');
  }
  return [...out.entries()].map(([value, label]) => ({ value, label }));
}
