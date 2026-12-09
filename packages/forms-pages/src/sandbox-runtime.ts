/**
 * @formx/forms-pages/sandbox-runtime.js: the modules a formxReact block may import inside its
 * sandboxed frame (spec 15.3 allowlist): react, react-dom/client and motion (a small subset of
 * Framer Motion's API: motion.div / span / p / h1–h3 / section / button / li / ul / svg / path
 * with initial, animate and transition, played with the Web Animations API).
 *
 * The app serves this file (it is self-contained: React included) and passes its URL as
 * options.code.runtimeUrl. It runs only inside the frame, never on the app's page.
 */
import * as React from 'react';
import * as ReactDomClient from 'react-dom/client';
import * as JsxRuntime from 'react/jsx-runtime';

type Style = Record<string, string | number>;
interface Transition {
  duration?: number;
  delay?: number;
  ease?: string;
}
interface MotionProps {
  initial?: Style | false;
  animate?: Style;
  transition?: Transition;
  style?: React.CSSProperties;
  [key: string]: unknown;
}

const PX = new Set(['x', 'y']);
/** Framer-style values to CSS: x / y / scale / rotate become a transform. */
function toCss(s: Style | undefined): Keyframe {
  const out: Keyframe = {};
  const t: string[] = [];
  for (const [k, v] of Object.entries(s ?? {})) {
    if (PX.has(k)) t.push(`translate${k.toUpperCase()}(${typeof v === 'number' ? `${v}px` : v})`);
    else if (k === 'scale') t.push(`scale(${v})`);
    else if (k === 'rotate') t.push(`rotate(${typeof v === 'number' ? `${v}deg` : v})`);
    else out[k] = v as string;
  }
  if (t.length) out.transform = t.join(' ');
  return out;
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function make(tag: string) {
  const M = React.forwardRef<Element, MotionProps>(function Motion(props, ref) {
    const { initial: i, animate: a, transition: tr, style, ...rest } = props;
    const initial = i as Style | false | undefined;
    const animate = a as Style | undefined;
    const transition = tr as Transition | undefined;
    const local = React.useRef<Element | null>(null);
    const target = JSON.stringify(animate ?? {});
    React.useLayoutEffect(() => {
      const el = local.current as HTMLElement | null;
      if (!el || !animate || typeof el.animate !== 'function') return;
      const from = initial === false ? toCss(animate) : toCss(initial || undefined);
      const to = toCss(animate);
      // Reduced motion: an instant fade, as everywhere in FormX.
      const frames = reduced() ? [{ opacity: 0 }, { opacity: 1 }] : [from, to];
      const ms = reduced() ? 1 : Math.round((transition?.duration ?? 0.3) * 1000);
      el.animate(frames, { duration: ms, delay: reduced() ? 0 : Math.round((transition?.delay ?? 0) * 1000), easing: transition?.ease ?? 'ease-out', fill: 'both' });
      // Re-runs when the target values change (`target` is their JSON).
    }, [target]);
    const setRef = (el: Element | null) => {
      local.current = el;
      if (typeof ref === 'function') ref(el);
      else if (ref) ref.current = el;
    };
    return React.createElement(tag, { ...rest, style, ref: setRef });
  });
  return M;
}

const TAGS = ['div', 'span', 'p', 'h1', 'h2', 'h3', 'section', 'button', 'li', 'ul', 'svg', 'path', 'circle', 'img', 'a'];
const motion = Object.fromEntries(TAGS.map((t) => [t, make(t)]));

(globalThis as { __formxModules?: Record<string, unknown> }).__formxModules = {
  react: React,
  'react/jsx-runtime': JsxRuntime,
  'react-dom/client': ReactDomClient,
  motion: { motion },
};
