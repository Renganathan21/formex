import { parsePath, type PathSegment } from '../utils/path.js';

/**
 * A dependency of an expression (spec 8.4 rule 4):
 *  - { scope: "data", path }  a path from the form root; path [] = all data
 *  - { scope: "row", path }   a path inside the nearest row; path [] = the whole row
 *  - "*"                      unknown: the expression re-runs on every change
 */
export type Dep = { scope: 'data' | 'row'; path: PathSegment[] } | '*';

/** Where screen-only state lives in the data (`page.x` = data.$page.x); never submitted. */
export const PAGE_KEY = '$page';

/** Context variables that are not data and never make an expression stale. */
const NON_DATA_ROOTS = new Set([
  'value', 'input', 'component', 'rowIndex', 'mode', 'config', 'user', 'token', 'options', 'params',
  'show', 'valid', 'result', 'values', 'schema', 'moment', '_', 'fn', 'utils', 'util', 'item',
]);

/** Turns JSON Logic var paths / declared deps ("data.lines.0.qty", "row.price") into Deps. */
export function normalizeLogicDeps(paths: string[]): Dep[] {
  const out: Dep[] = [];
  for (const p of paths) {
    if (p === '*') return ['*'];
    if (p === '') return ['*'];
    const segs = p
      .replace(/\[\*\]/g, '')
      .split('.')
      .filter(Boolean)
      .map((s) => (/^\d+$/.test(s) ? Number(s) : s));
    const [root, ...rest] = segs;
    if (root === 'data' || root === 'row') out.push({ scope: root, path: rest });
    else if (root === 'page') out.push({ scope: 'data', path: [PAGE_KEY, ...rest] });
    else if (typeof root === 'string' && NON_DATA_ROOTS.has(root)) continue;
    // A bare field name in declared deps means a data key (Form.io lookup order handles scope).
    else if (typeof root === 'string' && segs.length >= 1 && !['rows', 'parentRow', 'form', 'submission', 'instance', 'self', 'parent'].includes(root)) {
      out.push({ scope: 'data', path: segs });
    } else return ['*'];
  }
  return out;
}

/** References that let JS reach data the scan cannot see. */
// Only free identifiers count: `data.form` or `row.rows` are ordinary data reads.
const DYNAMIC = /(?<![.\w$])(instance|self|parent|form|submission|utils|util|this|eval|Function|rows|parentRow|getComponent)\b/;

/**
 * Static scan of a JS expression for data.x / row.x / data['x'] reads.
 * Falls back to "*" when the code can reach data some other way (spec 8.4 rule 4).
 */
export function inferJsDeps(code: string): Dep[] {
  const src = stripStringsAndComments(code);
  if (DYNAMIC.test(src)) return ['*'];
  const deps: Dep[] = [];
  const re = /\b(data|row|page)\b((?:\s*(?:\?\.|\.)\s*[A-Za-z_$][\w$]*|\s*\[\s*(?:'[^']*'|"[^"]*"|\d+)\s*\])*)(\s*\[)?(\s*\()?/g;
  // The scan runs on the original code so quoted keys survive; positions match stripped code.
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    if (src.slice(m.index, m.index + m[1]!.length) !== m[1]) continue; // inside a string or comment
    // page.x is screen state at data.$page.x; only the free variable counts (not data.page).
    const isPage = m[1] === 'page';
    if (isPage && /[.\w$]/.test(code[m.index - 1] ?? '')) continue;
    const scope = isPage ? 'data' : (m[1] as 'data' | 'row');
    if (m[3]) return ['*']; // data[someVariable]: dynamic key
    const chain = m[2] ?? '';
    const path: PathSegment[] = isPage ? [PAGE_KEY] : [];
    const segRe = /(?:\?\.|\.)\s*([A-Za-z_$][\w$]*)|\[\s*(?:'([^']*)'|"([^"]*)"|(\d+))\s*\]/g;
    let s: RegExpExecArray | null;
    while ((s = segRe.exec(chain))) {
      if (s[1] !== undefined) path.push(s[1]);
      else if (s[4] !== undefined) path.push(Number(s[4]));
      else path.push((s[2] ?? s[3])!);
    }
    // A call on the last segment is a method on the value: data.name.trim() depends on data.name.
    if (m[4] && path.length && typeof path[path.length - 1] === 'string') path.pop();
    deps.push({ scope, path });
  }
  return dedupe(deps);
}

function dedupe(deps: Dep[]): Dep[] {
  const seen = new Set<string>();
  return deps.filter((d) => {
    const k = d === '*' ? '*' : `${d.scope}:${d.path.join('.')}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Replaces string literals and comments with spaces, keeping character positions. */
function stripStringsAndComments(code: string): string {
  return code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, (m) => ' '.repeat(m.length));
}

/** Parses a trigger path from formx.triggers / redrawOn (spec 8.8 path rules). */
export function parseTriggerPath(p: string): { kind: 'self' | 'any' | 'row' | 'column' | 'nearest'; path: PathSegment[] } {
  if (p === 'self') return { kind: 'self', path: [] };
  if (p === 'data' || p === '') return { kind: 'any', path: [] };
  const clean = p.startsWith('data.') ? p.slice(5) : p;
  if (clean.startsWith('row.')) return { kind: 'row', path: parsePath(clean.slice(4)) };
  if (clean.includes('[*]')) {
    const [col, field] = clean.split('[*]');
    return { kind: 'column', path: [...parsePath(col!), ...parsePath((field ?? '').replace(/^\./, ''))] };
  }
  return { kind: 'nearest', path: parsePath(clean) };
}
