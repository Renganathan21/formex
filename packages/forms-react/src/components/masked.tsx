import { useLayoutEffect, useRef, type ChangeEvent, type InputHTMLAttributes } from 'react';
import { applyMask, maskPlaceholder, type MaskDef } from '@formx/forms-core';

/** Where the cursor goes after formatting: after the same number of typed characters. */
function caretAfter(mask: MaskDef, raw: string, count: number): number {
  if (mask.format) return mask.format(raw.slice(0, count)).length;
  return applyMask(raw.slice(0, count), mask).shown.length;
}

export interface MaskedInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  mask: MaskDef;
  /** The stored value (masked or raw, as mask.store says). */
  value: unknown;
  onValue: (stored: string) => void;
}

/**
 * A text input that formats as it is typed ("1234567890" → "(123) 456-7890"), keeps the cursor
 * after the character just typed, and lets Backspace remove the character before a literal
 * (instead of getting stuck on ") " or "-").
 */
export function MaskedInput({ mask, value, onValue, placeholder, ...rest }: MaskedInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const stored = value === null || value === undefined ? '' : String(value);
  const shown = mask.store === 'raw' ? applyMask(stored, mask).shown : stored;
  const digitsOnly = !!mask.pattern && !mask.tokens && /^[^a*A]*$/.test(mask.pattern.replace(/\\./g, ''));

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && caret.current !== null && document.activeElement === el) el.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const typed = e.target.value;
    const at = e.target.selectionStart ?? typed.length;
    let r = applyMask(typed, mask);
    let rawBefore = applyMask(typed.slice(0, at), mask).raw.length;
    const deleting = (e.nativeEvent as InputEvent).inputType?.startsWith('delete');
    // Backspace removed only a literal: remove the typed character before it instead.
    if (deleting && r.shown === shown && rawBefore > 0 && (e.nativeEvent as InputEvent).inputType === 'deleteContentBackward') {
      const raw = r.raw.slice(0, rawBefore - 1) + r.raw.slice(rawBefore);
      r = applyMask(raw, mask);
      rawBefore -= 1;
    }
    caret.current = caretAfter(mask, r.raw, rawBefore);
    onValue(mask.store === 'raw' ? r.raw : r.shown);
  };

  return (
    <input
      {...rest}
      ref={ref}
      value={shown}
      placeholder={placeholder || maskPlaceholder(mask)}
      inputMode={rest.inputMode ?? (digitsOnly ? 'numeric' : undefined)}
      autoComplete={rest.autoComplete ?? 'off'}
      onChange={onChange}
    />
  );
}
