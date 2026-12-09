import * as React from 'react';
import { createElement, useCallback, useInsertionEffect, useRef, type ReactElement } from 'react';

/**
 * React 18.3 and 19 support. Each helper uses React 19's own API when it is there and a small
 * equivalent on React 18. The choice is made once, when the module loads, so hooks are always
 * called in the same order.
 */

// Read through a plain object so bundlers do not warn about exports React 18 does not have.
const R = React as unknown as Record<string, unknown>;

/** True on React 19 and newer. */
export const IS_REACT_19 = typeof R.use === 'function';

type Thenable<T> = PromiseLike<T> & { status?: 'pending' | 'fulfilled' | 'rejected'; value?: T; reason?: unknown };

/** React 18: Suspense retries the render once the thrown promise settles (the same promise must be passed again). */
function readPromise<T>(p: Thenable<T>): T {
  if (p.status === 'fulfilled') return p.value as T;
  if (p.status === 'rejected') throw p.reason;
  if (p.status !== 'pending') {
    p.status = 'pending';
    p.then(
      (v) => {
        p.status = 'fulfilled';
        p.value = v;
      },
      (e: unknown) => {
        p.status = 'rejected';
        p.reason = e;
      },
    );
  }
  throw p;
}

/**
 * React 19's use(promise): suspends until a cached promise settles. Needs a <Suspense> above it.
 * Like use(), it may be called conditionally.
 */
export const suspendOn: <T>(promise: Promise<T>) => T = IS_REACT_19 ? (R.use as <T>(p: Promise<T>) => T) : readPromise;

/** React 19.2's useEffectEvent: a stable function that always calls the latest `fn`. */
export const useEffectEvent: <A extends unknown[], T>(fn: (...args: A) => T) => (...args: A) => T =
  typeof R.useEffectEvent === 'function'
    ? (R.useEffectEvent as <A extends unknown[], T>(fn: (...args: A) => T) => (...args: A) => T)
    : function useEffectEventShim<A extends unknown[], T>(fn: (...args: A) => T) {
        const latest = useRef(fn);
        useInsertionEffect(() => {
          latest.current = fn;
        });
        return useCallback((...args: A) => latest.current(...args), []);
      };

/** React 18: the <style> added for each sheet (one lookup per mount, however many cells use it). */
const injected = new Map<string, HTMLStyleElement>();

/**
 * A style sheet shared by every instance: one <style> in the document whatever the number of
 * forms or grids. React 19 hoists it (<style href precedence>, also on the server); React 18
 * adds it to <head> once, before the first paint.
 */
export const HoistedStyle: (props: { id: string; css: string }) => ReactElement | null = IS_REACT_19 ? HoistedStyle19 : HoistedStyle18;

function HoistedStyle19({ id, css }: { id: string; css: string }): ReactElement {
  return createElement('style', { href: id, precedence: 'default' }, css);
}

function HoistedStyle18({ id, css }: { id: string; css: string }): null {
  useInsertionEffect(() => {
    if (typeof document === 'undefined' || injected.get(id)?.isConnected) return;
    const el = document.createElement('style');
    injected.set(id, el);
    el.setAttribute('data-formx', id);
    el.textContent = css;
    document.head.appendChild(el);
  }, [id, css]);
  return null;
}
