/**
 * formx.motion on any component (spec 15.5), played with the Web Animations API (no library):
 *
 *   "formx": { "motion": {
 *     "enter": { "preset": "fadeUp", "durationMs": 250, "delayMs": 0 },
 *     "onValueChange": { "preset": "pulse" },
 *     "onError": { "preset": "shake" },
 *     "onState": { "success": { "preset": "scaleIn", "spring": { "stiffness": 300, "damping": 20 } } },
 *     "statePath": "page.state",
 *     "custom": { "keyframes": [{ "transform": "scale(0.9)" }, { "transform": "scale(1)" }], "easing": "ease-out" }
 *   } }
 *
 * prefers-reduced-motion is always honoured: entrances become instant fades and attention
 * effects (pulse, shake) do not play. A form can turn motion off: form.formx.motion = false.
 * Loaded only when a form uses motion.
 */
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import type { FieldState, FormEngine } from '@formx/forms-core';

export interface MotionStep {
  preset?: MotionPreset;
  durationMs?: number;
  delayMs?: number;
  easing?: string;
  spring?: { stiffness?: number; damping?: number };
}
export type MotionPreset = 'fade' | 'fadeUp' | 'slideLeft' | 'scaleIn' | 'pulse' | 'shake';
export interface MotionConfig {
  enter?: MotionStep;
  onValueChange?: MotionStep;
  onError?: MotionStep;
  onState?: Record<string, MotionStep>;
  /** Where onState reads the state name. Default "page.state". */
  statePath?: string;
  custom?: { keyframes: Keyframe[]; easing?: string; durationMs?: number };
}

export const PRESETS: Record<MotionPreset, { frames: Keyframe[]; ms: number; attention?: boolean }> = {
  fade: { frames: [{ opacity: 0 }, { opacity: 1 }], ms: 200 },
  fadeUp: { frames: [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], ms: 250 },
  slideLeft: { frames: [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], ms: 250 },
  scaleIn: { frames: [{ opacity: 0, transform: 'scale(0.85)' }, { opacity: 1, transform: 'none' }], ms: 260 },
  pulse: { frames: [{ transform: 'scale(1)' }, { transform: 'scale(1.04)' }, { transform: 'scale(1)' }], ms: 320, attention: true },
  shake: { frames: [{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' }], ms: 360, attention: true },
};

export const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A spring as a CSS easing: a light overshoot, stronger for stiff, lightly damped springs. */
const springEasing = (s: { stiffness?: number; damping?: number }) => {
  const over = Math.max(1, Math.min(2.2, 1 + ((s.stiffness ?? 300) / 300) * (20 / Math.max(5, s.damping ?? 20)) * 0.4));
  return `cubic-bezier(0.34, ${over.toFixed(2)}, 0.64, 1)`;
};

/** Plays one step on an element. Reduced: entrances fade instantly, attention effects are skipped. */
export function play(el: Element | null | undefined, step: MotionStep | { keyframes: Keyframe[]; easing?: string; durationMs?: number } | undefined, reduced = prefersReducedMotion()): Animation | null {
  if (!el || !step || typeof (el as HTMLElement).animate !== 'function') return null;
  const custom = 'keyframes' in step ? step : null;
  const preset = custom ? null : PRESETS[(step as MotionStep).preset ?? 'fade'];
  if (!custom && !preset) return null;
  if (reduced) {
    if (preset?.attention) return null;
    return (el as HTMLElement).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1, fill: 'backwards' });
  }
  const s = step as MotionStep;
  const frames = custom ? custom.keyframes : preset!.frames;
  return (el as HTMLElement).animate(frames, {
    duration: s.durationMs ?? custom?.durationMs ?? preset?.ms ?? 250,
    delay: s.delayMs ?? 0,
    easing: s.spring ? springEasing(s.spring) : (s.easing ?? custom?.easing ?? 'ease-out'),
    fill: 'backwards',
  });
}

/** For the "animate" action step: plays a preset on the component with that key. */
export function playOn(key: string, preset: MotionPreset, reduced = prefersReducedMotion()): boolean {
  if (typeof document === 'undefined') return false;
  const sel = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(key) : key.replace(/"/g, '\\"');
  const el = document.querySelector(`[data-motion-key="${sel}"]`) ?? document.querySelector(`[data-key="${sel}"]`);
  return !!play(el, { preset }, reduced);
}

const enginePath = (p: string) => (p === 'page' || p.startsWith('page.') ? `$${p}` : p.replace(/^data\./, ''));

export function MotionBox({ cfg, state, engine, nodeKey, children }: { cfg: MotionConfig; state: FieldState; engine: FormEngine; nodeKey: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const off = (engine.form as { formx?: { motion?: unknown } }).formx?.motion === false;
  const reduced = off || prefersReducedMotion();
  const statePath = cfg.onState ? enginePath(cfg.statePath ?? 'page.state') : '';
  const getState = () => (statePath ? String(engine.getValue(statePath) ?? '') : '');
  const current = useSyncExternalStore(statePath ? engine.subscribe : noSub, getState, getState);

  // Entrance: once, when the component first appears.
  const entered = useRef(false);
  useLayoutEffect(() => {
    if (entered.current) return;
    entered.current = true;
    play(ref.current, cfg.custom ?? cfg.enter, reduced);
  }, [cfg.custom, cfg.enter, reduced]);

  const lastValue = useRef<string | null>(null);
  const valueJson = cfg.onValueChange ? JSON.stringify(state.value ?? null) : '';
  useEffect(() => {
    if (!cfg.onValueChange) return;
    if (lastValue.current !== null && lastValue.current !== valueJson) play(ref.current, cfg.onValueChange, reduced);
    lastValue.current = valueJson;
  }, [valueJson, cfg.onValueChange, reduced]);

  const hadErrors = useRef(false);
  const hasErrors = state.errors.length > 0;
  useEffect(() => {
    if (cfg.onError && hasErrors && !hadErrors.current) play(ref.current, cfg.onError, reduced);
    hadErrors.current = hasErrors;
  }, [hasErrors, cfg.onError, reduced]);

  const lastState = useRef<string | null>(null);
  useEffect(() => {
    if (!cfg.onState) return;
    if (lastState.current !== null && lastState.current !== current && cfg.onState[current]) play(ref.current, cfg.onState[current], reduced);
    lastState.current = current;
  }, [current, cfg.onState, reduced]);

  return (
    <div ref={ref} className="vf-motion" data-motion-key={nodeKey}>
      {children}
    </div>
  );
}

const noSub = () => () => undefined;
