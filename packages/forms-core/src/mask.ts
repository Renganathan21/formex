import type { ComponentSchema } from './types.js';

/**
 * Input masks: text formatted as it is typed, "1234567890" → "(123) 456-7890".
 *
 * Form.io-compatible: `inputMask` uses 9 (digit), a (letter), * (letter or digit); other
 * characters are written as they are; `allowMultipleMasks` + `inputMasks: [{ label, mask }]`
 * lets the user pick one (the value is then { value, maskName }).
 *
 * FormX adds named masks every app can share (registerMask: the company standard, set once)
 * and per-component settings under formx.mask: a mask name, or { pattern, tokens, transform,
 * store }. A mask can also be a function pair (format / parse) for anything a pattern cannot
 * express.
 */
export interface MaskDef {
  /** "(999) 999-9999". A backslash writes the next character as it is ("\\9"). */
  pattern?: string;
  /** Extra or replacement placeholder characters: { H: "[0-9A-Fa-f]" }. */
  tokens?: Record<string, string | RegExp>;
  /** Letters typed are changed to upper or lower case. */
  transform?: 'upper' | 'lower';
  /** "masked" (default, Form.io): store "(123) 456-7890". "raw": store "1234567890". */
  store?: 'masked' | 'raw';
  /** Shown for each character still to type, in the placeholder. Default "_". */
  placeholderChar?: string;
  /** Instead of a pattern: shown text from what was typed (and back). */
  format?: (raw: string) => string;
  parse?: (shown: string) => string;
  /** Extra check once complete: true, or an error message. */
  validate?: (raw: string, shown: string) => true | string;
  /** Name shown in the builder's mask list. */
  label?: string;
}

/** Form.io's placeholder characters, plus A (letter, upper-cased) and # (digit). */
export const MASK_TOKENS: Record<string, RegExp> = {
  '9': /\d/,
  '#': /\d/,
  a: /[a-zA-Z]/,
  A: /[a-zA-Z]/,
  '*': /[a-zA-Z0-9]/,
};

const MASKS = new Map<string, MaskDef>();

/** Adds (or replaces) a named mask for every form: registerMask('employee-id', { pattern: 'EMP-99999' }). */
export function registerMask(name: string, def: MaskDef): void {
  MASKS.set(name, def);
}

/** Every named mask, for the builder's list. */
export function maskNames(): Array<{ name: string; label: string; pattern?: string }> {
  return [...MASKS.entries()].map(([name, d]) => ({ name, label: d.label ?? name, ...(d.pattern ? { pattern: d.pattern } : {}) }));
}

export function getMask(name: string): MaskDef | undefined {
  return MASKS.get(name);
}

// A standard set (India and US first: the products' markets). Apps add their own with registerMask.
const builtIn: Array<[string, MaskDef]> = [
  ['phone-in', { label: 'Phone (India)', pattern: '+\\91 99999 99999' }],
  ['phone-us', { label: 'Phone (US)', pattern: '(999) 999-9999' }],
  ['pan', { label: 'PAN (India)', pattern: 'AAAAA9999A', transform: 'upper' }],
  ['aadhaar', { label: 'Aadhaar (India)', pattern: '9999 9999 9999' }],
  ['gstin', { label: 'GSTIN (India)', pattern: '99AAAAA9999A*Z*', transform: 'upper' }],
  ['ifsc', { label: 'IFSC (India)', pattern: 'AAAA0******', transform: 'upper' }],
  ['pin-in', { label: 'PIN code (India)', pattern: '999999' }],
  ['zip-us', { label: 'ZIP code (US)', pattern: '99999' }],
  ['ssn', { label: 'SSN (US)', pattern: '999-99-9999' }],
  ['card', { label: 'Card number', pattern: '9999 9999 9999 9999' }],
  ['date', { label: 'Date (dd/mm/yyyy)', pattern: '99/99/9999' }],
  ['time', { label: 'Time (hh:mm)', pattern: '99:99' }],
  [
    'iban',
    {
      label: 'IBAN',
      transform: 'upper',
      // Groups of four, any length up to 34 characters.
      format: (raw) => raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 34).replace(/(.{4})(?=.)/g, '$1 '),
      parse: (shown) => shown.replace(/\s/g, ''),
      validate: (raw) => (/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(raw) ? true : 'Enter a valid IBAN.'),
    },
  ],
];
for (const [n, d] of builtIn) registerMask(n, d);

const tokenOf = (ch: string, extra: Record<string, RegExp>) => extra[ch] ?? MASK_TOKENS[ch];

function compileTokens(tokens: MaskDef['tokens']): Record<string, RegExp> {
  const out: Record<string, RegExp> = {};
  for (const [k, v] of Object.entries(tokens ?? {})) out[k] = typeof v === 'string' ? new RegExp(v) : v;
  return out;
}

/** The pattern as slots: a token to fill, or a literal to write. */
function slotsOf(pattern: string, extra: Record<string, RegExp>): Array<{ token: RegExp; upper?: boolean } | { literal: string }> {
  const out: Array<{ token: RegExp; upper?: boolean } | { literal: string }> = [];
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]!;
    if (ch === '\\' && i + 1 < pattern.length) {
      out.push({ literal: pattern[++i]! });
      continue;
    }
    const t = tokenOf(ch, extra);
    out.push(t ? (ch === 'A' && !extra.A ? { token: t, upper: true } : { token: t }) : { literal: ch });
  }
  return out;
}

export interface MaskResult {
  /** What the input shows. */
  shown: string;
  /** Only the characters typed into the placeholders. */
  raw: string;
  /** Every placeholder filled. */
  complete: boolean;
}

/**
 * Formats typed text with a mask. Characters that do not fit the next placeholder are skipped;
 * literals are written as the text reaches them (and are accepted when typed).
 */
export function applyMask(input: string, mask: MaskDef): MaskResult {
  const text = mask.transform === 'upper' ? input.toUpperCase() : mask.transform === 'lower' ? input.toLowerCase() : input;
  if (mask.format) {
    const raw = mask.parse ? mask.parse(text) : text;
    const shown = mask.format(raw);
    return { shown, raw: mask.parse ? mask.parse(shown) : shown, complete: !mask.validate || mask.validate(mask.parse ? mask.parse(shown) : shown, shown) === true };
  }
  const slots = slotsOf(mask.pattern ?? '', compileTokens(mask.tokens));
  let shown = '';
  let raw = '';
  let pending = '';
  let i = 0;
  for (let s = 0; s < slots.length; s++) {
    const slot = slots[s]!;
    if ('literal' in slot) {
      // A run of literals ("+91 ", ") "): the part of it the text already starts with is
      // consumed (a formatted value re-applied); the run is written once more input follows.
      let run = slot.literal;
      while (s + 1 < slots.length && 'literal' in slots[s + 1]!) run += (slots[++s] as { literal: string }).literal;
      let k = 0;
      while (k < run.length && text[i + k] === run[k]) k++;
      i += k;
      pending += run;
      continue;
    }
    while (i < text.length && !slot.token.test(text[i]!)) i++;
    if (i >= text.length) return { shown, raw, complete: false };
    let ch = text[i++]!;
    if (slot.upper) ch = ch.toUpperCase();
    shown += pending + ch;
    pending = '';
    raw += ch;
  }
  return { shown, raw, complete: true };
}

/** The placeholder a mask suggests: "(___) ___-____". */
export function maskPlaceholder(mask: MaskDef): string {
  if (!mask.pattern) return '';
  const ph = mask.placeholderChar ?? '_';
  return slotsOf(mask.pattern, compileTokens(mask.tokens))
    .map((s) => ('literal' in s ? s.literal : ph))
    .join('');
}

/** A mask name or definition, resolved (unknown names: none). */
export function resolveMask(m: string | MaskDef | undefined | null): MaskDef | undefined {
  if (!m) return undefined;
  if (typeof m === 'string') return MASKS.get(m) ?? { pattern: m };
  if (typeof m === 'object' && 'preset' in m) {
    const base = MASKS.get(String((m as { preset?: string }).preset));
    const { preset: _p, ...rest } = m as MaskDef & { preset?: string };
    return base ? { ...base, ...rest } : rest;
  }
  return m;
}

/**
 * The mask a component uses: formx.mask (a name or settings, may extend a named one with
 * `preset`), else Form.io inputMask (a pattern, or a registered name). With allowMultipleMasks
 * the chosen one (`maskName`) from inputMasks.
 */
export function maskOf(schema: ComponentSchema, maskName?: string): MaskDef | undefined {
  const own = (schema.formx as { mask?: string | MaskDef } | undefined)?.mask;
  if (own) {
    const r = resolveMask(own);
    // Options only ({ store: "raw" }): they apply to the Form.io inputMask pattern.
    if (r && !r.pattern && !r.format && typeof schema.inputMask === 'string' && schema.inputMask) return { ...resolveMask(schema.inputMask), ...r };
    return r;
  }
  if (schema.allowMultipleMasks && Array.isArray(schema.inputMasks)) {
    const list = schema.inputMasks as Array<{ label: string; mask: string }>;
    const chosen = list.find((m) => m.label === maskName) ?? list[0];
    return chosen ? resolveMask(chosen.mask) : undefined;
  }
  return typeof schema.inputMask === 'string' && schema.inputMask ? resolveMask(schema.inputMask) : undefined;
}

/** Whether a stored value fits the component's mask (empty values do). */
export function matchesMask(schema: ComponentSchema, value: unknown): true | string {
  let v = value;
  let maskName: string | undefined;
  if (v && typeof v === 'object' && 'value' in (v as object)) {
    maskName = (v as { maskName?: string }).maskName;
    v = (v as { value?: unknown }).value;
  }
  if (v === null || v === undefined || v === '') return true;
  const mask = maskOf(schema, maskName);
  if (!mask) return true;
  const r = applyMask(String(v), mask);
  if (!r.complete) return 'mask';
  if (mask.store !== 'raw' && !mask.format && r.shown !== String(v)) return 'mask';
  if (mask.validate) {
    const ok = mask.validate(r.raw, r.shown);
    if (ok !== true) return ok;
  }
  return true;
}
