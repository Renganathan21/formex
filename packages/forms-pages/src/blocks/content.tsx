import { createElement } from 'react';
import type { ComponentRenderProps } from '@formx/forms-react';
import { Icon, num, show, type Format } from '../shared.js';
import { cls, settingsOf, useBound, useBoundText, useShowIf, type Tone } from './common.js';

/** Text: a heading, a paragraph or a small label, from a template. */
export interface TextSettings {
  text?: string;
  variant?: 'display' | 'title' | 'heading' | 'subheading' | 'body' | 'small' | 'caption' | 'overline';
  tone?: Tone | 'muted';
  align?: 'start' | 'center' | 'end';
  /** Show at most this many lines (… after). */
  lines?: number;
}
const TAG: Record<string, string> = { display: 'h1', title: 'h2', heading: 'h3', subheading: 'h4', body: 'p', small: 'p', caption: 'span', overline: 'span' };

export function Text({ node, state }: ComponentRenderProps) {
  const s = settingsOf<TextSettings>(state.schema, 'text');
  const text = useBoundText(s.text, node.id);
  const visible = useShowIf(state.schema, node.id);
  if (!visible || !text) return null;
  const variant = s.variant ?? 'body';
  return createElement(
    TAG[variant] ?? 'p',
    {
      className: cls('vp-text', `vp-text-${variant}`, s.tone && `vp-fg-${s.tone}`, s.align && `vp-align-${s.align}`, s.lines && 'vp-clamp', state.schema.customClass as string),
      style: s.lines ? { WebkitLineClamp: s.lines } : undefined,
      'data-path': node.pathStr,
      'data-key': node.key,
    },
    text,
  );
}

/** Stat: a labelled value (a price, a count, a rate), with an optional change and hint. */
export interface StatSettings {
  label?: string;
  value?: unknown;
  format?: Format;
  currency?: string;
  prefix?: string;
  suffix?: string;
  hint?: string;
  /** A change shown next to the value: +12% is good (green) unless "lower is better". */
  delta?: unknown;
  lowerIsBetter?: boolean;
  size?: 'sm' | 'md' | 'lg';
  align?: 'start' | 'center' | 'end';
}

export function Stat({ node, state }: ComponentRenderProps) {
  const s = settingsOf<StatSettings>(state.schema, 'stat');
  const label = useBoundText(s.label, node.id);
  const raw = useBound(s.value, node.id);
  const hint = useBoundText(s.hint, node.id);
  const delta = useBound(s.delta, node.id);
  const visible = useShowIf(state.schema, node.id);
  if (!visible) return null;
  const value = show(raw, { format: s.format, currency: s.currency });
  const d = delta === undefined || delta === null || delta === '' ? null : num(delta);
  const good = d === null ? null : s.lowerIsBetter ? d < 0 : d > 0;
  return (
    <div className={cls('vp-stat', `vp-stat-${s.size ?? 'md'}`, s.align && `vp-align-${s.align}`, state.schema.customClass as string)} data-path={node.pathStr} data-key={node.key}>
      {label && <div className="vp-stat-label">{label}</div>}
      <div className="vp-stat-value">
        {s.prefix && <span className="vp-stat-affix">{s.prefix}</span>}
        {value}
        {s.suffix && <span className="vp-stat-affix">{s.suffix}</span>}
        {d !== null && Number.isFinite(d) && d !== 0 && (
          <span className={cls('vp-stat-delta', good ? 'vp-fg-success' : 'vp-fg-danger')}>
            {d > 0 ? '▲' : '▼'} {Math.abs(d).toLocaleString()}
            {typeof delta === 'string' && delta.trim().endsWith('%') ? '%' : ''}
          </span>
        )}
      </div>
      {hint && <div className="vp-stat-hint">{hint}</div>}
    </div>
  );
}

/** Badge: a short status or tag. */
export interface BadgeSettings {
  text?: string;
  tone?: Tone;
  look?: 'soft' | 'solid' | 'outline';
  icon?: string;
}

export function Badge({ node, state }: ComponentRenderProps) {
  const s = settingsOf<BadgeSettings>(state.schema, 'badge');
  const text = useBoundText(s.text, node.id);
  const tone = useBoundText(s.tone, node.id) || 'neutral';
  const visible = useShowIf(state.schema, node.id);
  if (!visible || !text) return null;
  return (
    <span className={cls('vp-badge', `vp-badge-${s.look ?? 'soft'}`, `vp-tone-${tone}`, state.schema.customClass as string)} data-path={node.pathStr} data-key={node.key}>
      {s.icon && <Icon name={s.icon} />}
      {text}
    </span>
  );
}

/** Image: a logo, a photo or an illustration. */
export interface ImageSettings {
  src?: string;
  alt?: string;
  fit?: 'cover' | 'contain';
  /** Width / height, e.g. 16/9 or 1 (square). Empty: the image's own. */
  ratio?: number;
  width?: number;
  rounded?: 'none' | 'md' | 'full';
}

export function Image({ node, state }: ComponentRenderProps) {
  const s = settingsOf<ImageSettings>(state.schema, 'image');
  const src = useBoundText(s.src, node.id);
  const alt = useBoundText(s.alt, node.id);
  const visible = useShowIf(state.schema, node.id);
  if (!visible || !src) return null;
  return (
    <img
      className={cls('vp-image', `vp-round-${s.rounded ?? 'md'}`, state.schema.customClass as string)}
      src={src}
      alt={alt}
      loading="lazy"
      data-path={node.pathStr} data-key={node.key}
      style={{ objectFit: s.fit ?? 'cover', ...(s.ratio ? { aspectRatio: String(s.ratio) } : {}), ...(s.width ? { width: s.width } : {}) }}
    />
  );
}
