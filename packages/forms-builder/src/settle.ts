import { useEffect, useState } from 'react';

/**
 * The value once it has stopped changing for `ms` (the builder's previews and JSON editors):
 * typing does not rebuild a preview engine per keystroke. The first value is used at once.
 */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (Object.is(value, settled)) return;
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, settled, ms]);
  return settled;
}

/** How long the JSON editors wait after the last keystroke before checking and applying. */
export const JSON_PAUSE_MS = 400;
