import { LIST_VIEW_FEATURES, ROW_FEATURES } from '@formx/forms-core';
import type { ComponentType } from 'react';
import { choiceComponents } from './components/choice.js';
import { dateRangeComponents } from './components/daterange.js';
import { inputComponents } from './components/inputs.js';
import { layoutComponents } from './components/layout.js';
import { miscComponents } from './components/misc.js';
import { picklistComponents } from './components/picklist-shared.js';
import { createReactRegistry, defineComponent, type ComponentRenderProps, type ReactComponentDefinition, type ReactComponentRegistry } from './registry.js';

type Render = ComponentType<ComponentRenderProps>;
// Less common components load when a form uses them: <Form> fetches the types its schema
// names before its first render, so they never show a loading state there.
const dataPart = (name: 'DataGrid' | 'EditGrid' | 'DataMap' | 'NestedForm' | 'ListField') => () => import('./components/data.js').then((m) => m[name] as Render);
const extraPart = (name: 'FileInput' | 'Signature' | 'Address' | 'Recaptcha') => () => import('./components/misc-extra.js').then((m) => m[name] as Render);

const onDemandComponents = [
  defineComponent({ type: 'datagrid', load: dataPart('DataGrid'), builder: { title: 'Data Grid', group: 'data', icon: 'th', weight: 30 } }),
  defineComponent({ type: 'editgrid', load: dataPart('EditGrid'), builder: { title: 'Edit Grid', group: 'data', icon: 'tasks', weight: 40 } }),
  defineComponent({ type: 'datamap', load: dataPart('DataMap'), builder: { title: 'Data Map', group: 'data', icon: 'th-list', weight: 20 } }),
  defineComponent({ type: 'form', load: dataPart('NestedForm'), builder: { title: 'Nested Form', group: 'premium', icon: 'wpforms', weight: 0 } }),
  defineComponent({ type: 'file', load: extraPart('FileInput'), builder: { title: 'File', group: 'premium', icon: 'file', weight: 100 } }),
  defineComponent({ type: 'signature', load: extraPart('Signature'), builder: { title: 'Signature', group: 'advanced', icon: 'pencil', weight: 120 } }),
  defineComponent({ type: 'address', load: extraPart('Address'), builder: { title: 'Address', group: 'advanced', icon: 'home', weight: 35 } }),
  defineComponent({ type: 'recaptcha', load: extraPart('Recaptcha'), builder: { title: 'reCAPTCHA', group: 'premium', icon: 'refresh', weight: 40 } }),
  // A list of values with its own components per item, summarised in one line (works as a table column).
  defineComponent({
    type: 'formxList',
    kind: 'array',
    schema: { input: true, key: 'list', label: 'List', tableView: true, components: [] },
    emptyValue: () => [],
    toString: (v) => (Array.isArray(v) ? `${v.length} item${v.length === 1 ? '' : 's'}` : ''),
    features: [...ROW_FEATURES, ...LIST_VIEW_FEATURES],
    load: dataPart('ListField'),
    builder: { title: 'List field', group: 'data', icon: 'list-ul', weight: 35, description: 'A list in one field or table cell' },
  }),
  // One input whose kind (text, number, yes/no, choice, date…) comes from the data: questionnaires.
  defineComponent({
    type: 'dynamicField',
    kind: 'input',
    schema: { input: true, key: 'answer', label: 'Answer', tableView: true, formx: { dynamic: { type: '{{ row.answerType }}', options: '{{ row.options }}' } } },
    emptyValue: () => null,
    isEmpty: (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0),
    load: () => import('./components/dynamic.js').then((m) => m.DynamicField as Render),
    builder: { title: 'Dynamic field', group: 'data', icon: 'magic', weight: 36, description: 'Its type comes from the data' },
    editForm: {
      add: {
        display: [
          { type: 'textfield', key: 'formx.dynamic.type', label: 'Field type', input: true, placeholder: '{{ row.answerType }}', description: 'text, textarea, number, yesno, select, multi, date or email' } as never,
          { type: 'textfield', key: 'formx.dynamic.options', label: 'Options (select / multi)', input: true, placeholder: '{{ row.options }}', description: 'A list, or "Low, Medium, High"' } as never,
          { type: 'textfield', key: 'formx.dynamic.placeholder', label: 'Placeholder', input: true } as never,
        ],
      },
    },
  }),
  // Loads data for a page (an API call on load, on change, on a timer or an event); not shown.
  defineComponent({
    type: 'formxDataSource',
    kind: 'content',
    schema: { input: false, key: 'dataSource', label: 'Data source', tableView: false, formx: { source: { when: 'load' } } },
    load: () => import('./components/data-source.js').then((m) => m.DataSource as Render),
    builder: { title: 'Data source', group: 'data', icon: '⇅', weight: 50 },
  }),
];

export const builtInComponents: ReactComponentDefinition[] = [...inputComponents, ...choiceComponents, ...layoutComponents, ...onDemandComponents, ...miscComponents, ...picklistComponents, ...dateRangeComponents];

/** Registry with every built-in component. Custom components are added with registerComponents(). */
export function createDefaultRegistry(): ReactComponentRegistry {
  const r = createReactRegistry();
  r.register(builtInComponents);
  return r;
}

/**
 * The process-wide registry <Form> uses when none is passed. Register custom components at
 * app start-up, before the first render (like Form.io Components.setComponents).
 */
export const defaultReactRegistry: ReactComponentRegistry = createDefaultRegistry();

export function registerComponents(defs: ReactComponentDefinition | ReactComponentDefinition[], registry: ReactComponentRegistry = defaultReactRegistry): void {
  registry.register(defs);
}
