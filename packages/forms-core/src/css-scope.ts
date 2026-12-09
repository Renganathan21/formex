/**
 * Scoped custom CSS. Authors paste CSS into a form (Form settings → Custom CSS) or into an HTML
 * element's <style> block. Left alone, that CSS is global: `.btn { … }` or `body { … }` restyles
 * the application around the form. scopeCss rewrites every selector so it can only match inside
 * one form: `.panel-first h3` becomes `.formx-scope-x .panel-first h3`.
 *
 * Rules:
 * - Each selector is prefixed with the scope. `html`, `body`, `:root`, `:host`, `.formio-form`
 *   and `.vf-form` at the start of a selector mean the form itself (`body { font-size: 13px }`
 *   styles the form, not the page). A leading `&` is the form too.
 * - @media, @supports, @container and @layer blocks are scoped inside.
 * - @keyframes names get the scope id as a suffix, and `animation` / `animation-name` in the same
 *   CSS follow, so two forms' "fade" animations do not collide with each other or the page.
 * - @font-face is kept (fonts are global by nature and harmless).
 * - @import, @charset, @namespace, @page and unknown block at-rules are dropped, with a note:
 *   they would load or change global CSS.
 *
 * The scope selector is added in front, so author rules are one class more specific than the
 * library's own `.vf-…` rules and win over them, as Form.io custom CSS did.
 */

export interface ScopeCssOptions {
  /** The selector every rule is placed under, e.g. ".formx-scope-r1". */
  scope: string;
  /** A short id appended to @keyframes names. Default: derived from the scope. */
  id?: string;
}

export interface ScopedCss {
  css: string;
  /** What was changed or removed and why, for the builder to show. */
  notes: string[];
}

const ROOT_TOKEN = /^(?:html|body|:root|:host|\.formio-form|\.vf-form)(?![\w-])/i;
const BLOCK_AT = new Set(['media', 'supports', 'container', 'layer', 'document', '-moz-document']);
const DROPPED = new Set(['import', 'charset', 'namespace', 'page']);

/** A class name made from any text: letters, digits, "-" and "_" only. */
export function cssScopeClass(id: string): string {
  return `formx-scope-${id.replace(/[^\w-]/g, '') || 'form'}`;
}

/** Index of the next top-level stop character, skipping comments, strings and brackets. */
function scan(src: string, from: number, stops: string): number {
  let depth = 0;
  for (let i = from; i < src.length; i++) {
    const ch = src[i]!;
    if (ch === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end < 0 ? src.length : end + 1;
    } else if (ch === '"' || ch === "'") {
      for (i++; i < src.length && src[i] !== ch; i++) if (src[i] === '\\') i++;
    } else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    else if (depth === 0 && stops.includes(ch)) return i;
  }
  return src.length;
}

/** The index just past the `}` matching the `{` at `open`. */
function matchBrace(src: string, open: number): number {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const at = scan(src, i, '{}');
    if (at >= src.length) return src.length;
    if (src[at] === '{') depth++;
    else if (--depth === 0) return at + 1;
    i = at;
  }
  return src.length;
}

/** Splits on top-level commas. */
function splitList(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (;;) {
    const at = scan(text, start, ',');
    out.push(text.slice(start, at));
    if (at >= text.length) return out;
    start = at + 1;
  }
}

const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');

function scopeSelector(sel: string, scope: string): string {
  let s = sel.trim();
  if (!s) return '';
  if (s.startsWith('&')) return scope + s.slice(1);
  let matched = false;
  for (let m = ROOT_TOKEN.exec(s); m; m = ROOT_TOKEN.exec(s)) {
    matched = true;
    s = s.slice(m[0].length);
    // `html body .x`: several root tokens in a row all mean the form.
    if (!/^\s/.test(s)) break;
    const next = s.trimStart();
    if (!ROOT_TOKEN.test(next)) break;
    s = next;
  }
  if (!matched) return `${scope} ${s}`;
  if (!s.trim()) return scope;
  return /^[.#[:]/.test(s) ? scope + s : `${scope} ${s.trimStart()}`;
}

function renameAnimations(body: string, names: Map<string, string>): string {
  if (!names.size) return body;
  return body.replace(/(animation(?:-name)?\s*:)([^;}]*)/gi, (_m, prop: string, value: string) =>
    prop + value.replace(/-?[A-Za-z_][\w-]*/g, (word) => names.get(word) ?? word),
  );
}

export function scopeCss(css: string, options: ScopeCssOptions): ScopedCss {
  const notes: string[] = [];
  const scope = options.scope;
  const id = (options.id ?? scope).replace(/[^\w-]/g, '');
  const src = String(css ?? '');
  const keyframes = new Map<string, string>();
  for (const m of src.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)/gi)) keyframes.set(m[1]!, `${m[1]!}-${id}`);

  const block = (from: number, to: number): string => {
    let out = '';
    let i = from;
    while (i < to) {
      const stop = Math.min(scan(src, i, '{};'), to);
      const prelude = stripComments(src.slice(i, stop)).trim();
      if (stop >= to || src[stop] === '}') {
        // Trailing text with no block: not a rule.
        if (prelude) notes.push(`Ignored "${prelude.slice(0, 40)}": it is not a complete rule.`);
        return out;
      }
      if (src[stop] === ';') {
        const at = /^@([\w-]+)/.exec(prelude);
        if (at && at[1]!.toLowerCase() === 'layer') out += `${prelude};\n`;
        else if (at) notes.push(`Removed @${at[1]!}: it would load or change CSS outside this form.`);
        else if (prelude) notes.push(`Ignored "${prelude.slice(0, 40)}": declarations must be inside a rule.`);
        i = stop + 1;
        continue;
      }
      const end = Math.min(matchBrace(src, stop), to);
      const inner = [stop + 1, end - 1] as const;
      const at = /^@(-?[\w-]+)/.exec(prelude);
      if (at) {
        const name = at[1]!.toLowerCase();
        if (BLOCK_AT.has(name)) out += `${prelude} {\n${block(inner[0], inner[1])}}\n`;
        else if (name === 'keyframes' || name === '-webkit-keyframes') {
          const kf = /^@[\w-]+\s+([\w-]+)/.exec(prelude)?.[1] ?? '';
          out += `@${at[1]!} ${keyframes.get(kf) ?? kf} {${src.slice(inner[0], inner[1])}}\n`;
        } else if (name === 'font-face' || name === 'property' || name === 'counter-style') out += `${prelude} {${src.slice(inner[0], inner[1])}}\n`;
        else notes.push(`Removed @${at[1]!}${DROPPED.has(name) ? '' : ' (not supported in form CSS)'}: it would change CSS outside this form.`);
      } else if (prelude) {
        const selectors = splitList(prelude).map((x) => scopeSelector(x, scope)).filter(Boolean);
        if (selectors.length) out += `${selectors.join(', ')} {${renameAnimations(src.slice(inner[0], inner[1]), keyframes)}}\n`;
      }
      i = end;
    }
    return out;
  };

  return { css: block(0, src.length), notes };
}

/**
 * Pulls <style> blocks out of HTML so they can be scoped, and drops stylesheet links (they would
 * load CSS for the whole page). Returns the HTML without them and the CSS found.
 */
export function extractStyles(html: string): { html: string; css: string; notes: string[] } {
  const notes: string[] = [];
  if (typeof html !== 'string' || !/<(?:style|link)\b/i.test(html)) return { html, css: '', notes };
  const css: string[] = [];
  let out = html.replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_m, body: string) => {
    css.push(body);
    return '';
  });
  out = out.replace(/<link\b[^>]*\brel\s*=\s*["']?stylesheet[^>]*>/gi, () => {
    notes.push('Removed a stylesheet <link>: it would style the whole page. Paste the CSS in a <style> block or in Form settings → Custom CSS instead.');
    return '';
  });
  return { html: out, css: css.join('\n'), notes };
}
