import { createElement, useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, useContext } from 'react';
import { scopeCss } from '@formx/forms-core';
import { BuilderContext } from '../builder.js';
import { IconCode } from '../icons.js';
import type { ComponentSchema, Node } from '@formx/forms-core';
import { defineComponent, type ComponentRenderProps } from '../registry.js';
import { Children, childrenOf, Html, useText } from '../render.js';
import { RowContext, useFormContext } from '../context.js';

/** Layout components write no data; children write to the parent scope (spec section 5). */

/** The component's own classes plus its customClass (Form.io puts customClass on every component). */
const withCustom = (base: string, schema: ComponentSchema) => (schema.customClass ? `${base} ${String(schema.customClass)}` : base);

/**
 * Content that is not shown (a collapsed panel, an inactive tab) is built when first opened
 * and kept afterwards. Field state, validation and calculations live in the engine, so
 * unopened fields still count; set `lazyMount: false` in form options to build everything.
 */
function useBuiltOnce(open: boolean): boolean {
  const { options } = useFormContext();
  const [built, setBuilt] = useState(open);
  // Adjusting state while rendering (React's documented pattern): no extra effect pass.
  if (open && !built) setBuilt(true);
  return built || open || options.lazyMount === false;
}

function Panel({ node, state }: ComponentRenderProps) {
  const schema = state.schema;
  const title = useText(schema.title ?? schema.label, node);
  const collapsible = !!schema.collapsible;
  const [collapsed, setCollapsed] = useState(!!schema.collapsed);
  const built = useBuiltOnce(!collapsed);
  const bodyId = useId();
  const { reveal } = useFormContext();
  const lists = useMemo(() => [node.children], [node.children]);
  const [errors = 0] = useErrorCounts(lists, true);
  useEffect(() => (collapsible ? reveal.add((target) => within(target, node) && target !== node && setCollapsed(false)) : undefined), [reveal, collapsible, node]);
  return (
    <section className={`vf-panel card formio-component-panel vf-theme-${String(schema.theme ?? 'default')}${schema.customClass ? ` ${String(schema.customClass)}` : ''}`}>
      {title && !schema.hideLabel && (
        <header className="vf-panel-header card-header">
          {collapsible ? (
            <button type="button" className="vf-panel-toggle" aria-expanded={!collapsed} aria-controls={bodyId} onClick={() => setCollapsed((c) => !c)}>
              {title}
              <ErrorBadge count={errors} />
            </button>
          ) : (
            <h3 className="vf-panel-title">
              {title}
              <ErrorBadge count={errors} />
            </h3>
          )}
        </header>
      )}
      <div id={bodyId} className="vf-panel-body card-body" hidden={collapsed}>
        {built && <Children nodes={node.children} parent={node} slot="components" />}
      </div>
    </section>
  );
}

function Fieldset({ node, state }: ComponentRenderProps) {
  const legend = useText(state.schema.legend, node);
  return (
    <fieldset className={withCustom('vf-fieldset', state.schema)}>
      {legend && <legend>{legend}</legend>}
      <Children nodes={node.children} parent={node} slot="components" />
    </fieldset>
  );
}

function Well({ node, state }: ComponentRenderProps) {
  return (
    <div className={withCustom('vf-well card card-body bg-light', state.schema)}>
      <Children nodes={node.children} parent={node} slot="components" />
    </div>
  );
}

/** Columns on a 12-unit grid: width, offset, push and pull as in Form.io / Bootstrap. */
function Columns({ node, state }: ComponentRenderProps) {
  const columns = (state.schema.columns ?? []) as Array<{ components: ComponentSchema[]; width?: number; offset?: number; size?: string }>;
  return (
    <div className={withCustom('vf-columns row', state.schema)}>
      {columns.map((col, i) => {
        const width = Number(col.width ?? Math.floor(12 / Math.max(columns.length, 1)));
        return (
          <div
            key={i}
            className={`vf-column col-${col.size ?? 'md'}-${width} vf-stack-${col.size ?? 'md'}`}
            style={{ gridColumn: `${(col.offset ?? 0) > 0 ? `${Number(col.offset) + 1} / ` : ''}span ${width}` }}
          >
            <Children nodes={childrenOf(node, col.components)} parent={node} slot={`columns.${i}`} />
          </div>
        );
      })}
    </div>
  );
}

function Table({ node, state }: ComponentRenderProps) {
  const schema = state.schema;
  const rows = (schema.rows ?? []) as Array<Array<{ components: ComponentSchema[] }>>;
  const header = (schema.header as string[] | undefined) ?? [];
  const cls = ['vf-table', 'table', schema.striped && 'table-striped', schema.bordered && 'table-bordered', schema.hover && 'table-hover', schema.condensed && 'table-sm'].filter(Boolean).join(' ');
  return (
    <table className={withCustom(cls, schema)}>
      {header.length > 0 && (
        <thead>
          <tr>
            {header.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map((row, r) => (
          <tr key={r}>
            {row.map((cell, c) => (
              <td key={c} style={{ textAlign: (schema.cellAlignment as 'left' | 'center' | 'right' | undefined) ?? 'left' }}>
                <Children nodes={childrenOf(node, cell.components)} parent={node} slot={`table.${r}.${c}`} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Every node under a node, at any depth (grid rows included). */
function descendants(node: Node, out: Node[] = []): Node[] {
  for (const c of node.children) {
    out.push(c);
    descendants(c, out);
  }
  return out;
}

/** Whether `inner` is `outer` or sits anywhere inside it. */
const within = (inner: Node | undefined, outer: Node): boolean => {
  for (let n = inner; n; n = n.parent) if (n === outer) return true;
  return false;
};

/**
 * Fields with errors showing (touched or after a submit), per list of nodes. Recomputed on every
 * engine change but re-renders only when a count differs ("0,2,0" is compared as a string).
 */
function useErrorCounts(lists: Node[][], on: boolean): number[] {
  const { engine } = useFormContext();
  const get = useCallback(() => {
    if (!on) return '';
    return lists
      .map((list) => {
        let n = 0;
        for (const top of list)
          for (const d of [top, ...descendants(top)]) {
            const f = d.kind === 'input' ? engine.getField(d.id) : undefined;
            if (f && f.visible && f.dirty && f.errors.length) n++;
          }
        return n;
      })
      .join(',');
  }, [engine, on, lists]);
  return useSyncExternalStore(on ? engine.subscribe : noSubscription, get, get).split(',').map(Number);
}

/** A red count of fields to fix (tab titles, panel headers). */
function ErrorBadge({ count, className = '' }: { count: number; className?: string }) {
  if (!count) return null;
  return (
    <>
      <span className={`vf-err-badge ${className}`.trim()} aria-hidden="true">
        {count}
      </span>
      <span className="vf-sr-only">, {count} {count === 1 ? 'error' : 'errors'}</span>
    </>
  );
}

/** Tab settings beyond Form.io's (formx.tabs). */
interface TabsSettings {
  /** Previous / Next buttons under each tab, for a step-by-step feel without a wizard. */
  navigation?: boolean;
  /** A count of the fields with errors on each tab (default on). */
  errorBadges?: boolean;
}

/**
 * Tabs with the WAI-ARIA tab pattern: one panel per tab, arrow keys / Home / End move between
 * tabs. A tab whose fields have errors shows how many; the error list switches to the tab that
 * holds a field before focusing it.
 */
function Tabs({ node, state }: ComponentRenderProps) {
  const tabList = state.schema.components;
  const tabs = useMemo(() => (tabList ?? []) as unknown as Array<{ key?: string; label?: string; components?: ComponentSchema[] }>, [tabList]);
  const settings = ((state.schema.formx as { tabs?: TabsSettings } | undefined)?.tabs ?? {}) as TabsSettings;
  const [rawActive, setActive] = useState(0);
  const active = Math.min(rawActive, Math.max(tabs.length - 1, 0));
  const { options, reveal, translator } = useFormContext();
  // Tabs built so far: the first on load, others when first opened (see useBuiltOnce).
  const [visited, setVisited] = useState<ReadonlySet<number>>(() => new Set([0]));
  if (!visited.has(active)) setVisited(new Set([...visited, active]));
  const baseId = useId();
  const vertical = !!state.schema.verticalLayout;
  const listRef = useRef<HTMLDivElement>(null);

  // Which child nodes belong to which tab (children are matched by their schema object).
  // node.children is a new array whenever the tree is rebuilt, so this follows added or removed rows.
  const children = node.children;
  const tabNodes = useMemo(
    () =>
      tabs.map((t) => {
        const own = new Set(t.components ?? []);
        return children.filter((c) => own.has(c.schema));
      }),
    [children, tabs],
  );

  useEffect(
    () =>
      reveal.add((target) => {
        const i = tabNodes.findIndex((list) => list.some((c) => within(target, c)));
        if (i >= 0) setActive(i);
      }),
    [reveal, tabNodes],
  );

  const counts = useErrorCounts(tabNodes, settings.errorBadges !== false);

  const go = (i: number, focus = false) => {
    setActive(i);
    if (focus) listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[i]?.focus();
  };
  return (
    <div className={withCustom(`vf-tabs${vertical ? ' vf-tabs-vertical' : ''}`, state.schema)}>
      <div ref={listRef} role="tablist" aria-orientation={vertical ? 'vertical' : 'horizontal'} className="vf-tablist nav nav-tabs">
        {tabs.map((t, i) => {
          const errors = counts[i] ?? 0;
          const label = translator.t(String(t.label ?? `Tab ${i + 1}`));
          return (
            <button
              // By position: tab keys are not guaranteed to be unique in saved forms.
              key={i}
              type="button"
              role="tab"
              id={`${baseId}-tab-${i}`}
              aria-selected={active === i}
              aria-controls={`${baseId}-panel-${i}`}
              tabIndex={active === i ? 0 : -1}
              className={`vf-tab nav-link${active === i ? ' active' : ''}${errors ? ' vf-tab-invalid' : ''}`}
              data-key={t.key}
              onClick={() => go(i)}
              onKeyDown={(e) => {
                const n = tabs.length;
                const to =
                  e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (active + 1) % n
                  : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (active - 1 + n) % n
                  : e.key === 'Home' ? 0
                  : e.key === 'End' ? n - 1
                  : -1;
                if (to < 0) return;
                e.preventDefault();
                go(to, true);
              }}
            >
              {label}
              <ErrorBadge count={errors} className="vf-tab-badge" />
            </button>
          );
        })}
      </div>
      {tabs.map((_t, i) => (
        // A tab is built when first opened and then kept, so its local UI state survives switching.
        <div key={i} role="tabpanel" id={`${baseId}-panel-${i}`} aria-labelledby={`${baseId}-tab-${i}`} hidden={active !== i} className="vf-tabpanel">
          {(visited.has(i) || active === i || options.lazyMount === false) && <Children nodes={tabNodes[i]!} parent={node} slot={`tabs.${i}`} />}
          {settings.navigation && tabs.length > 1 && (
            <div className="vf-tabs-nav">
              {i > 0 && (
                <button type="button" className="vf-btn btn btn-secondary" onClick={() => go(i - 1, true)}>
                  {translator.t('previous')}
                </button>
              )}
              {i < tabs.length - 1 && (
                <button type="button" className="vf-btn btn btn-primary" onClick={() => go(i + 1, true)}>
                  {translator.t('next')}
                </button>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

const noSubscription = () => () => undefined;

const SAFE_TAGS = new Set(['p', 'div', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'article', 'small', 'strong', 'em', 'ul', 'ol', 'li', 'blockquote', 'pre', 'hr', 'img', 'a', 'label']);

/**
 * An HTML element with tag "style" (how Form.io forms carry their CSS): its content is a stylesheet.
 * It is scoped to this form (see scopeCss) and renders as a bare <style>, which takes no space, so
 * the layout has no gap where it sits. In the builder it shows as a small chip so it can be edited.
 */
function StyleSheetElement({ node, css }: { node: ComponentRenderProps['node']; css: string }) {
  const { cssScope } = useFormContext();
  const builder = useContext(BuilderContext);
  const scoped = useMemo(() => scopeCss(css, { scope: `.${cssScope}` }), [css, cssScope]);
  const sheet = scoped.css ? <style data-vf-css={node.key}>{scoped.css}</style> : null;
  if (!builder) return sheet;
  const rules = (css.replace(/\/\*[\s\S]*?\*\//g, '').match(/\{/g) ?? []).length;
  return (
    <div className="vf-css-chip">
      {sheet}
      <IconCode />
      <b>Stylesheet</b>
      <span>
        {rules} {rules === 1 ? 'rule' : 'rules'} · applies only inside this form{scoped.notes.length ? ` · ${scoped.notes.length} removed` : ''}
      </span>
    </div>
  );
}

function HtmlElement({ node, state }: ComponentRenderProps) {
  const schema = state.schema;
  if (String(schema.tag ?? '').toLowerCase() === 'style') return <StyleSheetElement node={node} css={String(schema.content ?? '')} />;
  const tag = SAFE_TAGS.has(String(schema.tag ?? 'p')) ? String(schema.tag ?? 'p') : 'div';
  const attrs = Object.fromEntries(((schema.attrs as Array<{ attr: string; value: string }>) ?? []).filter((a) => a.attr && !/^on/i.test(a.attr)).map((a) => [a.attr === 'class' ? 'className' : a.attr, a.value]));
  return createElement(tag, { className: withCustom(`vf-html ${String(schema.className ?? '')}`.trim(), schema), ...attrs }, <Html as="span" html={String(schema.content ?? '')} node={node} />);
}

function Content({ node, state }: ComponentRenderProps) {
  return <Html className="vf-content" html={String(state.schema.html ?? '')} node={node} />;
}


/** Data containers: children write into a new scope (spec section 5). */

function Container({ node, state }: ComponentRenderProps) {
  const label = useText(state.schema.label, node);
  return (
    <div className="vf-container formio-component-container" data-path={node.pathStr}>
      {label && !state.schema.hideLabel && <div className="vf-label">{label}</div>}
      <RowContext.Provider value={node.children[0] ?? node}>
        <Children nodes={node.children} parent={node} slot="components" />
      </RowContext.Provider>
    </div>
  );
}
export const layoutComponents = [
  defineComponent({ type: 'container', render: Container, builder: { title: 'Container', group: 'data', icon: 'folder-open', weight: 10 } }),
  defineComponent({ type: 'panel', render: Panel, builder: { title: 'Panel', group: 'layout', icon: 'list-alt', weight: 30 } }),
  defineComponent({ type: 'fieldset', render: Fieldset, builder: { title: 'Field Set', group: 'layout', icon: 'th-large', weight: 20 } }),
  defineComponent({ type: 'well', render: Well, builder: { title: 'Well', group: 'layout', icon: 'square-o', weight: 60 } }),
  defineComponent({ type: 'columns', render: Columns, builder: { title: 'Columns', group: 'layout', icon: 'columns', weight: 10 } }),
  defineComponent({ type: 'table', render: Table, builder: { title: 'Table', group: 'layout', icon: 'table', weight: 40 } }),
  defineComponent({ type: 'tabs', render: Tabs, builder: { title: 'Tabs', group: 'layout', icon: 'folder-o', weight: 50 } }),
  defineComponent({ type: 'htmlelement', render: HtmlElement, builder: { title: 'HTML Element', group: 'layout', icon: 'code', weight: 0 } }),
  defineComponent({ type: 'content', render: Content, builder: { title: 'Content', group: 'layout', icon: 'html5', weight: 5 } }),
];
