/**
 * @formx/forms-pages
 *
 * Generic building blocks for custom pages built in the FormX builder and rendered from the form
 * JSON alone: Stack, Grid, Card, Text, Stat, Badge, Image, Status, Progress tracker, Repeater,
 * Compare and Selection bar, plus Choice cards (an input). They combine into any page: results,
 * quotes and comparisons, payment or verification status, lists, dashboards. Each block loads
 * when a form uses it. Register them next to the built-in components; they appear in the
 * builder palette under "Pages":
 *
 *   registry.register([...builtInComponents, ...pagesComponents]);
 */
import { createElement, Fragment, type ComponentType } from 'react';
import { defineComponent, HoistedStyle, type ComponentInput, type ComponentRenderProps, type ReactComponentDefinition } from '@formx/forms-react';
import { blockComponents } from './blocks/definitions.js';
import { choiceCardsComponent } from './choice-cards.js';
import { codeComponents } from './code/definitions.js';
import { FORMX_PAGES_CSS } from './styles.js';

export const PACKAGE_NAME = '@formx/forms-pages';
export const VERSION = '0.1.0';

type R = ComponentType<ComponentRenderProps>;
const styled = (Render: R): R => {
  const Styled = (props: ComponentRenderProps) => createElement(Fragment, null, createElement(HoistedStyle, { id: 'formx-pages', css: FORMX_PAGES_CSS }), createElement(Render, props));
  return Styled;
};

/** Each block brings the shared stylesheet (React hoists it once into <head>). */
function withStyles(def: ComponentInput): ReactComponentDefinition {
  // On-demand blocks: wrap what load() returns, and define again so <Form> can still preload it.
  if (def.load) {
    const { render: _lazy, load, ...rest } = def;
    return defineComponent({ ...rest, load: () => load().then((m) => styled((typeof m === 'function' ? m : (m as { default: R }).default) as R)) });
  }
  return { ...def, render: styled(def.render as R) } as ReactComponentDefinition;
}

export const pagesComponents = [choiceCardsComponent, ...blockComponents, ...codeComponents].map(withStyles);
export { CODE_TYPES, codeFingerprint, codeHash, codeVerdict, pathAllowed, runnableJs } from '@formx/forms-core/code';
export type { CodeApproval, CodeBlockSchema, CodeOptions, CodeSandbox, CodeVerdict } from '@formx/forms-core';
export { FORMX_PAGES_CSS };
export type { CardSettings, GridSettings, StackSettings } from './blocks/layout.js';
export type { BadgeSettings, ImageSettings, StatSettings, TextSettings } from './blocks/content.js';
export type { StatusSettings, StepsSettings } from './blocks/status.js';
export type { StatusState } from './blocks/status-defaults.js';
export type { RepeaterSettings } from './blocks/repeater.js';
export type { CompareRow, CompareSettings, SelectionBarSettings } from './blocks/compare.js';
export type { TreeColumn, TreeSettings } from './blocks/tree.js';
