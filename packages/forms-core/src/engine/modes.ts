import type { FormSchema, ModeOverride, RenderMode } from '../types.js';
import type { Node } from './tree.js';

/**
 * What each render mode runs (spec 8.7), with the team's view-mode decision:
 * in view mode show/hide and disable rules work (conditionals and logic *property*
 * actions), but nothing calculates and nothing writes data.
 *
 * Precedence, highest first: disableCalculation → component formx.modes →
 * form settings.formx.modes → this default matrix.
 */
export type Feature = 'calculate' | 'logic' | 'conditional';

/** How logic runs: all actions, property/schema actions only, or not at all. */
export type LogicLevel = 'all' | 'properties' | 'off';

const DEFAULTS: Record<RenderMode, { calculate: boolean; logic: LogicLevel; conditional: boolean; writes: boolean; validate: boolean; defaults: boolean }> = {
  create: { calculate: true, logic: 'all', conditional: true, writes: true, validate: true, defaults: true },
  edit: { calculate: true, logic: 'all', conditional: true, writes: true, validate: true, defaults: true },
  view: { calculate: false, logic: 'properties', conditional: true, writes: false, validate: false, defaults: false },
};

export interface ModeContext {
  mode: RenderMode;
  disableCalculation: boolean;
  form: FormSchema;
}

function override(node: Node | undefined, ctx: ModeContext): ModeOverride | undefined {
  return node?.schema.formx?.modes?.[ctx.mode];
}

function formOverride(ctx: ModeContext): ModeOverride | undefined {
  return ctx.form.settings?.formx?.modes?.[ctx.mode];
}

export function calculates(node: Node, ctx: ModeContext): boolean {
  if (ctx.disableCalculation) return false;
  return override(node, ctx)?.calculate ?? formOverride(ctx)?.calculate ?? DEFAULTS[ctx.mode].calculate;
}

export function logicLevel(node: Node, ctx: ModeContext): LogicLevel {
  const explicit = override(node, ctx)?.logic ?? formOverride(ctx)?.logic;
  if (explicit === false) return 'off';
  const base = DEFAULTS[ctx.mode].logic;
  // In view mode even an explicit `logic: true` never writes data.
  if (explicit === true) return ctx.mode === 'view' ? 'properties' : 'all';
  return base;
}

export function conditionalsRun(node: Node, ctx: ModeContext): boolean {
  return override(node, ctx)?.conditional ?? formOverride(ctx)?.conditional ?? DEFAULTS[ctx.mode].conditional;
}

/** Whether the mode may write data at all (clearOnHide, refresh resets, logic values). */
export function writes(ctx: ModeContext): boolean {
  return DEFAULTS[ctx.mode].writes;
}

export function validates(ctx: ModeContext): boolean {
  return DEFAULTS[ctx.mode].validate;
}

export function appliesDefaults(ctx: ModeContext): boolean {
  return DEFAULTS[ctx.mode].defaults;
}

/** A view-mode calculation is display-only unless formx.modes.view.persist is set. */
export function persistsCalculation(node: Node, ctx: ModeContext): boolean {
  if (ctx.mode !== 'view') return true;
  return override(node, ctx)?.persist === true;
}

export function calculateOnLoad(node: Node, ctx: ModeContext): 'never' | 'ifEmpty' | 'always' {
  const explicit = override(node, ctx)?.calculateOnLoad ?? formOverride(ctx)?.calculateOnLoad;
  if (explicit) return explicit;
  // Edit mode keeps saved non-empty calculated values on load (spec 8.7, patch item 2).
  return ctx.mode === 'edit' ? 'ifEmpty' : 'always';
}
