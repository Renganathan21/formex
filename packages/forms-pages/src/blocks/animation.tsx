/**
 * Animation block (formxAnimation, spec 15.2): a built-in effect for status pages, no files and
 * no library: a check mark drawing itself, confetti, a progress ring (a value, or spinning while
 * it has none) and a number counting up. It plays when it appears, or each time "play when"
 * becomes true. With reduced motion it shows the end state at once (and no confetti).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentRenderProps } from '@formx/forms-react';
import { settingsOf, useBound, useShowIf } from './common.js';

export interface AnimationSettings {
  preset?: 'checkmarkDraw' | 'confetti' | 'progressRing' | 'countUp';
  /** countUp: the number to reach; progressRing: 0–100 (empty: spins). A template works. */
  value?: unknown;
  /** Plays each time this becomes true ({{ page.payment.status === 'SUCCESS' }}). Default: on show. */
  playWhen?: unknown;
  durationMs?: number;
  /** Pixels (checkmark, ring). */
  size?: number;
  tone?: 'success' | 'primary' | 'danger' | 'warning';
  /** countUp: Intl number options. */
  currency?: string;
  decimals?: number;
  /** Text under the effect. */
  label?: string;
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const TONE: Record<string, string> = { success: 'var(--v-color-success, #1a7f4b)', primary: 'var(--v-color-primary, #0b5fff)', danger: 'var(--v-color-danger, #c62828)', warning: 'var(--v-color-warning, #b26a00)' };

export function Animation({ node, state }: ComponentRenderProps) {
  const s = settingsOf<AnimationSettings>(state.schema, 'animation');
  const show = useShowIf(state.schema, node.id);
  const value = useBound(s.value, node.id);
  const when = useBound(s.playWhen ?? true, node.id);
  const label = useBound(s.label ?? '', node.id);
  const on = s.playWhen === undefined || s.playWhen === '' ? true : !!when && when !== 'false';
  // A new "take" each time play-when turns true: the effect restarts.
  const [take, setTake] = useState(0);
  const was = useRef(false);
  useEffect(() => {
    if (on && !was.current) setTake((t) => t + 1);
    was.current = on;
  }, [on]);
  if (!show) return null;
  const color = TONE[s.tone ?? (s.preset === 'progressRing' ? 'primary' : 'success')];
  const size = s.size ?? (s.preset === 'countUp' ? undefined : 72);
  const ms = s.durationMs ?? (s.preset === 'countUp' ? 1200 : 700);
  return (
    <div className={`vp-anim vp-anim-${s.preset ?? 'checkmarkDraw'}`} data-key={node.key}>
      {on && take > 0 && (
        <>
          {s.preset === 'confetti' && <Confetti key={take} ms={ms} />}
          {s.preset === 'progressRing' && <Ring value={value} size={size!} color={color!} />}
          {s.preset === 'countUp' && <CountUp key={`${take}:${Number(value) || 0}`} to={Number(value) || 0} ms={ms} currency={s.currency} decimals={s.decimals} />}
          {(s.preset ?? 'checkmarkDraw') === 'checkmarkDraw' && <Check key={take} size={size!} color={color!} ms={ms} />}
        </>
      )}
      {label !== '' && label !== undefined && <div className="vp-anim-label">{String(label)}</div>}
    </div>
  );
}

function Check({ size, color, ms }: { size: number; color: string; ms: number }) {
  const circle = useRef<SVGCircleElement>(null);
  const tick = useRef<SVGPathElement>(null);
  useLayoutEffect(() => {
    if (reduced()) return;
    circle.current?.animate?.([{ strokeDashoffset: 160 }, { strokeDashoffset: 0 }], { duration: ms * 0.6, easing: 'ease-out', fill: 'both' });
    tick.current?.animate?.([{ strokeDashoffset: 50 }, { strokeDashoffset: 0 }], { duration: ms * 0.4, delay: ms * 0.55, easing: 'ease-out', fill: 'both' });
  }, [ms]);
  return (
    <svg className="vp-anim-check" width={size} height={size} viewBox="0 0 56 56" role="img" aria-label="Done">
      <circle ref={circle} cx="28" cy="28" r="25" fill="none" stroke={color} strokeWidth="3" strokeDasharray="160" strokeDashoffset="0" />
      <path ref={tick} d="M17 29 l7 7 l15 -16" fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="50" strokeDashoffset="0" />
    </svg>
  );
}

function Ring({ value, size, color }: { value: unknown; size: number; color: string }) {
  const n = value === undefined || value === null || value === '' ? null : Math.max(0, Math.min(100, Number(value)));
  const r = 24;
  const len = 2 * Math.PI * r;
  return (
    <svg className={`vp-anim-ring${n === null ? ' vp-anim-spin' : ''}`} width={size} height={size} viewBox="0 0 56 56" role="progressbar" aria-valuemin={0} aria-valuemax={100} {...(n !== null ? { 'aria-valuenow': n } : { 'aria-busy': true })}>
      <circle cx="28" cy="28" r={r} fill="none" stroke="var(--v-color-border, #e3e6ec)" strokeWidth="5" />
      <circle cx="28" cy="28" r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={n === null ? len * 0.7 : len * (1 - n / 100)} transform="rotate(-90 28 28)" style={{ transition: 'stroke-dashoffset .4s ease' }} />
    </svg>
  );
}

function CountUp({ to, ms, currency, decimals }: { to: number; ms: number; currency?: string | undefined; decimals?: number | undefined }) {
  const [n, setN] = useState(() => (reduced() || typeof requestAnimationFrame !== 'function' ? to : 0));
  useEffect(() => {
    // Reduced motion (or no animation frames): the state already starts at the end value.
    if (reduced() || typeof requestAnimationFrame !== 'function') return;
    let raf = 0;
    const start = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      setN(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  const d = decimals ?? (currency ? 2 : Number.isInteger(to) ? 0 : 2);
  let text: string;
  try {
    text = new Intl.NumberFormat(undefined, currency ? { style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d } : { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
  } catch {
    text = n.toFixed(d);
  }
  return (
    <span className="vp-anim-count" aria-live="off">
      {text}
    </span>
  );
}

const COLORS = ['#0b5fff', '#1a7f4b', '#f5a524', '#e5484d', '#8e4ec6', '#12a594'];
function Confetti({ ms }: { ms: number }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || reduced() || typeof el.animate !== 'function') return;
    const bits: HTMLElement[] = [];
    for (let i = 0; i < 36; i++) {
      const b = document.createElement('i');
      b.style.background = COLORS[i % COLORS.length]!;
      b.style.left = `${(i * 37) % 100}%`;
      el.appendChild(b);
      bits.push(b);
      const x = ((i * 53) % 120) - 60;
      b.animate(
        [
          { transform: 'translate(0, -10px) rotate(0deg)', opacity: 1 },
          { transform: `translate(${x}px, 160px) rotate(${(i % 2 ? 1 : -1) * 540}deg)`, opacity: 0 },
        ],
        { duration: ms * 2 + (i % 7) * 90, delay: (i % 5) * 40, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both' },
      );
    }
    return () => bits.forEach((b) => b.remove());
  }, [ms]);
  return <div ref={box} className="vp-anim-confetti" aria-hidden="true" />;
}
