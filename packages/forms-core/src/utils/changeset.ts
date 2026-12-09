import type { PathSegment } from './path.js';

/**
 * The set of paths changed in one pass, indexed as a prefix tree so "does this change
 * affect path P?" costs O(depth of P) instead of O(number of changes). A bulk update
 * of 6,000 cells followed by 6,000 dependency checks stays linear.
 */
interface TrieNode {
  children: Map<PathSegment, TrieNode>;
  /** A changed path ends here. */
  terminal: boolean;
  /** Number of changed paths ending at or below this node. */
  count: number;
}

export interface ChangeSet {
  readonly size: number;
  readonly paths: readonly PathSegment[][];
  /** A changed path is a prefix of `p`, equal to it, or lies under it. */
  overlaps(p: readonly PathSegment[]): boolean;
  /** `p` itself is a changed path (e.g. a whole grid array was replaced). */
  hasExact(p: readonly PathSegment[]): boolean;
  /** Number of changed paths that overlap `p`. */
  countOverlapping(p: readonly PathSegment[]): number;
  /** Changed paths with row indexes removed ("lines.amount"), for column triggers. */
  templates(): Set<string>;
  /** The template of each of `paths`, in the same order. */
  pathTemplates(): readonly string[];
}

const newNode = (): TrieNode => ({ children: new Map(), terminal: false, count: 0 });

export function createChangeSet(paths: readonly PathSegment[][]): ChangeSet {
  const root = newNode();
  const unique: PathSegment[][] = [];
  for (const p of paths) {
    let cur = root;
    const seen: TrieNode[] = [cur];
    for (const seg of p) {
      let next = cur.children.get(seg);
      if (!next) cur.children.set(seg, (next = newNode()));
      cur = next;
      seen.push(cur);
    }
    if (cur.terminal) continue;
    cur.terminal = true;
    for (const n of seen) n.count++;
    unique.push(p);
  }
  let tpl: Set<string> | undefined;
  let perPath: string[] | undefined;

  const walk = (p: readonly PathSegment[]): { node: TrieNode | undefined; prefixHits: number } => {
    let cur: TrieNode | undefined = root;
    let prefixHits = root.terminal ? 1 : 0;
    for (const seg of p) {
      cur = cur.children.get(seg);
      if (!cur) return { node: undefined, prefixHits };
      if (cur.terminal) prefixHits++;
    }
    return { node: cur, prefixHits };
  };

  return {
    size: unique.length,
    paths: unique,
    overlaps(p) {
      const { node, prefixHits } = walk(p);
      return prefixHits > 0 || (!!node && node.count > 0);
    },
    hasExact(p) {
      const { node } = walk(p);
      return !!node?.terminal;
    },
    countOverlapping(p) {
      const { node, prefixHits } = walk(p);
      // Terminals on the way down count once; the subtree count includes the node itself.
      return node ? prefixHits - (node.terminal ? 1 : 0) + node.count : prefixHits;
    },
    templates() {
      tpl ??= new Set(this.pathTemplates());
      return tpl;
    },
    pathTemplates() {
      perPath ??= unique.map((p) => p.filter((s) => typeof s === 'string').join('.'));
      return perPath;
    },
  };
}
