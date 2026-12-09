import type { ComponentDefinition, ComponentKind, ComponentRegistry } from '../registry/registry.js';
import { inferKind } from '../registry/registry.js';
import type { ComponentSchema } from '../types.js';
import { getIn, type PathSegment } from '../utils/path.js';

/**
 * A component instance. Form.io separates the component tree (layout) from the data tree
 * (spec section 6); a node carries both views. Grids produce one node per row per child.
 * Nodes are plain objects rebuilt from (schema, data); per-node runtime state lives in the
 * engine, keyed by `id`, so it survives rebuilds.
 */
export interface Node {
  /** Stable identity: full layout path + data path. */
  id: string;
  key: string;
  type: string;
  kind: ComponentKind;
  def: ComponentDefinition;
  /** Schema with defaults (shared by every row instance of the same component). */
  schema: ComponentSchema;
  /** Data path; [] for layout and content components. */
  path: PathSegment[];
  /** Formatted data path ("invoice.lines[2].amount"); "" for layout. */
  pathStr: string;
  /** Data path with row indexes removed ("invoice.lines.amount"): one per component, not per row. */
  templatePath: string;
  /** Layout path incl. layout keys, no row indexes ("page1.panel1.invoice.lines.amount"). */
  fullPath: string;
  parent: Node | undefined;
  children: Node[];
  /** Enclosing row objects, innermost first (datagrid/editgrid row, datamap entry, container). */
  rowScopes: PathSegment[][];
  /** Row indexes of enclosing array rows, innermost first. */
  rowIndexes: number[];
  /** Root of the data this node's expressions see as `data` (nested forms start a new root). */
  dataRoot: PathSegment[];
  /** Render order across the whole tree. */
  order: number;
}

export interface Tree {
  root: Node[];
  /** Every node in render order. */
  all: Node[];
  byId: Map<string, Node>;
  /** Data path string → node (input and data-container nodes only). */
  byPath: Map<string, Node>;
  /** Template path → schema, for resolving references by key or path. */
  templates: Map<string, ComponentSchema>;
  /** Paths of array and map nodes: the tree is rebuilt when their rows or entries change. */
  structural: Set<string>;
}

export function kindFor(schema: ComponentSchema, def: ComponentDefinition): ComponentKind {
  return def.unknown ? inferKind(schema) : def.kind;
}

/** Whether the node writes data at its own path. */
export function hasData(kind: ComponentKind): boolean {
  return kind !== 'layout' && kind !== 'content';
}

interface BuildCtx {
  scope: PathSegment[];
  /** formatPath(scope), built up segment by segment. */
  scopeStr: string;
  /** Template of the scope below dataRoot ("lines"), and whether it has any part. */
  tplPrefix: string;
  tplParts: boolean;
  rowScopes: PathSegment[][];
  rowIndexes: number[];
  dataRoot: PathSegment[];
  fullPrefix: string;
  parent: Node | undefined;
}

export function buildTree(components: ComponentSchema[], data: unknown, registry: ComponentRegistry): Tree {
  const tree: Tree = { root: [], all: [], byId: new Map(), byPath: new Map(), templates: new Map(), structural: new Set() };
  let order = 0;

  // What is the same for every row instance of a component, worked out once per schema.
  interface SchemaInfo {
    def: ComponentDefinition;
    kind: ComponentKind;
    key: string;
    keySegs: PathSegment[];
    /** The key's segments joined as a template ("address.street"). */
    keyTpl: string;
    data: boolean;
    childLists: ComponentSchema[][];
  }
  const infos = new Map<ComponentSchema, SchemaInfo>();
  const infoOf = (schema: ComponentSchema): SchemaInfo => {
    let info = infos.get(schema);
    if (!info) {
      const def = registry.get(schema.type);
      const kind = kindFor(schema, def);
      const key = schema.key ?? '';
      const keySegs = keySegments(key);
      info = { def, kind, key, keySegs, keyTpl: keySegs.join('.'), data: hasData(kind) && !!key, childLists: def.children?.(schema) ?? [] };
      infos.set(schema, info);
    }
    return info;
  };

  const visit = (list: ComponentSchema[], ctx: BuildCtx, out: Node[]) => {
    for (const schema of list ?? []) {
      if (!schema || typeof schema !== 'object') continue;
      const { def, kind, key, keySegs, keyTpl, data: withData, childLists } = infoOf(schema);
      const path = withData ? [...ctx.scope, ...keySegs] : [];
      const fullPath = ctx.fullPrefix ? `${ctx.fullPrefix}.${key}` : key;
      const pathStr = withData ? appendPath(ctx.scopeStr, keySegs) : '';
      const templatePath = withData ? (ctx.tplParts ? `${ctx.tplPrefix}.${keyTpl}` : keyTpl) : '';
      const node: Node = {
        // Components without data (content, layout, buttons) inside a grid row get that row's
        // path, so each row's copy is its own node (templates such as {{ row.x }} differ per row).
        id: `${fullPath}#${pathStr || (ctx.rowScopes.length ? `${ctx.scopeStr}~` : '')}`,
        key,
        type: schema.type,
        kind,
        def,
        schema,
        path,
        pathStr,
        templatePath,
        fullPath,
        parent: ctx.parent,
        children: [],
        rowScopes: ctx.rowScopes,
        rowIndexes: ctx.rowIndexes,
        dataRoot: ctx.dataRoot,
        order: order++,
      };
      // Duplicate ids (same key twice at one scope) collide; later wins, like Form.io data.
      tree.byId.set(node.id, node);
      tree.all.push(node);
      out.push(node);
      if (hasData(kind) && key) {
        tree.byPath.set(pathStr, node);
        if (!tree.templates.has(node.templatePath)) tree.templates.set(node.templatePath, schema);
      }
      // Also index by key alone for Form.io's "first match by key" lookups.
      if (key && !tree.templates.has(`#key:${key}`)) tree.templates.set(`#key:${key}`, schema);

      const base = { fullPrefix: fullPath, parent: node };
      // Children of a data component see its path as their scope.
      const below = { scopeStr: pathStr, tplPrefix: templatePath, tplParts: withData };
      switch (kind) {
        case 'layout':
          for (const l of childLists) visit(l, { ...ctx, ...base }, node.children);
          break;
        case 'container':
          for (const l of childLists) visit(l, { ...ctx, ...base, ...below, scope: path, rowScopes: [path, ...ctx.rowScopes] }, node.children);
          break;
        case 'form': {
          // Nested form: children see their own `data` (spec section 6, rule 4).
          const inner = [...path, 'data'];
          const innerStr = appendPath(pathStr, ['data']);
          for (const l of childLists) visit(l, { ...ctx, ...base, scope: inner, scopeStr: innerStr, tplPrefix: '', tplParts: false, rowScopes: [inner], rowIndexes: [], dataRoot: inner }, node.children);
          break;
        }
        case 'array': {
          tree.structural.add(pathStr);
          const rows = getIn(data, path);
          const count = Array.isArray(rows) ? rows.length : 0;
          for (let i = 0; i < count; i++) {
            const rowPath = [...path, i];
            const rowStr = `${pathStr}[${i}]`;
            for (const l of childLists) {
              visit(l, { ...ctx, ...base, ...below, scope: rowPath, scopeStr: rowStr, rowScopes: [rowPath, ...ctx.rowScopes], rowIndexes: [i, ...ctx.rowIndexes] }, node.children);
            }
          }
          break;
        }
        case 'map': {
          tree.structural.add(pathStr);
          const obj = getIn(data, path);
          const entries = obj && typeof obj === 'object' ? Object.keys(obj as object) : [];
          const valueSchema = schema.valueComponent;
          if (valueSchema) {
            entries.forEach((entryKey, i) => {
              visit([{ ...valueSchema, key: entryKey }], { ...ctx, ...base, ...below, scope: path, rowScopes: [path, ...ctx.rowScopes], rowIndexes: [i, ...ctx.rowIndexes] }, node.children);
            });
          }
          break;
        }
        default:
          break;
      }
    }
  };

  visit(components, { scope: [], scopeStr: '', tplPrefix: '', tplParts: false, rowScopes: [[]], rowIndexes: [], dataRoot: [], fullPrefix: '', parent: undefined }, tree.root);
  return tree;
}

/** formatPath(prefix segments + segs), given formatPath(prefix segments). */
function appendPath(prefix: string, segs: PathSegment[]): string {
  let out = prefix;
  for (const s of segs) {
    if (typeof s === 'number') out += `[${s}]`;
    else out += out ? `.${s}` : s;
  }
  return out;
}

/** A key may itself contain dots ("address.street" style keys write nested data in Form.io). */
function keySegments(key: string): PathSegment[] {
  return key.includes('.') ? key.split('.') : [key];
}
