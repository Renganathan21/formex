import type { ComponentType } from 'react';
import { defineComponent, type ComponentRenderProps } from '@formx/forms-react';

/**
 * Code blocks (spec 15.3): when the blocks are not enough. HTML + CSS + a mount(el, ctx) script
 * (formxCode) or a React component in JSX (formxReact), compiled in the builder. They run in a
 * sandboxed frame, only when the app turns code on, and outside preview only when approved.
 * Settings are edited in the builder's Code section (source, reads, writes, events, approval).
 */
type R = ComponentType<ComponentRenderProps>;
const load = () => import('./CodeBlock.js').then((m) => m.CodeBlock as unknown as R);
// Defaults are merged into stored blocks at load: they must never change what runs (the hash),
// so code fields have no defaults. The builder gives a new block its starter code.
const BASE = { input: false, tableView: false, sandbox: 'iframe' };

export const codeComponents = [
  defineComponent({
    type: 'formxCode',
    kind: 'layout',
    schema: { ...BASE, key: 'codeBlock', label: 'Code block' },
    load,
    builder: { title: 'Code block', group: 'pages', icon: '</>', weight: 40, description: 'Your own HTML, CSS and JavaScript, sandboxed' },
  }),
  defineComponent({
    type: 'formxReact',
    kind: 'layout',
    schema: { ...BASE, key: 'reactBlock', label: 'React block' },
    load,
    builder: { title: 'React block', group: 'pages', icon: '⚛', weight: 41, description: 'Your own React component (JSX), compiled and sandboxed' },
  }),
];
