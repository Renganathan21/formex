import { createContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type ReactNode, useContext } from 'react';
import type { ComponentSchema, FieldState, FormSchema, Node } from '@formx/forms-core';
import { BuilderContext, Children, Form, RowContext, type BuilderHooks, type ReactComponentRegistry } from '@formx/forms-react';
import { isInside, sampleDataOf, slotsOf, type Address, type Step, type WalkEntry } from './model.js';
import type { EditorTab } from './ComponentEditor.js';

import { IconArrowDown, IconArrowUp, IconBookmark, IconCode, IconCopy, IconEye, IconGrip, IconPencil, IconSettings, IconSwap, IconTrash, IconZap } from '@formx/forms-react';
/**
 * The builder canvas: the real form view draws the form (columns side by side, flex rows,
 * panels, tabs), and the builder hooks put a frame with an edit icon and a toolbar around
 * every component, and drop targets in every list. What you see is how the form renders.
 */
export type Dragged = { kind: 'new'; type: string; title: string } | { kind: 'block'; id: string } | { kind: 'move'; at: Address };

/** What the builder can do to a component. */
export type BuilderAction = 'edit' | 'json' | 'move' | 'drag' | 'copy' | 'remove';

export interface CanvasActions {
  select(id: string | null): void;
  edit(id: string, tab?: EditorTab): void;
  copy(id: string): void;
  /** Save the component (and what is inside it) as a reusable block; absent when blocks are off. */
  saveBlock?(id: string): void;
  /** Whether an action is allowed on a component (builder switches, a component's formx.builder lock). Default: yes. */
  can?(id: string, action: BuilderAction): boolean;
  remove(id: string): void;
  moveBy(id: string, delta: -1 | 1): void;
  /** Drop at a list position: a new component from the palette, or a move. */
  drop(parent: Step[], index: number): void;
  /** The component being dragged, if any. */
  dragging(): Dragged | null;
  /** Where a palette click adds next: a list (an opened tab, a clicked empty area). */
  target?(parent: Step[], label: string): void;
  startMove(at: Address): void;
  endDrag(): void;
}

interface CanvasState {
  byId: Map<string, WalkEntry>;
  /** Whether a component's parent lays its children out horizontally (grid row, row flow). */
  horizontal: Set<string>;
  selectedId: string | null;
  actions: CanvasActions;
  registry: ReactComponentRegistry;
  /** The list a palette click adds to, as a key (see stepsKey). */
  targetKey: string | null;
}

/** A list's identity, for comparing targets. */
export const stepsKey = (steps: Step[]) => steps.map((x) => `${x.index}:${x.slot}`).join('/');

/**
 * A component's toolbar floats above its top-right corner. It is position: fixed and placed from
 * the frame's on-screen box, so a narrow column, a scrolling grid row or a panel never clips it or
 * draws over it; it stays inside the visible canvas.
 */
export function placeBar(bar: HTMLElement) {
  const frame = bar.parentElement;
  const canvas = bar.closest('.vb-canvas');
  if (!frame || !canvas) return;
  const f = frame.getBoundingClientRect();
  const c = canvas.getBoundingClientRect();
  const w = bar.offsetWidth;
  const h = bar.offsetHeight;
  // Above the frame's top edge, its right end 28px in from the frame's right (clear of the gear).
  let top = f.top - h / 2;
  if (top < c.top + 2) top = Math.min(f.top + 2, c.bottom - h - 2);
  let left = f.right - 28 - w;
  left = Math.max(c.left + 4, Math.min(left, c.right - w - 4));
  bar.style.top = `${Math.round(top)}px`;
  bar.style.left = `${Math.round(left)}px`;
}

/** Re-places every toolbar on show: the selected component's, and the hovered one's. */
function placeVisibleBars(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('.vb-f-sel > .vb-f-bar, .vb-f:hover > .vb-f-bar').forEach(placeBar);
}

/** The tab title (role="tab") an event happened on, when it belongs to this frame's own tabs. */
function tabAt(target: EventTarget | null, frame: HTMLElement): { el: HTMLElement; index: number } | null {
  const el = (target as HTMLElement | null)?.closest?.<HTMLElement>('[role="tab"]');
  if (!el || el.closest('.vb-f') !== frame || !el.parentElement) return null;
  return { el, index: [...el.parentElement.children].indexOf(el) };
}

const CanvasCtx = createContext<CanvasState | null>(null);

const addrKey = (a: Address) => `${a.parent.map((s) => `${s.index}:${s.slot}`).join('/')}#${a.index}`;

export function BuilderCanvas({ form, entries, registry, selectedId, actions, targetKey = null }: { form: FormSchema; entries: WalkEntry[]; registry: ReactComponentRegistry; selectedId: string | null; actions: CanvasActions; targetKey?: string | null }) {
  const byId = useMemo(() => new Map(entries.filter((e) => e.c.id).map((e) => [e.c.id as string, e])), [entries]);
  const horizontal = useMemo(() => {
    const byAddr = new Map(entries.map((e) => [addrKey(e.at), e]));
    const out = new Set<string>();
    for (const e of entries) {
      const last = e.at.parent[e.at.parent.length - 1];
      if (!last) continue;
      const parent = byAddr.get(addrKey({ parent: e.at.parent.slice(0, -1), index: last.index }));
      if (!parent) continue;
      const row = (parent.c.formx as { layout?: { direction?: string } } | undefined)?.layout?.direction === 'row';
      if (row || ['datagrid', 'editgrid', 'formxDataSheet'].includes(parent.c.type)) out.add(e.c.id as string);
    }
    return out;
  }, [entries]);

  // The canvas renders the whole form (wizard pages too) with one row in every grid.
  const canvasForm = useMemo<FormSchema>(() => ({ ...form, display: 'form' }), [form]);
  const canvasData = useMemo(() => {
    // Sample API answers first (offers, tables and templates show real content), then one row per grid.
    const data: Record<string, unknown> = sampleDataOf(entries);
    for (const e of entries) {
      if (!['datagrid', 'editgrid', 'formxDataSheet'].includes(e.c.type) || e.grid || !e.tplPath) continue;
      const parts = e.tplPath.split('.');
      let cur: Record<string, unknown> = data;
      for (const p of parts.slice(0, -1)) cur = (cur[p] ??= {}) as Record<string, unknown>;
      cur[parts[parts.length - 1]!] = [{}];
    }
    return data;
  }, [entries]);

  const hooks = useMemo<BuilderHooks>(
    () => ({
      frame: (node, state, rendered) => (
        <Frame key={node.id} node={node} state={state}>
          {rendered}
        </Frame>
      ),
      list: (parent, slot, nodes, opts) => <SlotList parent={parent} slot={slot} nodes={nodes} {...(opts?.horizontal ? { horizontal: true } : {})} />,
      override: (node) => (node.kind === 'array' ? <GridTemplate node={node} /> : undefined),
    }),
    [],
  );

  const state: CanvasState = { byId, horizontal, selectedId, actions, registry, targetKey };
  // Floating toolbars follow scrolling (the canvas or any grid inside it) and layout changes.
  useLayoutEffect(() => placeVisibleBars(), [selectedId, form]);
  useEffect(() => {
    const onMove = () => placeVisibleBars();
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, []);
  return (
    <CanvasCtx.Provider value={state}>
      <BuilderContext.Provider value={hooks}>
        <div className="vb-canvas-form">
          <Form schema={canvasForm} registry={registry} data={canvasData} mode="create" options={{ noAlerts: true }} />
        </div>
      </BuilderContext.Provider>
    </CanvasCtx.Provider>
  );
}

/** Where a slot list lives in the schema: the parent component's steps plus the slot. */
function useSlotSteps(parent: Node | null, slot: string): Step[] | null {
  const st = useContext(CanvasCtx)!;
  if (!parent) return slot === 'root' ? [] : null;
  const e = st.byId.get(parent.schema.id as string);
  return e ? [...e.at.parent, { index: e.at.index, slot }] : null;
}

function SlotList({ parent, slot, nodes, horizontal }: { parent: Node | null; slot: string; nodes: Node[]; horizontal?: boolean }) {
  const steps = useSlotSteps(parent, slot);
  if (nodes.length) return <NodeList nodes={nodes} />;
  if (!steps) return null;
  return <EmptySlot steps={steps} where={slotName(parent, slot)} label={slot === 'root' ? 'Drag components from the left onto the form' : horizontal ? 'Drop fields here: each becomes a column of every row' : 'Drop components here'} />;
}

/** Above this many components in one list, the canvas builds the first ones at once and the rest as it goes. */
const CANVAS_EAGER = 30;

function NodeList({ nodes }: { nodes: Node[] }) {
  // Rendered by the real form view's NodeView via Children → each node frames itself. A long list
  // builds its first sections at once and the rest when idle or scrolled near, so a large form opens fast.
  return <Children nodes={nodes} deferAfter={nodes.length > CANVAS_EAGER + 10 ? CANVAS_EAGER : undefined} />;
}

/** How a list is named in the palette's "Click adds …" line. */
function slotName(parent: Node | null, slot: string): string {
  if (!parent) return 'at the end of the form';
  const title = String(parent.schema.label ?? parent.schema.title ?? parent.schema.legend ?? parent.key);
  const [kind, i] = slot.split('.');
  if (kind === 'tabs') {
    const tab = ((parent.schema.components ?? []) as unknown as Array<{ label?: string }>)[Number(i)];
    return `in the "${tab?.label ?? `Tab ${Number(i) + 1}`}" tab of ${title}`;
  }
  if (kind === 'columns') return `in column ${Number(i) + 1} of ${title}`;
  if (kind === 'table') return `in a cell of ${title}`;
  return `inside ${title}`;
}

function EmptySlot({ steps, label, where }: { steps: Step[]; label: string; where: string }) {
  const st = useContext(CanvasCtx)!;
  const [over, setOver] = useState(false);
  const targeted = st.targetKey === stepsKey(steps);
  return (
    <div
      className={`vb-empty-slot${over ? ' vb-over' : ''}${targeted ? ' vb-targeted' : ''}`}
      // Clicking an empty area makes it where palette clicks add.
      onClick={(e) => {
        e.stopPropagation();
        st.actions.target?.(steps, where);
      }}
      onDragOver={(e) => {
        const d = st.actions.dragging();
        if (!d || (d.kind === 'move' && isInside(d.at, steps))) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        st.actions.drop(steps, 0);
      }}
    >
      {label}
    </div>
  );
}

/** Grids in the builder: their label and one template row of column cells, side by side. */
function GridTemplate({ node }: { node: Node }) {
  const st = useContext(CanvasCtx)!;
  const row0 = node.children.filter((c) => c.rowIndexes[0] === 0);
  const title = st.registry.get(node.type)?.builder?.title ?? node.type;
  return (
    <div className="vb-gridc">
      <div className="vb-gridc-label">
        {String(node.schema.label ?? node.key)} <span className="vb-muted">— {title}, each field is a column</span>
      </div>
      <div className="vb-gridc-row">
        <RowContext.Provider value={row0[0] ?? node}>
          <Children nodes={row0} parent={node} slot="components" horizontal />
        </RowContext.Provider>
      </div>
    </div>
  );
}

type Side = 'before' | 'after' | 'inside' | null;

function Frame({ node, state, children }: { node: Node; state: FieldState; children: ReactNode }) {
  const st = useContext(CanvasCtx)!;
  const [side, setSide] = useState<Side>(null);
  // Dragging over a tab title opens that tab after a moment, so a field can be dropped into it.
  const spring = useRef<{ el: HTMLElement; timer: ReturnType<typeof setTimeout> } | null>(null);
  const endSpring = () => {
    if (!spring.current) return;
    clearTimeout(spring.current.timer);
    spring.current.el.classList.remove('vb-tab-over');
    spring.current = null;
  };
  const id = node.schema.id as string | undefined;
  const entry = id ? st.byId.get(id) : undefined;
  // Grid rows past the first and nested-form internals have no schema of their own here.
  if (!entry || !id || node.rowIndexes[0]! > 0) return <>{children}</>;
  const c = entry.c;
  const slots = slotsOf(c);
  const container = slots.length > 0;
  const horizontal = st.horizontal.has(id);
  const selected = st.selectedId === id;
  const title = String(c.label ?? c.title ?? c.legend ?? c.key);
  const typeTitle = st.registry.get(c.type)?.builder?.title ?? c.type;
  const flags: Array<[string, ReactNode]> = [];
  if (!state.visible) flags.push(['hidden', c.hidden ? 'hidden' : 'hidden by condition']);
  if (c.calculateValue) flags.push(['calc', 'ƒx']);
  if (c.conditional?.json || c.conditional?.when || c.customConditional) flags.push(['cond', <IconEye key="i" />]);
  if (c.logic?.length) flags.push(['logic', <><IconZap />{c.logic.length}</>]);
  if ((c.formx as { sync?: unknown } | undefined)?.sync) flags.push(['sync', <IconSwap key="i" />]);

  const sideFor = (e: DragEvent<HTMLDivElement>): Side => {
    const r = e.currentTarget.getBoundingClientRect();
    const pos = horizontal ? (e.clientX - r.left) / Math.max(r.width, 1) : (e.clientY - r.top) / Math.max(r.height, 1);
    if (!Number.isFinite(pos)) return 'before';
    if (container && slots.length === 1 && pos > 0.25 && pos < 0.75) return 'inside';
    return pos < 0.5 ? 'before' : 'after';
  };
  const tabSteps = (i: number): Step[] => [...entry.at.parent, { index: entry.at.index, slot: `tabs.${i}` }];
  const allowedInto = (steps: Step[]) => {
    const d = st.actions.dragging();
    return !!d && (d.kind !== 'move' || !isInside(d.at, steps));
  };
  const allowed = (s: Side) => {
    const d = st.actions.dragging();
    if (!d) return false;
    if (d.kind !== 'move') return true;
    const target = s === 'inside' ? [...entry.at.parent, { index: entry.at.index, slot: slots[0]!.slot }] : entry.at.parent;
    const same = d.at.index === entry.at.index && d.at.parent.length === entry.at.parent.length && d.at.parent.every((x, i) => x.index === entry.at.parent[i]!.index && x.slot === entry.at.parent[i]!.slot);
    return !same && !isInside(d.at, target);
  };

  const can = (a: BuilderAction) => st.actions.can?.(id, a) ?? true;
  return (
    <div
      className={['vb-f', container ? 'vb-f-container' : 'vb-f-leaf', selected ? 'vb-f-sel' : '', !state.visible ? 'vb-f-hidden' : '', side ? `vb-f-drop-${side}${horizontal ? '-x' : ''}` : ''].filter(Boolean).join(' ')}
      data-vb-id={id}
      data-key={c.key}
      tabIndex={0}
      draggable={can('drag')}
      aria-label={`${typeTitle}: ${title}`}
      onPointerEnter={(e) => {
        const bar = e.currentTarget.querySelector<HTMLElement>(':scope > .vb-f-bar');
        if (bar) placeBar(bar);
        // Leaving a child frame for its parent shows the parent's bar again.
        const parent = e.currentTarget.parentElement?.closest<HTMLElement>('.vb-f');
        const pbar = parent?.querySelector<HTMLElement>(':scope > .vb-f-bar');
        if (pbar && pbar.offsetWidth) placeBar(pbar);
      }}
      onPointerLeave={(e) => {
        const parent = e.currentTarget.parentElement?.closest<HTMLElement>('.vb-f');
        const pbar = parent?.querySelector<HTMLElement>(':scope > .vb-f-bar');
        if (pbar && pbar.offsetWidth) placeBar(pbar);
      }}
      onDragStart={(e) => {
        e.stopPropagation();
        if (!can('drag')) return e.preventDefault();
        st.actions.startMove(entry.at);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', c.key);
      }}
      onDragEnd={() => st.actions.endDrag()}
      onDragOver={(e) => {
        e.stopPropagation();
        const tab = c.type === 'tabs' ? tabAt(e.target, e.currentTarget) : null;
        if (tab && allowedInto(tabSteps(tab.index))) {
          e.preventDefault();
          if (side) setSide(null);
          if (spring.current?.el !== tab.el) {
            endSpring();
            tab.el.classList.add('vb-tab-over');
            spring.current = { el: tab.el, timer: setTimeout(() => tab.el.getAttribute('aria-selected') !== 'true' && tab.el.click(), 450) };
          }
          return;
        }
        endSpring();
        const s = sideFor(e);
        if (!allowed(s)) {
          if (side) setSide(null);
          return;
        }
        e.preventDefault();
        if (s !== side) setSide(s);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) {
          setSide(null);
          endSpring();
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        endSpring();
        // Dropped on a tab's title: added at the end of that tab.
        const tab = c.type === 'tabs' ? tabAt(e.target, e.currentTarget) : null;
        if (tab) {
          setSide(null);
          if (allowedInto(tabSteps(tab.index))) st.actions.drop(tabSteps(tab.index), Number.MAX_SAFE_INTEGER);
          return;
        }
        const s = sideFor(e);
        setSide(null);
        if (!allowed(s)) return;
        if (s === 'inside') st.actions.drop([...entry.at.parent, { index: entry.at.index, slot: slots[0]!.slot }], Number.MAX_SAFE_INTEGER);
        else st.actions.drop(entry.at.parent, entry.at.index + (s === 'after' ? 1 : 0));
      }}
      onClick={(e) => {
        e.stopPropagation();
        const tab = c.type === 'tabs' ? tabAt(e.target, e.currentTarget) : null;
        st.actions.select(id);
        // Opening a tab makes it where palette clicks add.
        if (tab) {
          const label = ((c.components ?? []) as unknown as Array<{ label?: string }>)[tab.index]?.label ?? `Tab ${tab.index + 1}`;
          st.actions.target?.(tabSteps(tab.index), `in the "${label}" tab of ${title}`);
        }
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (can('edit')) st.actions.edit(id);
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' && can('edit')) {
          e.preventDefault();
          st.actions.edit(id);
        } else if (e.key === 'Delete' && can('remove')) {
          e.preventDefault();
          st.actions.remove(id);
        } else if (e.altKey && can('move') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault();
          st.actions.moveBy(id, e.key === 'ArrowUp' ? -1 : 1);
        }
      }}
      onFocus={(e) => {
        if (e.target === e.currentTarget) st.actions.select(id);
      }}
    >
      {can('edit') && <button
        type="button"
        className="vb-f-gear"
        title={`Edit ${title}`}
        aria-label={`Edit ${title}`}
        onClick={(e) => {
          e.stopPropagation();
          st.actions.edit(id);
        }}
      >
        <IconSettings />
      </button>}
      <div className="vb-f-bar" onClick={(e) => e.stopPropagation()}>
        {can('drag') && (
          <span className="vb-f-handle" title="Drag to move" aria-hidden="true">
            <IconGrip />
          </span>
        )}
        <span className="vb-f-type">{typeTitle}</span>
        <span className="vb-f-key">{c.key}</span>
        {flags.map(([k, t]) => (
          <span key={k} className={`vb-f-flag vb-ff-${k}`}>
            {t}
          </span>
        ))}
        {can('edit') && (
          <button type="button" className="vb-f-btn" title="Edit settings" aria-label={`Edit ${title}`} onClick={() => st.actions.edit(id)}>
            <IconPencil />
          </button>
        )}
        {can('json') && (
          <button type="button" className="vb-f-btn" title="Edit JSON" aria-label={`Edit JSON of ${title}`} onClick={() => st.actions.edit(id, 'json')}>
            <IconCode />
          </button>
        )}
        {can('move') && (
          <>
            <button type="button" className="vb-f-btn" title="Move up" aria-label={`Move ${title} up`} onClick={() => st.actions.moveBy(id, -1)}>
              <IconArrowUp />
            </button>
            <button type="button" className="vb-f-btn" title="Move down" aria-label={`Move ${title} down`} onClick={() => st.actions.moveBy(id, 1)}>
              <IconArrowDown />
            </button>
          </>
        )}
        {can('copy') && (
          <button type="button" className="vb-f-btn" title="Duplicate" aria-label={`Duplicate ${title}`} onClick={() => st.actions.copy(id)}>
            <IconCopy />
          </button>
        )}
        {st.actions.saveBlock && (
          <button type="button" className="vb-f-btn" title="Save as a reusable block" aria-label={`Save ${title} as a reusable block`} onClick={() => st.actions.saveBlock?.(id)}>
            <IconBookmark />
          </button>
        )}
        {can('remove') && (
          <button type="button" className="vb-f-btn vb-f-del" title="Remove" aria-label={`Remove ${title}`} onClick={() => st.actions.remove(id)}>
            <IconTrash />
          </button>
        )}
      </div>
      <div className="vb-f-body">{children}</div>
    </div>
  );
}

export type { ComponentSchema };
