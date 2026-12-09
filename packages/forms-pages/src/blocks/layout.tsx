import type { CSSProperties, KeyboardEvent, MouseEvent } from 'react';
import type { ActionStep } from '@formx/forms-react/actions';
import { Children, type ComponentRenderProps } from '@formx/forms-react';
import { Icon } from '../shared.js';
import { cls, settingsOf, useBound, useBoundText, useRunSteps, useShowIf, type Tone } from './common.js';

/** Stack: children in a row or a column. */
export interface StackSettings {
  direction?: 'row' | 'column';
  gap?: string;
  align?: 'start' | 'center' | 'end' | 'stretch' | 'baseline';
  justify?: 'start' | 'center' | 'end' | 'between' | 'around';
  wrap?: boolean;
  /** Row on wide screens, column below this width (px). */
  stackBelow?: number;
}

export function Stack({ node, state }: ComponentRenderProps) {
  const s = settingsOf<StackSettings>(state.schema, 'stack');
  const visible = useShowIf(state.schema, node.id);
  if (!visible) return null;
  const dir = s.direction ?? 'column';
  return (
    <div
      className={cls('vp-stack', `vp-gap-${s.gap ?? 'md'}`, dir === 'row' && 'vp-row', s.wrap && 'vp-wrap', s.stackBelow && 'vp-stack-responsive', state.schema.customClass as string)}
      style={{ alignItems: s.align && FLEX[s.align], justifyContent: s.justify && FLEX[s.justify], ...(s.stackBelow ? { ['--vp-stack-below' as string]: `${s.stackBelow}px` } : {}) } as CSSProperties}
      data-path={node.pathStr} data-key={node.key}
    >
      <Children nodes={node.children} parent={node} slot="components" />
    </div>
  );
}
const FLEX: Record<string, string> = { start: 'flex-start', end: 'flex-end', center: 'center', stretch: 'stretch', baseline: 'baseline', between: 'space-between', around: 'space-around' };

/** Grid: as many columns as fit (each at least `min` px), or a fixed count. */
export interface GridSettings {
  min?: number;
  columns?: number;
  gap?: string;
}

export function Grid({ node, state }: ComponentRenderProps) {
  const s = settingsOf<GridSettings>(state.schema, 'grid');
  const visible = useShowIf(state.schema, node.id);
  if (!visible) return null;
  const template = s.columns ? `repeat(${s.columns}, minmax(0, 1fr))` : `repeat(auto-fill, minmax(min(${s.min ?? 240}px, 100%), 1fr))`;
  return (
    <div className={cls('vp-grid', `vp-gap-${s.gap ?? 'md'}`, s.columns && 'vp-grid-fixed', state.schema.customClass as string)} style={{ gridTemplateColumns: template }} data-path={node.pathStr} data-key={node.key}>
      <Children nodes={node.children} parent={node} slot="components" />
    </div>
  );
}

/** Card: a surface for anything; can be clicked (runs steps) and highlighted (selected). */
export interface CardSettings {
  variant?: 'outline' | 'raised' | 'tinted' | 'plain';
  tone?: Tone;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  title?: string;
  subtitle?: string;
  icon?: string;
  /** A small label at the top right: "Best value". */
  badge?: string;
  image?: string;
  /** Highlighted when true, e.g. {{ page.plan === item.id }}. */
  selected?: unknown;
  /** Muted when true, e.g. {{ !item.available }}. */
  disabled?: unknown;
  onClick?: ActionStep[];
}

export function Card({ node, state }: ComponentRenderProps) {
  const s = settingsOf<CardSettings>(state.schema, 'card');
  const title = useBoundText(s.title, node.id);
  const subtitle = useBoundText(s.subtitle, node.id);
  const badge = useBoundText(s.badge, node.id);
  const image = useBoundText(s.image, node.id);
  const selected = !!useBound(s.selected, node.id);
  const disabled = !!useBound(s.disabled, node.id);
  const run = useRunSteps(node.id, state.schema);
  const show = useShowIf(state.schema, node.id);
  if (!show) return null;
  const clickable = !!s.onClick?.length && !disabled;
  // A button, link or field inside the card does its own thing, not the card's.
  const onCardClick = (e: MouseEvent) => {
    const inner = (e.target as Element).closest('button, a, input, select, textarea, label, [role="button"]');
    if (inner && inner !== e.currentTarget) return;
    void run(s.onClick);
  };
  const onKey = (e: KeyboardEvent) => {
    if (clickable && (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
      e.preventDefault();
      void run(s.onClick);
    }
  };
  return (
    <div
      className={cls('vp-surface', `vp-surface-${s.variant ?? 'outline'}`, `vp-tone-${s.tone ?? 'neutral'}`, `vp-pad-${s.padding ?? 'md'}`, clickable && 'vp-surface-click', selected && 'vp-surface-selected', disabled && 'vp-surface-disabled', state.schema.customClass as string)}
      data-path={node.pathStr} data-key={node.key}
      {...(clickable ? { role: 'button', tabIndex: 0, 'aria-pressed': selected, onClick: onCardClick, onKeyDown: onKey } : {})}
    >
      {image && <img className="vp-surface-image" src={image} alt="" loading="lazy" />}
      {badge && <span className="vp-surface-badge">{badge}</span>}
      {(title || s.icon) && (
        <div className="vp-surface-head">
          {s.icon && (
            <span className="vp-surface-icon">
              <Icon name={s.icon} />
            </span>
          )}
          <div>
            {title && <div className="vp-surface-title">{title}</div>}
            {subtitle && <div className="vp-surface-subtitle">{subtitle}</div>}
          </div>
        </div>
      )}
      <div className="vp-surface-body">
        <Children nodes={node.children} parent={node} slot="components" />
      </div>
    </div>
  );
}
