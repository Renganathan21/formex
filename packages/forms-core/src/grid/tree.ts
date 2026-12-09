/**
 * Tree rows for tree grids: nested (each row's `children` list) or flat (rows point to their
 * parent by id). Plain functions, no UI: build, flatten what is expanded, filter keeping the
 * parents of matches, and roll values up to parents.
 */
export interface TreeOptions {
  /** Field with a row's child rows (nested data). Default "children". */
  childrenKey?: string;
  /** Flat data: the row's id and its parent's id. */
  idKey?: string;
  parentKey?: string;
}

export interface TreeNode<T = Record<string, unknown>> {
  id: string;
  row: T;
  depth: number;
  children: Array<TreeNode<T>>;
  parent: TreeNode<T> | null;
}

export interface FlatTreeRow<T = Record<string, unknown>> {
  node: TreeNode<T>;
  /** 1-based position among its siblings, and how many siblings (aria-posinset / setsize). */
  pos: number;
  size: number;
}

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));

/** Builds the tree. Ids: idKey when given, else the position path ("0.2.1"). */
export function buildTree<T extends Record<string, unknown>>(rows: readonly T[] | undefined, opts: TreeOptions = {}): Array<TreeNode<T>> {
  const list = Array.isArray(rows) ? rows : [];
  if (opts.parentKey) {
    const idKey = opts.idKey ?? 'id';
    const byId = new Map<string, TreeNode<T>>();
    const nodes = list.map((row, i): TreeNode<T> => ({ id: str(row[idKey]) || String(i), row, depth: 0, children: [], parent: null }));
    nodes.forEach((n) => byId.set(n.id, n));
    const roots: Array<TreeNode<T>> = [];
    for (const n of nodes) {
      const p = byId.get(str(n.row[opts.parentKey]));
      // A missing parent, or one that would make a loop, puts the row at the top.
      let loop = false;
      for (let a: TreeNode<T> | null | undefined = p; a; a = a.parent) if (a === n) loop = true;
      if (p && p !== n && !loop) {
        n.parent = p;
        p.children.push(n);
      } else roots.push(n);
    }
    const setDepth = (ns: Array<TreeNode<T>>, d: number) => ns.forEach((n) => ((n.depth = d), setDepth(n.children, d + 1)));
    setDepth(roots, 0);
    return roots;
  }
  const childrenKey = opts.childrenKey ?? 'children';
  const make = (items: readonly T[], depth: number, parent: TreeNode<T> | null, prefix: string): Array<TreeNode<T>> =>
    items.map((row, i) => {
      const id = opts.idKey && str(row[opts.idKey]) ? str(row[opts.idKey]) : prefix ? `${prefix}.${i}` : String(i);
      const node: TreeNode<T> = { id, row, depth, children: [], parent };
      const kids = row?.[childrenKey];
      if (Array.isArray(kids)) node.children = make(kids as T[], depth + 1, node, id);
      return node;
    });
  return make(list, 0, null, '');
}

/** The rows on screen: every root, and the children of expanded rows, in order. */
export function flattenTree<T>(roots: Array<TreeNode<T>>, expanded: ReadonlySet<string>): Array<FlatTreeRow<T>> {
  const out: Array<FlatTreeRow<T>> = [];
  const walk = (ns: Array<TreeNode<T>>) =>
    ns.forEach((node, i) => {
      out.push({ node, pos: i + 1, size: ns.length });
      if (node.children.length && expanded.has(node.id)) walk(node.children);
    });
  walk(roots);
  return out;
}

/**
 * Keeps rows that match and the rows above them (so a match is shown in place); `open` lists
 * the parents to expand so every match is visible.
 */
export function filterTree<T>(roots: Array<TreeNode<T>>, matches: (row: T) => boolean): { roots: Array<TreeNode<T>>; open: Set<string> } {
  const open = new Set<string>();
  const keep = (ns: Array<TreeNode<T>>, parent: TreeNode<T> | null): Array<TreeNode<T>> => {
    const out: Array<TreeNode<T>> = [];
    for (const n of ns) {
      const copy: TreeNode<T> = { ...n, parent, children: [] };
      copy.children = keep(n.children, copy);
      if (copy.children.length) open.add(n.id);
      if (matches(n.row) || copy.children.length) out.push(copy);
    }
    return out;
  };
  return { roots: keep(roots, null), open };
}

export type RollupKind = 'sum' | 'count' | 'min' | 'max' | 'avg';

/**
 * A value per row with parents summarising their children: sum, count (of leaves), min, max or
 * avg (of leaves). A parent's own value is ignored when it has children.
 */
export function rollup<T>(roots: Array<TreeNode<T>>, valueOf: (row: T) => unknown, kind: RollupKind = 'sum'): Map<string, number | null> {
  const out = new Map<string, number | null>();
  const leafValues = (n: TreeNode<T>): number[] => {
    if (!n.children.length) {
      const v = valueOf(n.row);
      const num = typeof v === 'number' ? v : v === '' || v === null || v === undefined ? NaN : Number(v);
      const vals = Number.isFinite(num) ? [num] : [];
      out.set(n.id, vals.length ? vals[0]! : null);
      return vals;
    }
    const all = n.children.flatMap(leafValues);
    let v: number | null = null;
    if (kind === 'count') v = all.length;
    else if (all.length) v = kind === 'sum' ? all.reduce((a, b) => a + b, 0) : kind === 'min' ? Math.min(...all) : kind === 'max' ? Math.max(...all) : all.reduce((a, b) => a + b, 0) / all.length;
    out.set(n.id, v);
    return all;
  };
  roots.forEach(leafValues);
  return out;
}

/** Every id that has children (for "expand all"). */
export function parentIds<T>(roots: Array<TreeNode<T>>): Set<string> {
  const out = new Set<string>();
  const walk = (ns: Array<TreeNode<T>>) => ns.forEach((n) => n.children.length && (out.add(n.id), walk(n.children)));
  walk(roots);
  return out;
}
