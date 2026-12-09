import { Component, lazy, memo, Suspense, useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type Dispatch, type ReactNode, type SetStateAction, useContext } from 'react';
import { extractStyles, INPUT_FEATURES, scopeCss, type ComponentSchema, type FieldState, type Node } from '@formx/forms-core';
import { sanitizeHtml, sanitizerReady, subscribeSanitizer } from '@formx/forms-renderer';
import { BuilderContext } from './builder.js';
import { CellContext, NodeContext, ScopeContext, useFormContext, type FormOptions } from './context.js';
import { useNodeState } from './hooks.js';
import { useFeature } from './features.js';
import { IconAlert, IconHelp } from './icons.js';
import { onDemand, registerSchemaPreload } from './preload.js';

/** formx.motion (spec 15.5): its code loads only when a form uses motion. */
export const motionChunk = onDemand(() => import('./motion.js'));
registerSchemaPreload({
  needed: (json) => json.includes('"motion":{'),
  ready: () => motionChunk.get() !== null,
  load: motionChunk.load,
});

/**
 * Renders one component instance through the registry. Memoised: a parent re-rendering does
 * not re-render its children; each re-renders only when its own state changes (useNodeState).
 */
export const NodeView = memo(function NodeView({ node }: { node: Node }) {
  const ctx = useFormContext();
  const state = useNodeState(node);
  const builder = useContext(BuilderContext);
  // A builder shows every component, hidden ones included (its frame marks them).
  const hiddenByOption = ctx.options.hide?.[node.key] === true;
  if (!builder && ((!state.visible && !ctx.options.showHiddenFields) || hiddenByOption)) return null;
  const layout = state.schema.formx?.layout as LayoutConfig | undefined;
  const replaced = builder?.override?.(node, state);
  // The placement wrapper stays outermost, so a builder's frame sizes like the real component.
  if (builder && replaced !== undefined) return withLayout(layout, builder.frame(node, state, replaced));
  const Render = ctx.registry.get(node.type)?.render;
  const rendered = Render ? (
    <Guard node={node} schema={state.schema} report={ctx.emit} onError={ctx.options.onComponentError}>
      <NodeContext.Provider value={node}>
        <Render node={node} state={state} />
      </NodeContext.Provider>
    </Guard>
  ) : (
    <UnknownComponent node={node} />
  );
  const motion = !builder && state.schema.formx?.motion;
  const Box = motion ? motionChunk.get()?.MotionBox : undefined;
  const moved = Box && motion ? <Box cfg={motion as never} state={state} engine={ctx.engine} nodeKey={node.key}>{rendered}</Box> : rendered;
  return withLayout(layout, builder ? builder.frame(node, state, rendered) : moved);
});

interface GuardProps {
  node: Node;
  schema: ComponentSchema;
  report: (event: string, payload?: unknown) => void;
  onError: FormOptions['onComponentError'];
  children: ReactNode;
}

/**
 * Keeps one component's failure inside that component: it shows a message in its place, the
 * host gets a "componentError" event, and the rest of the form keeps working. Editing the
 * component's settings (a new schema) tries again.
 */
// eslint-disable-next-line no-restricted-syntax -- React error boundaries can only be written as classes.
class Guard extends Component<GuardProps, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }
  override componentDidCatch(error: unknown) {
    const { node, schema, report } = this.props;
    if (typeof console !== 'undefined') console.error(`FormX: component "${node.key}" (${node.type}) failed to render.`, error);
    const info = { component: schema, key: node.key, type: node.type, path: node.pathStr, error };
    report('componentError', info);
    this.props.onError?.(info);
  }
  override componentDidUpdate(prev: GuardProps) {
    if (this.state.error && prev.schema !== this.props.schema) this.setState({ error: null });
  }
  override render() {
    if (!this.state.error) return this.props.children;
    const { node, schema } = this.props;
    return (
      <div className="vf-component-error formio-component" role="alert" data-path={node.pathStr} data-type={node.type}>
        <b>{String(schema.label || node.key)}</b> could not be shown. The rest of the form still works.
      </div>
    );
  }
}

type Space = 'none' | 'xs' | 'sm' | 'md' | 'lg' | 'xl';

/**
 * formx.layout: where a component sits and how a container lays out its children.
 * Component: width (flex-basis in a row, max-width in a column), minWidth, align, spacing,
 * hideOn. Container: direction "row" (children wrap as flex items), gap, justify, alignItems.
 */
export interface LayoutConfig {
  width?: string;
  minWidth?: string;
  align?: 'start' | 'center' | 'end' | 'stretch';
  marginTop?: Space;
  marginBottom?: Space;
  hideOn?: Array<'mobile' | 'tablet' | 'desktop'>;
  direction?: 'column' | 'row';
  gap?: Space;
  justify?: 'start' | 'center' | 'end' | 'between' | 'around';
  alignItems?: 'start' | 'center' | 'end' | 'stretch' | 'baseline';
  wrap?: boolean;
}

const SPACE: Record<Space, string> = { none: '0', xs: '4px', sm: '8px', md: '16px', lg: '24px', xl: '40px' };

/** Wraps a component that has placement settings; otherwise returns it untouched. */
function withLayout(l: LayoutConfig | undefined, el: ReactNode): ReactNode {
  if (!l || !(l.width || l.minWidth || l.align || l.marginTop || l.marginBottom || l.hideOn?.length)) return el;
  const style: Record<string, string> = {};
  const w = l.width && l.width !== 'auto' && l.width !== 'fill' ? l.width : undefined;
  if (w) style['--vf-w'] = w;
  if (l.minWidth) style.minWidth = l.minWidth;
  if (l.marginTop) style.marginTop = SPACE[l.marginTop];
  if (l.marginBottom) style.marginBottom = SPACE[l.marginBottom];
  const cls = ['vf-place', w ? 'vf-place-w' : '', l.width === 'fill' ? 'vf-place-fill' : '', l.align ? `vf-align-${l.align}` : '', ...(l.hideOn ?? []).map((h) => `vf-hide-${h}`)];
  return (
    <div className={cls.filter(Boolean).join(' ')} style={style as CSSProperties}>
      {el}
    </div>
  );
}

/**
 * A container's children. `parent` and `slot` name the list, so a builder can add drop
 * zones and the parent's formx.layout can lay the list out as a flex row.
 */
export function Children({ nodes, parent, slot, horizontal, deferAfter }: { nodes: Node[]; parent?: Node | null; slot?: string; horizontal?: boolean; deferAfter?: number | undefined }) {
  const builder = useContext(BuilderContext);
  const flow = parent?.schema.formx?.layout as LayoutConfig | undefined;
  if (builder && slot) return <FlowBox flow={flow}>{builder.list(parent ?? null, slot, nodes, horizontal ? { horizontal } : undefined)}</FlowBox>;
  return (
    <FlowBox flow={flow}>
      {deferAfter !== undefined && nodes.length > deferAfter ? (
        <DeferredList nodes={nodes} first={deferAfter} />
      ) : (
        nodes.map((n) => <NodeView key={n.id} node={n} />)
      )}
    </FlowBox>
  );
}

const canDefer = () => typeof IntersectionObserver !== 'undefined';

type IdleWindow = Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };

/**
 * Long forms: the first `first` sections render at once; the rest render one per idle period
 * (or immediately when scrolled near), so the first paint is fast and the whole form is still
 * built a moment later. Without IntersectionObserver (tests, old browsers) everything renders.
 */
function DeferredList({ nodes, first }: { nodes: Node[]; first: number }) {
  const [built, setBuilt] = useState(() => (canDefer() ? first : nodes.length));
  const done = built >= nodes.length;
  useEffect(() => {
    if (done) return;
    const w = window as IdleWindow;
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setBuilt((b) => b + 1), { timeout: 300 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = setTimeout(() => setBuilt((b) => b + 1), 16);
    return () => clearTimeout(id);
  }, [built, done]);
  return nodes.map((n, i) => (i < built ? <NodeView key={n.id} node={n} /> : <Placeholder key={n.id} index={i} setBuilt={setBuilt} />));
}

/** Stands in for a section not built yet; builds up to it when it comes near the viewport. */
function Placeholder({ index, setBuilt }: { index: number; setBuilt: Dispatch<SetStateAction<number>> }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setBuilt((b) => Math.max(b, index + 1));
    }, { rootMargin: '800px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [index, setBuilt]);
  return <div ref={ref} className="vf-deferred" aria-hidden="true" />;
}

/** A container's direction / gap / justify / alignItems; a plain fragment when unset. */
function FlowBox({ flow, children }: { flow: LayoutConfig | undefined; children: ReactNode }) {
  if (!flow || (flow.direction !== 'row' && !flow.gap && !flow.justify && !flow.alignItems)) return <>{children}</>;
  const cls = ['vf-flow', flow.direction === 'row' ? 'vf-flow-row' : 'vf-flow-col', flow.wrap === false ? 'vf-nowrap' : '', flow.justify ? `vf-justify-${flow.justify}` : '', flow.alignItems ? `vf-items-${flow.alignItems}` : ''];
  return (
    <div className={cls.filter(Boolean).join(' ')} style={flow.gap ? { gap: SPACE[flow.gap] } : undefined}>
      {children}
    </div>
  );
}

/** Children that belong to one schema list (a column, a tab, a table cell). */
export function childrenOf(node: Node, schemas: ComponentSchema[] | undefined): Node[] {
  if (!schemas) return [];
  const set = new Set(schemas);
  return node.children.filter((c) => set.has(c.schema));
}

/** Form.io's unknown-type fallback: keep the JSON, show a placeholder (spec section 4). */
export function UnknownComponent({ node }: { node: Node }) {
  return (
    <div className="vf-unknown formio-component-unknown" data-type={node.type}>
      Unknown component: {node.type}
      {node.children.length > 0 && <Children nodes={node.children} />}
    </div>
  );
}

export function useText(text: unknown, node?: Node): string {
  const { translator } = useFormContext();
  const translated = text === undefined || text === null || text === '' ? '' : translator.t(String(text));
  return useInterpolated(translated, node?.id);
}

const noSubscription = () => () => undefined;

/**
 * A template resolved against form data, re-rendering only when the resolved text changes.
 * Plain text (no {{ }}) does not subscribe at all.
 */
export function useInterpolated(text: string, nodeId?: string): string {
  const { engine } = useFormContext();
  // Inside a list item (Repeater) templates also see `item` and `index`.
  const scope = useContext(ScopeContext);
  // {{ }} values and {% %} logic (Form.io templates) both read the form data.
  const templated = text.includes('{{') || text.includes('{%');
  const subscribe = templated ? engine.subscribe : noSubscription;
  const get = useCallback(() => (templated ? engine.interpolate(text, nodeId, scope ?? undefined) : text), [engine, templated, text, nodeId, scope]);
  return useSyncExternalStore(subscribe, get, get);
}

/** Safe HTML for content / htmlelement / descriptions, honouring sanitize options. */
export function Html({ html, as: Tag = 'div', className, node }: { html: string; as?: 'div' | 'span' | 'p'; className?: string; node?: Node }) {
  const ctx = useFormContext();
  const interpolated = useInterpolated(html, node?.id);
  // <style> blocks (Form.io authors paste CSS into HTML elements) are scoped to this form, never global.
  const parts = extractStyles(interpolated);
  const css = parts.css ? scopeCss(parts.css, { scope: `.${ctx.cssScope}` }).css : '';
  // The sanitiser loads on demand; render again once it is there (HTML that arrived via data).
  useSyncExternalStore(subscribeSanitizer, sanitizerReady, sanitizerReady);
  const body =<Tag className={className} dangerouslySetInnerHTML={{ __html: sanitizeHtml(parts.html, ctx.options) }} />;
  return css ? (
    <>
      <style>{css}</style>
      {body}
    </>
  ) : (
    body
  );
}

export interface FieldProps {
  node: Node;
  state: FieldState;
  children: (ids: { inputId: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
  /** Checkboxes put the label after the input. */
  inlineLabel?: boolean;
}

/**
 * The short form of an error for the label line: the field's own name is already beside it, so
 * "Claim No is required" reads "Required" there (the full message is in the callout).
 */
export function shortError(message: string, label: string): string {
  let m = message.trim();
  if (label && m.toLowerCase().startsWith(label.toLowerCase())) m = m.slice(label.length).trim();
  m = m.replace(/^(is|must|should|cannot|can not|does)\s+/i, (w) => (/^is\s/i.test(w) ? '' : w));
  return m ? m.charAt(0).toUpperCase() + m.slice(1) : message;
}

/**
 * Label, description, tooltip, prefix / suffix and errors around an input (Form.io "field"
 * template). Errors are linked with aria-describedby (WCAG 2.2 AA).
 *
 * Compact errors (the default, form feature "fieldErrors"): a field never changes height. An invalid
 * field gets a red outline and a short message on its label line; the full messages open in a
 * callout under the input while the field is hovered or focused. The character count sits on the
 * label line too. "inline" keeps Form.io's messages under the field.
 */
export function Field({ node, state, children, inlineLabel }: FieldProps) {
  const schema = state.schema;
  const id = useId();
  const inputId = `${id}-input`;
  const errorId = `${id}-error`;
  const descId = `${id}-desc`;
  const label = useText(schema.label, node);
  const description = useText(schema.description, node);
  const tooltip = useText(schema.tooltip, node);
  const showErrors = state.errors.length > 0 && state.dirty;
  const position = String(schema.labelPosition ?? 'top');
  const describedBy = [showErrors ? errorId : '', description ? descId : ''].filter(Boolean).join(' ') || undefined;
  const required = state.required;
  const inCell = useContext(CellContext);
  const ctx = useFormContext();
  const compact = ctx.errorStyle === 'compact';
  // Clear / copy / character count (INPUT_FEATURES) on the types that declare them.
  const hasTools = !schema.multiple && ctx.engine.featuresOf(node.type).some((d) => INPUT_FEATURES.includes(d));
  const tip = tooltip && !inCell ? <TooltipIcon node={node} text={tooltip} /> : null;
  const visibleLabel = !inCell && !schema.hideLabel && !!label;
  const topLabel = visibleLabel && !inlineLabel && position === 'top';
  const labelEl = inCell && label ? (
    <label htmlFor={inputId} className="vf-sr-only">
      {label}
    </label>
  ) : visibleLabel ? (
      withTip(
        <label htmlFor={inputId} className={`vf-label ${inlineLabel ? 'form-check-label' : 'col-form-label'}${required ? ' vf-required' : ''}`} title={tooltip || label}>
          {label}
          {required && <span className="vf-required-mark" aria-hidden="true"> *</span>}
        </label>,
        tip,
      )
    ) : null;
  const count = hasTools ? <CharCount node={node} state={state} /> : null;
  // The label line: label and tooltip, then (right-aligned) the short error and the count.
  const labelLine = topLabel ? (
    <div className="vf-label-line">
      {labelEl}
      {compact && showErrors && (
        <span className="vf-err-hint" aria-hidden="true" title={state.errors.map((e) => e.message).join('\n')}>
          <IconAlert />
          <span className="vf-err-hint-text">{shortError(state.errors[0]!.message, label)}</span>
        </span>
      )}
      {count}
    </div>
  ) : (
    labelEl
  );
  const prefix = schema.prefix ? <span className="vf-prefix">{String(schema.prefix)}</span> : null;
  const suffix = schema.suffix ? <span className="vf-suffix">{String(schema.suffix)}</span> : null;
  const inner = children({ inputId, describedBy, invalid: showErrors });
  const control = hasTools ? (
    <div className="vf-with-tools">
      {inner}
      <InputButtons node={node} state={state} />
    </div>
  ) : (
    inner
  );
  const errors = showErrors && (
    <div id={errorId} className={compact ? 'vf-errors vf-err-callout' : 'vf-errors'} role="alert">
      {compact && <IconAlert />}
      <div className="vf-err-list">
        {state.errors.map((e, i) => (
          <div key={i} className="vf-error">
            {e.message}
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div
      className={`vf-field formio-component formio-component-${node.type} formio-component-${node.key} vf-label-${position}${showErrors ? ' has-error vf-invalid' : ''}${schema.customClass ? ` ${String(schema.customClass)}` : ''}`}
      data-path={node.pathStr}
    >
      {!inlineLabel && (position === 'top' || position.startsWith('left')) && labelLine}
      <div className="vf-control">
        {prefix || suffix ? (
          <div className="vf-input-group">
            {prefix}
            {control}
            {suffix}
          </div>
        ) : (
          control
        )}
        {inlineLabel && labelEl}
        {compact && errors}
      </div>
      {!inlineLabel && (position === 'bottom' || position.startsWith('right')) && labelEl}
      {!topLabel && count}
      {description && (
        <div id={descId} className="vf-description">
          {description}
        </div>
      )}
      {!compact && errors}
    </div>
  );
}

/** The ? next to a label (feature "tooltip", on by default; Form.io shows one too). */
function TooltipIcon({ node, text }: { node: Node; text: string }) {
  const f = useFeature(node, 'tooltip');
  if (!f.enabled) return null;
  return (
    <span className="vf-tooltip" role="img" aria-label={text} title={text}>
      <IconHelp />
    </span>
  );
}

/** Loads the clear / copy / count UI only for a field that has one switched on. */
type ToolsModule = typeof import('./input-tools.js');
let tools: ToolsModule | null = null;
export const preloadInputTools = () => import('./input-tools.js').then((m) => (tools = m));
const LazyButtons = lazy(() => preloadInputTools().then((m) => ({ default: m.InputButtons })));
const LazyCount = lazy(() => preloadInputTools().then((m) => ({ default: m.CharCount })));

function InputButtons({ node, state }: { node: Node; state: FieldState }) {
  const clear = useFeature(node, 'clear');
  const copy = useFeature(node, 'copy');
  if (!clear.enabled && !copy.enabled) return null;
  const C = tools?.InputButtons ?? LazyButtons;
  return (
    <Suspense fallback={null}>
      <C node={node} state={state} />
    </Suspense>
  );
}

function CharCount({ node, state }: { node: Node; state: FieldState }) {
  const f = useFeature(node, 'charCount');
  if (!f.enabled) return null;
  const C = tools?.CharCount ?? LazyCount;
  return (
    <Suspense fallback={null}>
      <C node={node} state={state} />
    </Suspense>
  );
}

/** A label with its tooltip icon beside it (outside the label, so the field's name stays the label). */
function withTip(labelEl: ReactNode, tip: ReactNode): ReactNode {
  if (!tip) return labelEl;
  return (
    <span className="vf-label-row">
      {labelEl}
      {tip}
    </span>
  );
}
