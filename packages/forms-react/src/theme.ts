import type { CSSProperties } from 'react';

/**
 * A form's look, set in the builder (Form settings → Theme) and saved as `formx.theme`. It
 * only sets the design tokens every component already uses (--v-*), so a theme costs nothing
 * at run time and custom CSS still wins.
 */
export interface FormTheme {
  /** Brand colour: buttons, focus rings, selected cards. Any CSS colour. */
  primary?: string;
  /** Corner rounding. */
  radius?: 'none' | 'small' | 'medium' | 'large' | 'round';
  /** How much fits on screen: compact (business forms), comfortable, spacious (public pages). */
  density?: 'compact' | 'comfortable' | 'spacious';
  /** Font family (the app loads web fonts). */
  font?: string;
  /** Page and card background, and text colour. */
  surface?: string;
  text?: string;
}

const RADIUS: Record<NonNullable<FormTheme['radius']>, [string, string]> = {
  none: ['0px', '0px'],
  small: ['4px', '6px'],
  medium: ['6px', '8px'],
  large: ['10px', '14px'],
  round: ['999px', '20px'],
};
const DENSITY: Record<NonNullable<FormTheme['density']>, Record<string, string>> = {
  compact: {},
  comfortable: { '--v-control-h': '40px', '--v-space': '18px', '--v-space-col': '20px', '--v-font-size': '15px' },
  spacious: { '--v-control-h': '46px', '--v-space': '24px', '--v-space-col': '24px', '--v-font-size': '16px' },
};
const SAFE = /^[#\w\s,.'"()%-]+$/;

/** The CSS variables for a theme (unsafe values are skipped). */
export function themeStyle(theme: FormTheme | undefined): CSSProperties | undefined {
  if (!theme || typeof theme !== 'object') return undefined;
  const v: Record<string, string> = {};
  const ok = (x: unknown): x is string => typeof x === 'string' && x.trim() !== '' && SAFE.test(x);
  if (ok(theme.primary)) {
    v['--v-color-primary'] = theme.primary;
    v['--v-color-primary-hover'] = `color-mix(in srgb, ${theme.primary} 86%, black)`;
    v['--v-color-primary-soft'] = `color-mix(in srgb, ${theme.primary} 10%, white)`;
  }
  if (theme.radius && RADIUS[theme.radius]) [v['--v-radius'], v['--v-radius-lg']] = RADIUS[theme.radius];
  if (theme.density && DENSITY[theme.density]) Object.assign(v, DENSITY[theme.density]);
  if (ok(theme.font)) v['--v-font-body'] = theme.font;
  if (ok(theme.surface)) v['--v-color-surface'] = theme.surface;
  if (ok(theme.text)) v['--v-color-text'] = theme.text;
  return Object.keys(v).length ? (v as CSSProperties) : undefined;
}
