/**
 * Screen states a page reacts to (page.state = "success", page.payment.status = "FAILED"…), found
 * in its conditions, logic and templates, so the preview can jump to each one without waiting for
 * the API (spec section 10, "Page state": jump to any state).
 */
import type { FormSchema } from '@formx/forms-core';

export interface PageStatePath {
  /** "page.state", "page.payment.status". */
  path: string;
  /** The values the form compares it with, in the order they first appear. */
  values: string[];
}

const add = (map: Map<string, string[]>, path: string, value: unknown) => {
  if (typeof value !== 'string' && typeof value !== 'number') return;
  const v = String(value);
  if (!v) return;
  const list = map.get(path) ?? [];
  if (!list.includes(v)) list.push(v);
  map.set(path, list);
};

/** page.* paths compared with literal values anywhere in the form. */
export function pageStatesOf(form: FormSchema): PageStatePath[] {
  const map = new Map<string, string[]>();
  const visit = (x: unknown): void => {
    if (typeof x === 'string') {
      // JavaScript and templates: page.state === 'success', page.payment.status !== "PENDING"
      // Optional chaining (page.payment?.status) reads the same path.
      const clean = (p: string) => p.replace(/\?/g, '');
      for (const m of x.matchAll(/\bpage\.([\w$]+(?:\??\.[\w$]+)*)\s*[!=]==?\s*(['"])([^'"]*)\2/g)) add(map, `page.${clean(m[1]!)}`, m[3]);
      for (const m of x.matchAll(/(['"])([^'"]*)\1\s*[!=]==?\s*page\.([\w$]+(?:\??\.[\w$]+)*)/g)) add(map, `page.${clean(m[3]!)}`, m[2]);
      return;
    }
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) {
      x.forEach(visit);
      return;
    }
    const o = x as Record<string, unknown>;
    // JSON Logic: {"==": [{"var": "page.state"}, "success"]}, also "!=", "===", "!==", and "in".
    for (const op of ['==', '===', '!=', '!==']) {
      const args = o[op];
      if (Array.isArray(args) && args.length === 2) {
        const [a, b] = args as [unknown, unknown];
        const va = (a as { var?: unknown } | null)?.var;
        const vb = (b as { var?: unknown } | null)?.var;
        if (typeof va === 'string' && va.startsWith('page.')) add(map, va, b);
        if (typeof vb === 'string' && vb.startsWith('page.')) add(map, vb, a);
      }
    }
    const inArgs = o.in;
    if (Array.isArray(inArgs) && inArgs.length === 2) {
      const v = (inArgs[0] as { var?: unknown } | null)?.var;
      if (typeof v === 'string' && v.startsWith('page.') && Array.isArray(inArgs[1])) for (const x2 of inArgs[1] as unknown[]) add(map, v, x2);
    }
    // Simple conditions: { when: "page.state", eq: "success" }, and conditions: [{ component, value }].
    if (typeof o.when === 'string' && o.when.startsWith('page.')) add(map, o.when, o.eq);
    if (typeof o.component === 'string' && o.component.startsWith('page.')) add(map, o.component, o.value);
    // Action steps that set a page value: { type: "set", path: "page.state", value: "processing" }.
    if (o.type === 'set' && typeof o.path === 'string' && o.path.startsWith('page.')) add(map, o.path, o.value);
    for (const v of Object.values(o)) visit(v);
  };
  visit(form.components);
  return [...map.entries()].map(([path, values]) => ({ path, values }));
}

/** Data with page.<path> set (or removed when value is ""), as the preview holds it ($page.x). */
export function withPageValue(data: Record<string, unknown>, path: string, value: string): Record<string, unknown> {
  const keys = path.replace(/^page\./, '').split('.');
  const page = structuredClone((data.$page as Record<string, unknown> | undefined) ?? {});
  let cur = page;
  keys.slice(0, -1).forEach((k) => {
    cur[k] = cur[k] && typeof cur[k] === 'object' ? cur[k] : {};
    cur = cur[k] as Record<string, unknown>;
  });
  const last = keys[keys.length - 1]!;
  if (value === '') delete cur[last];
  else cur[last] = value;
  return { ...data, $page: page };
}

/** The current value of page.<path> in preview data. */
export function pageValue(data: Record<string, unknown>, path: string): string {
  let cur: unknown = data.$page;
  for (const k of path.replace(/^page\./, '').split('.')) cur = cur && typeof cur === 'object' ? (cur as Record<string, unknown>)[k] : undefined;
  return cur === undefined || cur === null ? '' : String(cur);
}

