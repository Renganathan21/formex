import type { ComponentType } from 'react';
import type { ComponentSchema } from '@formx/forms-core';
import { defineComponent, type ComponentRenderProps, type EditFormSpec } from '@formx/forms-react';
import { GAPS, TONES, showIfField } from './options.js';
import { DEFAULT_STATES } from './status-defaults.js';

/**
 * Page blocks: generic building blocks for any custom page (results, quotes, statuses, lists,
 * dashboards). Each loads when a form uses it. Settings live under schema.formx.<name>; every
 * text can be a template ({{ data.x }}, {{ page.x }}, inside lists {{ item.x }}).
 */
type R = ComponentType<ComponentRenderProps>;
const part = <M,>(load: () => Promise<M>, name: keyof M) => () => load().then((m) => m[name] as unknown as R);
const layout = () => import('./layout.js');
const content = () => import('./content.js');
const status = () => import('./status.js');
const repeater = () => import('./repeater.js');
const compare = () => import('./compare.js');
const tree = () => import('./tree.js');
const animation = () => import('./animation.js');

const sel = (key: string, label: string, values: Array<{ label: string; value: string }>, extra: object = {}) => ({ type: 'select', key, label, input: true, widget: 'html5', dataSrc: 'values', data: { values }, ...extra });
const text = (key: string, label: string, extra: object = {}) => ({ type: 'textfield', key, label, input: true, ...extra });
const num = (key: string, label: string, extra: object = {}) => ({ type: 'number', key, label, input: true, ...extra });
const check = (key: string, label: string, extra: object = {}) => ({ type: 'checkbox', key, label, input: true, ...extra });
const grid = (key: string, label: string, components: object[], extra: object = {}) => ({ type: 'datagrid', key, label, input: true, reorder: true, components, ...extra });
const tab = (key: string, label: string, components: object[]): EditFormSpec => ({ tabs: [{ key, label, components: [...components, showIfField] as unknown as ComponentSchema[] }] });
const v = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ label, value }));
const FORMATS = v({ text: 'As is', number: 'Number', currency: 'Currency', percent: 'Percent', compact: 'Compact (1.2K)' });
const ICONS = v({ '': 'None', success: 'Success mark', failed: 'Failed mark', cancelled: 'Cancelled mark', warning: 'Warning mark', pending: 'Clock', shield: 'Shield', doc: 'Document', user: 'Person', family: 'Family', home: 'Home', car: 'Car', health: 'Health', life: 'Life', travel: 'Travel', business: 'Business', star: 'Star', bolt: 'Bolt', eye: 'Eye', compare: 'Compare' });
const WRAPPER = { input: false, tableView: false, components: [] as unknown[] };

export const blockComponents = [
  defineComponent({
    type: 'formxStack',
    kind: 'layout',
    schema: { ...WRAPPER, key: 'stack', label: 'Stack', formx: { stack: { direction: 'column', gap: 'md' } } },
    load: part(layout, 'Stack'),
    builder: { title: 'Stack', group: 'pages', icon: '☰', weight: 1, description: 'Components in a row or a column, with even spacing' },
    editForm: tab('block', 'Stack', [
      sel('formx.stack.direction', 'Direction', v({ column: 'Column (top to bottom)', row: 'Row (side by side)' })),
      sel('formx.stack.gap', 'Spacing', GAPS),
      sel('formx.stack.align', 'Align across', v({ '': 'Default', start: 'Start', center: 'Centre', end: 'End', stretch: 'Stretch', baseline: 'Text baseline' })),
      sel('formx.stack.justify', 'Distribute along', v({ '': 'Default', start: 'Start', center: 'Centre', end: 'End', between: 'Space between', around: 'Space around' })),
      check('formx.stack.wrap', 'Wrap onto more lines'),
      num('formx.stack.stackBelow', 'Row becomes a column below (px)', { placeholder: '640' }),
    ]),
  }),
  defineComponent({
    type: 'formxGrid',
    kind: 'layout',
    schema: { ...WRAPPER, key: 'grid', label: 'Grid', formx: { grid: { min: 240, gap: 'md' } } },
    load: part(layout, 'Grid'),
    builder: { title: 'Grid', group: 'pages', icon: '▦', weight: 2, description: 'Responsive columns: as many as fit' },
    editForm: tab('block', 'Grid', [
      num('formx.grid.min', 'Each column at least (px)', { description: 'As many columns as fit; one column on phones.' }),
      num('formx.grid.columns', 'Or exactly this many columns'),
      sel('formx.grid.gap', 'Spacing', GAPS),
    ]),
  }),
  defineComponent({
    type: 'formxCard',
    kind: 'layout',
    schema: { ...WRAPPER, key: 'card', label: 'Card', formx: { card: { variant: 'outline', padding: 'md' } } },
    load: part(layout, 'Card'),
    builder: { title: 'Card', group: 'pages', icon: '▢', weight: 3, description: 'A surface for anything; clickable and selectable' },
    editForm: tab('block', 'Card', [
      sel('formx.card.variant', 'Look', v({ outline: 'Outline', raised: 'Raised (shadow)', tinted: 'Tinted', plain: 'Plain' })),
      sel('formx.card.tone', 'Colour', TONES),
      sel('formx.card.padding', 'Padding', v({ none: 'None', sm: 'Small', md: 'Medium', lg: 'Large' })),
      text('formx.card.title', 'Title', { placeholder: '{{ item.name }}' }),
      text('formx.card.subtitle', 'Subtitle'),
      sel('formx.card.icon', 'Icon', ICONS),
      text('formx.card.badge', 'Corner label', { placeholder: 'Best value' }),
      text('formx.card.image', 'Image URL'),
      text('formx.card.selected', 'Highlighted when', { placeholder: '{{ selected }}', description: 'In a list with selection, {{ selected }} is true for selected items.' }),
      text('formx.card.disabled', 'Muted when', { placeholder: '{{ !item.available }}' }),
    ]),
  }),
  defineComponent({
    type: 'formxText',
    kind: 'content',
    schema: { input: false, tableView: false, key: 'text', label: 'Text', formx: { text: { text: 'Text', variant: 'body' } } },
    load: part(content, 'Text'),
    builder: { title: 'Text', group: 'pages', icon: 'T', weight: 4, description: 'A heading, a paragraph or a label' },
    editForm: tab('block', 'Text', [
      { type: 'textarea', key: 'formx.text.text', label: 'Text', input: true, rows: 2, description: 'Templates: {{ data.name }}, {{ page.x }}, {{ item.x }}.' },
      sel('formx.text.variant', 'Style', v({ display: 'Display (hero)', title: 'Title', heading: 'Heading', subheading: 'Subheading', body: 'Body', small: 'Small', caption: 'Caption', overline: 'Overline (small caps)' })),
      sel('formx.text.tone', 'Colour', [{ label: 'Default', value: '' }, { label: 'Muted', value: 'muted' }, ...TONES]),
      sel('formx.text.align', 'Align', v({ '': 'Default', start: 'Start', center: 'Centre', end: 'End' })),
      num('formx.text.lines', 'At most lines (… after)'),
    ]),
  }),
  defineComponent({
    type: 'formxStat',
    kind: 'content',
    schema: { input: false, tableView: false, key: 'stat', label: 'Stat', formx: { stat: { label: 'Total', value: '{{ data.total }}', format: 'number' } } },
    load: part(content, 'Stat'),
    builder: { title: 'Stat', group: 'pages', icon: '#', weight: 5, description: 'A labelled number: a price, a count, a rate' },
    editForm: tab('block', 'Stat', [
      text('formx.stat.label', 'Label'),
      text('formx.stat.value', 'Value', { placeholder: '{{ item.totalPremium }}' }),
      sel('formx.stat.format', 'Format', FORMATS),
      text('formx.stat.currency', 'Currency', { placeholder: 'AED' }),
      text('formx.stat.prefix', 'Before the value'),
      text('formx.stat.suffix', 'After the value', { placeholder: '/year' }),
      text('formx.stat.hint', 'Hint under it'),
      text('formx.stat.delta', 'Change', { placeholder: '{{ data.change }}' }),
      check('formx.stat.lowerIsBetter', 'Lower is better (a drop shows green)'),
      sel('formx.stat.size', 'Size', v({ sm: 'Small', md: 'Medium', lg: 'Large' })),
    ]),
  }),
  defineComponent({
    type: 'formxBadge',
    kind: 'content',
    schema: { input: false, tableView: false, key: 'badge', label: 'Badge', formx: { badge: { text: 'New', tone: 'primary' } } },
    load: part(content, 'Badge'),
    builder: { title: 'Badge', group: 'pages', icon: '●', weight: 6, description: 'A short tag or status' },
    editForm: tab('block', 'Badge', [
      text('formx.badge.text', 'Text'),
      text('formx.badge.tone', 'Colour', { placeholder: 'success', description: 'neutral, primary, success, warning, danger, info, or a template such as {{ item.ok ? "success" : "danger" }}.' }),
      sel('formx.badge.look', 'Look', v({ soft: 'Soft', solid: 'Solid', outline: 'Outline' })),
      sel('formx.badge.icon', 'Icon', ICONS),
    ]),
  }),
  defineComponent({
    type: 'formxImage',
    kind: 'content',
    schema: { input: false, tableView: false, key: 'image', label: 'Image', formx: { image: {} } },
    load: part(content, 'Image'),
    builder: { title: 'Image', group: 'pages', icon: '🖼', weight: 7, description: 'A logo, photo or illustration' },
    editForm: tab('block', 'Image', [
      text('formx.image.src', 'Image URL', { placeholder: '{{ item.logo }}' }),
      text('formx.image.alt', 'Description (for screen readers)'),
      sel('formx.image.fit', 'Fit', v({ cover: 'Fill the box', contain: 'Show all of it' })),
      num('formx.image.ratio', 'Width ÷ height', { placeholder: '1.78' }),
      num('formx.image.width', 'Width (px)'),
      sel('formx.image.rounded', 'Corners', v({ none: 'Square', md: 'Rounded', full: 'Circle' })),
    ]),
  }),
  defineComponent({
    type: 'formxStatusView',
    kind: 'layout',
    schema: { ...WRAPPER, key: 'status', label: 'Status', formx: { status: { value: '{{ page.status }}', states: DEFAULT_STATES } } },
    load: part(status, 'StatusView'),
    builder: { title: 'Status', group: 'pages', icon: '✓', weight: 10, description: 'Where something stands, with states you define: payment, verification, approval…' },
    editForm: tab('block', 'Status', [
      text('formx.status.value', 'Status value', { placeholder: '{{ page.payment.status }}', description: 'Its value picks the state below. A Data source can refresh it every few seconds.' }),
      grid('formx.status.states', 'States', [
        text('match', 'When the value is', { placeholder: 'paid, success' }),
        sel('tone', 'Colour', TONES),
        sel('icon', 'Mark', ICONS),
        text('title', 'Title'),
        text('message', 'Message'),
        check('busy', 'Still working'),
      ], { description: 'Leave "When the value is" empty on one state: it is used when nothing else matches.' }),
      grid('formx.status.details', 'Details', [text('label', 'Label'), text('value', 'Value', { placeholder: '{{ page.payment.ref }}' })]),
      sel('formx.status.size', 'Size', v({ full: 'Full (a result page)', compact: 'Compact (inline)' })),
    ]),
  }),
  defineComponent({
    type: 'formxSteps',
    kind: 'content',
    schema: { input: false, tableView: false, key: 'steps', label: 'Progress', formx: { steps: { steps: [{ key: 'submitted', label: 'Submitted' }, { key: 'review', label: 'In review' }, { key: 'approved', label: 'Approved' }], current: '{{ page.stage }}' } } },
    load: part(status, 'ProgressSteps'),
    builder: { title: 'Progress tracker', group: 'pages', icon: '⋯', weight: 11, description: 'Submitted → Verified → Approved' },
    editForm: tab('block', 'Steps', [
      grid('formx.steps.steps', 'Steps', [text('key', 'Key'), text('label', 'Label'), text('hint', 'Hint')]),
      text('formx.steps.current', 'Current step', { placeholder: '{{ page.stage }}', description: 'A step key, or its number from 1.' }),
      text('formx.steps.failed', 'Current step failed when', { placeholder: "{{ page.kyc === 'rejected' }}" }),
      text('formx.steps.done', 'All done when'),
      sel('formx.steps.direction', 'Direction', v({ horizontal: 'Across', vertical: 'Down' })),
    ]),
  }),
  defineComponent({
    type: 'formxRepeater',
    kind: 'layout',
    schema: { ...WRAPPER, key: 'list', label: 'List', formx: { list: { items: '{{ page.items }}', layout: 'grid', min: 260 } } },
    load: part(repeater, 'Repeater'),
    builder: { title: 'Repeater (list)', group: 'pages', icon: '≣', weight: 20, description: 'The components inside, once per item: cards, rows, tiles' },
    editForm: tab('block', 'List', [
      text('formx.list.items', 'Items', { placeholder: '{{ page.offers }}', description: 'A list in the data. Inside, use {{ item.x }}, {{ index }} and {{ selected }}.' }),
      text('formx.list.key', 'Item key', { placeholder: 'id' }),
      sel('formx.list.layout', 'Layout', v({ list: 'List (one per row)', grid: 'Grid (tiles)', carousel: 'Carousel (scroll sideways)' })),
      num('formx.list.min', 'Tile width at least (px)'),
      sel('formx.list.gap', 'Spacing', GAPS),
      text('formx.list.selection.path', 'Selected keys are in', { placeholder: 'page.compare', description: 'A card step "Toggle" with {{ item.id }} adds and removes.' }),
      text('formx.list.search.fields', 'Search in fields', { placeholder: 'name, insurer', description: 'Shows a search box. Comma separated.' }),
      text('formx.list.search.placeholder', 'Search placeholder'),
      grid('formx.list.sorts', 'Sort options', [text('label', 'Label'), text('by', 'Field'), sel('dir', 'Order', v({ asc: 'Low to high', desc: 'High to low' }))]),
      grid('formx.list.filters', 'Filter chips', [text('label', 'Label'), text('if', 'Keep items where', { placeholder: '{{ item.rating >= 4 }}' })]),
      num('formx.list.pageSize', 'Show this many, then "Show more"'),
      text('formx.list.loading', 'Loading when', { placeholder: '{{ page.loading }}' }),
      num('formx.list.skeletons', 'Placeholders while loading'),
      text('formx.list.empty', 'When empty', { placeholder: 'No offers yet.' }),
    ]),
  }),
  defineComponent({
    type: 'formxCompare',
    kind: 'content',
    schema: { input: false, tableView: false, key: 'compare', label: 'Compare', formx: { compare: { items: '{{ page.items }}', heading: '{{ item.name }}', differences: true } } },
    load: part(compare, 'Compare'),
    builder: { title: 'Compare', group: 'pages', icon: '⇆', weight: 21, description: 'Items side by side, row by row; only differences; best value' },
    editForm: tab('block', 'Compare', [
      text('formx.compare.items', 'Items', { placeholder: '{{ page.offers }}' }),
      text('formx.compare.key', 'Item key', { placeholder: 'id' }),
      text('formx.compare.only', 'Only these keys', { placeholder: '{{ page.compare }}', description: 'Empty: all items.' }),
      text('formx.compare.heading', 'Column title', { placeholder: '{{ item.planVal }}' }),
      text('formx.compare.subheading', 'Column subtitle', { placeholder: '{{ item.insurer }}' }),
      grid('formx.compare.rows', 'Rows', [text('group', 'Group'), text('label', 'Label'), text('value', 'Value', { placeholder: '{{ item.totalPremium }}' }), sel('format', 'Format', FORMATS), text('currency', 'Currency'), sel('best', 'Mark best', v({ '': 'No', min: 'Lowest', max: 'Highest' }))]),
      text('formx.compare.fromList.list', 'Also rows from the list', { placeholder: 'cover_details_1', description: 'A list inside each item; each entry becomes a row.' }),
      text('formx.compare.fromList.label', 'Row label field', { placeholder: 'name' }),
      text('formx.compare.fromList.value', 'Value field', { placeholder: 'coverValue' }),
      text('formx.compare.fromList.group', 'Group field', { placeholder: 'coverType' }),
      check('formx.compare.differences', '"Only differences" switch', { defaultValue: true }),
      text('formx.compare.pick.label', 'Column button', { placeholder: 'Choose', description: 'Its steps are set on the Display tab.' }),
    ]),
  }),
  defineComponent({
    type: 'formxTreeGrid',
    kind: 'content',
    schema: { input: false, tableView: false, key: 'tree', label: 'Tree', formx: { tree: { items: '{{ page.items }}', columns: [{ label: 'Name', value: 'name' }], openLevels: 1 } } },
    load: part(tree, 'TreeGrid'),
    builder: { title: 'Tree grid', group: 'pages', icon: '⊢', weight: 23, description: 'Rows inside rows: accounts, org charts, categories; totals roll up' },
    editForm: tab('block', 'Tree', [
      text('formx.tree.items', 'Rows', { placeholder: '{{ page.accounts }}' }),
      text('formx.tree.childrenKey', 'Child rows are in', { placeholder: 'children', description: 'Nested data: the field with each row’s child rows.' }),
      text('formx.tree.parentKey', 'Or: parent id field', { placeholder: 'parentId', description: 'Flat data: each row names its parent. Set the id field too.' }),
      text('formx.tree.idKey', 'Id field', { placeholder: 'id' }),
      grid('formx.tree.columns', 'Columns', [
        text('label', 'Label'),
        text('value', 'Field or template', { placeholder: 'amount' }),
        sel('format', 'Format', FORMATS),
        text('currency', 'Currency'),
        sel('align', 'Align', v({ '': 'Default', start: 'Start', center: 'Centre', end: 'End' })),
        sel('rollup', 'Parents show', v({ '': 'Their own value', sum: 'Sum of children', count: 'Count of items', min: 'Lowest', max: 'Highest', avg: 'Average' })),
        num('width', 'Width (px)'),
      ], { description: 'The first column holds the tree.' }),
      num('formx.tree.openLevels', 'Levels open at first', { defaultValue: 1 }),
      check('formx.tree.search', 'Search box', { defaultValue: true }),
      text('formx.tree.selection.path', 'Selected row id goes to', { placeholder: 'page.account' }),
      num('formx.tree.height', 'Scroll height for large trees (px)', { placeholder: '480' }),
    ]),
  }),
  defineComponent({
    type: 'formxSelectionBar',
    kind: 'layout',
    schema: { ...WRAPPER, key: 'selectionBar', label: 'Selection bar', formx: { selection: { path: 'page.selected' } } },
    load: part(compare, 'SelectionBar'),
    builder: { title: 'Selection bar', group: 'pages', icon: '▁', weight: 22, description: '"2 selected · Compare · Clear", at the bottom while something is selected' },
    editForm: tab('block', 'Selection', [
      text('formx.selection.path', 'Selected keys are in', { placeholder: 'page.compare' }),
      text('formx.selection.text', 'Text', { placeholder: '{{ page.compare.length }} selected' }),
      num('formx.selection.min', 'Show from this many selected'),
    ]),
  }),
  defineComponent({
    type: 'formxAnimation',
    kind: 'layout',
    schema: { input: false, tableView: false, key: 'animation', label: 'Animation', formx: { animation: { preset: 'checkmarkDraw', tone: 'success' } } },
    load: part(animation, 'Animation'),
    builder: { title: 'Animation', group: 'pages', icon: '✓', weight: 30, description: 'Check mark, confetti, progress ring or a number counting up' },
    editForm: tab('block', 'Animation', [
      sel('formx.animation.preset', 'Effect', v({ checkmarkDraw: 'Check mark drawing', confetti: 'Confetti', progressRing: 'Progress ring', countUp: 'Number counting up' })),
      text('formx.animation.value', 'Value', { placeholder: '{{ data.amount }}', description: 'Count up: the number to reach. Ring: 0–100; empty spins.' }),
      text('formx.animation.playWhen', 'Play when', { placeholder: "{{ page.payment.status === 'SUCCESS' }}", description: 'Empty: when it appears.' }),
      text('formx.animation.label', 'Text under it'),
      sel('formx.animation.tone', 'Colour', TONES),
      num('formx.animation.size', 'Size (px)', { placeholder: '72' }),
      num('formx.animation.durationMs', 'Duration (ms)'),
      text('formx.animation.currency', 'Currency (count up)', { placeholder: 'INR' }),
    ]),
  }),
];
