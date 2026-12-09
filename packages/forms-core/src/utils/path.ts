/**
 * Data paths in Form.io form: `invoice.lines[2].amount`.
 * Segments are strings for object keys and numbers for array indexes.
 * Every write is immutable with structural sharing, so React can compare by reference.
 */

export type PathSegment = string | number;
export type Path = readonly PathSegment[];

const cache = new Map<string, PathSegment[]>();

/** "a.b[2].c" → ["a", "b", 2, "c"]. Also accepts "a.b.2.c" (lodash style). */
export function parsePath(path: string): PathSegment[] {
  if (!path) return [];
  const hit = cache.get(path);
  if (hit) return hit;
  const out: PathSegment[] = [];
  const re = /([^.[\]]+)|\[(\d+)\]|\[["']([^"']*)["']\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(path))) {
    if (m[2] !== undefined) out.push(Number(m[2]));
    else if (m[3] !== undefined) out.push(m[3]);
    else if (/^\d+$/.test(m[1]!)) out.push(Number(m[1]));
    else out.push(m[1]!);
  }
  if (cache.size > 5000) cache.clear();
  cache.set(path, out);
  return out;
}

/** ["a", "b", 2, "c"] → "a.b[2].c" */
export function formatPath(segments: Path): string {
  let out = '';
  for (const s of segments) {
    if (typeof s === 'number') out += `[${s}]`;
    else out += out ? `.${s}` : s;
  }
  return out;
}

export function toSegments(path: string | Path): PathSegment[] {
  return typeof path === 'string' ? parsePath(path) : [...path];
}

export function getIn(obj: unknown, path: Path): unknown {
  let cur: unknown = obj;
  for (const seg of path) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = (cur as Record<PathSegment, unknown>)[seg];
  }
  return cur;
}

export function hasIn(obj: unknown, path: Path): boolean {
  let cur: unknown = obj;
  for (let i = 0; i < path.length; i++) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return false;
    const seg = path[i]!;
    if (!Object.prototype.hasOwnProperty.call(cur, seg)) return false;
    cur = (cur as Record<PathSegment, unknown>)[seg];
  }
  return true;
}

function shallowCopy(value: unknown, nextSeg: PathSegment): Record<PathSegment, unknown> | unknown[] {
  if (Array.isArray(value)) return value.slice();
  if (value && typeof value === 'object') return { ...(value as object) } as Record<PathSegment, unknown>;
  return typeof nextSeg === 'number' ? [] : {};
}

/** Returns a new root with `value` at `path`; untouched branches keep their identity. */
export function setIn<T>(root: T, path: Path, value: unknown): T {
  if (path.length === 0) return value as T;
  if (Object.is(getIn(root, path), value) && hasIn(root, path)) return root;
  const head = shallowCopy(root, path[0]!) as Record<PathSegment, unknown>;
  let cur = head;
  for (let i = 0; i < path.length - 1; i++) {
    const seg = path[i]!;
    const next = shallowCopy(cur[seg], path[i + 1]!) as Record<PathSegment, unknown>;
    cur[seg] = next;
    cur = next;
  }
  cur[path[path.length - 1]!] = value;
  return head as T;
}

/** Removes the key at `path` (Form.io `unset`). Array entries are removed by splice. */
export function unsetIn<T>(root: T, path: Path): T {
  if (path.length === 0 || !hasIn(root, path)) return root;
  const parentPath = path.slice(0, -1);
  const last = path[path.length - 1]!;
  const parent = getIn(root, parentPath);
  let next: unknown;
  if (Array.isArray(parent) && typeof last === 'number') {
    next = parent.slice();
    (next as unknown[]).splice(last, 1);
  } else {
    const { [last]: _removed, ...rest } = parent as Record<PathSegment, unknown>;
    next = rest;
  }
  return parentPath.length ? setIn(root, parentPath, next) : (next as T);
}

/** True when one path is a prefix of the other (a change to either affects the other). */
export function pathsOverlap(a: Path, b: Path): boolean {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function startsWith(path: Path, prefix: Path): boolean {
  if (prefix.length > path.length) return false;
  for (let i = 0; i < prefix.length; i++) if (path[i] !== prefix[i]) return false;
  return true;
}

/** Sets `value` at a dotted path inside `obj`, mutating it (lodash `_.set`): missing levels are created. */
export function setInPlace(obj: unknown, path: string | Path, value: unknown): void {
  const segs = toSegments(path);
  if (!segs.length || !obj || typeof obj !== 'object') return;
  let cur = obj as Record<PathSegment, unknown>;
  for (let i = 0; i < segs.length - 1; i++) {
    const seg = segs[i]!;
    const next = cur[seg];
    if (!next || typeof next !== 'object') cur[seg] = typeof segs[i + 1] === 'number' ? [] : {};
    cur = cur[seg] as Record<PathSegment, unknown>;
  }
  cur[segs[segs.length - 1]!] = value;
}
