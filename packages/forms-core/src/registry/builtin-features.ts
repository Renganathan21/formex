import type { FeatureDescriptor, FeatureSetting } from '../features.js';
import type { ComponentSchema } from '../types.js';

const rowCount = (schema: ComponentSchema, key: 'minLength' | 'maxLength'): number | undefined => {
  const v = Number((schema.validate as Record<string, unknown> | undefined)?.[key]);
  return Number.isFinite(v) && v > 0 ? v : undefined;
};

const someKeys = (s: FeatureSetting): FeatureSetting | undefined => (Object.keys(s).length ? s : undefined);

/**
 * View tools of the classic Data Grid / Edit Grid, on by default like the Data Sheet's: quick
 * search, the Filters panel, sorting by header, a column menu, and (off by default) pages.
 */
const viewFeatures = (on: boolean): FeatureDescriptor[] => [
  { name: 'search', label: 'Quick search', description: 'A search box that matches any column.', default: on },
  { name: 'filter', label: 'Filters', description: 'A Filters panel with conditions per column (operators by type, AND / OR) and filter chips.', default: on },
  { name: 'sort', label: 'Sort', description: 'Sort by clicking a column header (Shift+click adds a level); Edit Grid: a "Sort by" list.', default: on },
  { name: 'columnMenu', label: 'Column menu', description: 'Sort and filter from each column header (Data Grid).', default: on },
  {
    name: 'pagination',
    label: 'Pages',
    description: 'Rows a page at a time.',
    default: false,
    options: [{ key: 'pageSize', label: 'Rows per page', type: 'number', default: 25 }],
  },
];
export const GRID_VIEW_FEATURES: FeatureDescriptor[] = viewFeatures(true);
/** The same tools, off by default (the List field's popover). */
export const LIST_VIEW_FEATURES: FeatureDescriptor[] = viewFeatures(false);

/** Row features shared by Data Grid, Edit Grid and the Data Sheet. */
export const ROW_FEATURES: FeatureDescriptor[] = [
  {
    name: 'add',
    label: 'Add rows',
    description: 'The Add button. Off, or on only when a rule holds; where it sits; how many rows at most.',
    options: [
      { key: 'position', label: 'Button position', type: 'select', default: 'bottom', choices: [{ label: 'Bottom', value: 'bottom' }, { label: 'Top', value: 'top' }, { label: 'Top and bottom', value: 'both' }] },
      { key: 'label', label: 'Button text', type: 'text', default: 'Add Another' },
      { key: 'max', label: 'Maximum rows', type: 'number', description: 'The button is hidden once the grid has this many rows.' },
      { key: 'initialRows', label: 'Rows to start with', type: 'number', description: 'New forms start with this many rows (built from the template). Ignored when the grid has a default value.' },
      { key: 'copyPrevious', label: 'Copy the previous row', type: 'boolean', default: false, description: 'A new row starts as a copy of the row above it.' },
      { key: 'template', label: 'New row template', type: 'code', description: 'JSON ({"status": "Open"}) or JavaScript returning the row: ({ status: "Open", no: params.index + 1 }). value is the row so far.' },
    ],
    hooks: ['before', 'after'],
    params: 'params.index (where the row goes), params.row (the new row; change it in before)',
    examples: { rule: '!data.locked', before: "params.row.status = 'Open'; return instance.getValue().length < 50 || 'At most 50 rows';", after: "instance.emit('rowAdded', params);" },
    // Form.io: disableAddingRemovingRows, conditionalAddButton, addAnotherPosition, addAnother, validate.maxLength.
    fromSchema: (s) => {
      const out: FeatureSetting = {};
      if (s.disableAddingRemovingRows) out.enabled = false;
      else if (typeof s.conditionalAddButton === 'string' && s.conditionalAddButton.trim()) out.enabled = s.conditionalAddButton;
      if (s.addAnotherPosition) out.position = s.addAnotherPosition;
      if (s.addAnother) out.label = s.addAnother;
      const max = rowCount(s, 'maxLength');
      if (max) out.max = max;
      return someKeys(out);
    },
  },
  {
    name: 'remove',
    label: 'Remove rows',
    description: 'The remove button on each row. Off, or only when a rule holds (row.status === "Open"); ask first; keep a minimum.',
    options: [
      { key: 'confirm', label: 'Ask before removing', type: 'boolean', default: false },
      { key: 'confirmText', label: 'Question', type: 'text', default: 'Remove this row?' },
      { key: 'min', label: 'Minimum rows', type: 'number', description: 'Rows cannot be removed below this count.' },
    ],
    hooks: ['before', 'after'],
    params: 'params.index, params.row (the row being removed)',
    perRow: true,
    examples: { rule: "row.status === 'Open'", before: "return row.status === 'Locked' ? 'Locked rows cannot be removed' : true;", after: "instance.emit('rowRemoved', params);" },
    fromSchema: (s) => {
      const out: FeatureSetting = {};
      if (s.disableAddingRemovingRows || s.disableRowRemove) out.enabled = false;
      const min = rowCount(s, 'minLength');
      if (min) out.min = min;
      return someKeys(out);
    },
  },
  {
    name: 'duplicate',
    label: 'Duplicate rows',
    description: 'A button that inserts a copy of a row below it.',
    default: false,
    hooks: ['before', 'after'],
    params: 'params.index (the row copied), params.row (the copy; change it in before)',
    examples: { rule: "row.status !== 'Locked'", before: 'params.row.id = null; return true;', after: "instance.emit('rowDuplicated', params);" },
    perRow: true,
  },
  {
    name: 'loadRows',
    label: 'Load rows from an API',
    description: 'Fills the grid from a request: on load, from a button, or whenever the request changes ({{data.x}} placeholders).',
    default: false,
    options: [
      { key: 'request', label: 'Request', type: 'code', description: 'JSON: { "url": "/api/lines?policy={{data.policyId}}", "method": "GET", "params": [], "headers": [], "resultsPath": "data.items" }' },
      { key: 'when', label: 'When', type: 'select', default: 'load', choices: [{ label: 'On load', value: 'load' }, { label: 'From a button', value: 'button' }, { label: 'When the request changes', value: 'change' }] },
      { key: 'mode', label: 'Rows', type: 'select', default: 'replace', choices: [{ label: 'Replace', value: 'replace' }, { label: 'Append', value: 'append' }, { label: 'Merge by key', value: 'merge' }] },
      { key: 'mergeKey', label: 'Merge key', type: 'text', description: 'Field that identifies a row (merge).' },
      { key: 'mapRow', label: 'Map each item', type: 'code', description: 'JavaScript returning the row for an API item: ({ name: item.title, qty: item.quantity }). item, params.index.' },
      { key: 'ifEmpty', label: 'Only into an empty grid', type: 'boolean', default: true, description: 'On load, saved rows are never replaced.' },
      { key: 'buttonLabel', label: 'Button text', type: 'text', default: 'Load rows' },
    ],
  },
  {
    name: 'reorder',
    label: 'Reorder rows',
    description: 'Move rows up and down.',
    default: false,
    hooks: ['before', 'after'],
    params: 'params.from, params.to (row indexes)',
    examples: { rule: '!data.locked', before: 'return params.to !== 0 || "The first row stays first";', after: "instance.emit('rowMoved', params);" },
    fromSchema: (s) => (s.reorder ? { enabled: true } : undefined),
  },
];

/**
 * Form-wide switches (Phase 5), set like any feature under the "form" key:
 * options.features.form.draft = { enabled: true }, form.formx.features.form.errorSummary = false.
 * Each can be a rule (JSON Logic or JavaScript) over the form's data.
 */
export const FORM_FEATURES: FeatureDescriptor[] = [
  {
    name: 'errorSummary',
    label: 'Error summary',
    description: 'After a failed submit: a bar at the top saying how many fields need attention, with Previous / Next to go through them and the full list on demand. The first field with an error gets the focus.',
  },
  {
    name: 'fieldErrors',
    label: 'Field errors',
    description: 'How a field shows its error. Compact keeps every field the same height: a red outline, a short message beside the label, the full message when the field is hovered or focused.',
    options: [
      {
        key: 'style',
        label: 'Show messages',
        type: 'select',
        default: 'compact',
        choices: [
          { label: 'Compact (beside the label; full text on hover / focus)', value: 'compact' },
          { label: 'Under the field (classic Form.io)', value: 'inline' },
        ],
      },
    ],
  },
  {
    name: 'submit',
    label: 'Submit button enabled',
    description: 'Off, or on only when a rule holds (e.g. a terms checkbox is ticked). The button stays visible but cannot be pressed.',
    options: [{ key: 'untilValid', label: 'Only when the form is valid', type: 'boolean', default: false }],
  },
  {
    name: 'wizardNav',
    label: 'Wizard Back / Next buttons',
    description: 'The buttons that move between wizard pages.',
    options: [
      { key: 'previous', label: 'Back button', type: 'boolean', default: true },
      { key: 'next', label: 'Next button', type: 'boolean', default: true },
    ],
  },
  {
    name: 'draft',
    label: 'Save drafts in this browser',
    description: 'Unsent data is saved as the user types and offered again when the form is opened. Submitting clears it.',
    default: false,
    options: [
      { key: 'key', label: 'Draft name', type: 'text', description: 'Default: the form name or path. Forms with the same name share a draft.' },
      { key: 'delay', label: 'Save after (ms)', type: 'number', default: 800 },
      { key: 'restore', label: 'On opening', type: 'select', default: 'ask', choices: [{ label: 'Ask first', value: 'ask' }, { label: 'Restore at once', value: 'auto' }] },
    ],
  },
  {
    name: 'toasts',
    label: 'Toast messages',
    description: 'Short messages in a corner after submitting, saving a draft or a failed submit.',
    default: false,
    options: [
      { key: 'success', label: 'After submitting', type: 'text', default: 'Submitted' },
      { key: 'error', label: 'After a failed submit', type: 'text', default: 'Please fix the errors and try again.' },
      { key: 'duration', label: 'Shown for (ms)', type: 'number', default: 3000 },
    ],
  },
];

/** Switches on text-like inputs (Phase 5). */
export const INPUT_FEATURES: FeatureDescriptor[] = [
  { name: 'clear', label: 'Clear button', description: 'A × in the field that empties it.', default: false },
  { name: 'copy', label: 'Copy button', description: 'Copies the value to the clipboard.', default: false },
  { name: 'tooltip', label: 'Tooltip', description: "A ? next to the label showing the component's tooltip text (when it has one)." },
  {
    name: 'charCount',
    label: 'Character count',
    description: 'Characters (or words) typed, or left when there is a maximum length. Form.io showCharCount / showWordCount turn it on.',
    default: false,
    options: [{ key: 'words', label: 'Count words instead', type: 'boolean', default: false }],
    fromSchema: (s) => (s.showWordCount ? { enabled: true, words: true } : s.showCharCount ? true : undefined),
  },
];

/** Text-like types that take INPUT_FEATURES (copy and character count need text). */
export const TEXT_INPUT_TYPES = ['textfield', 'textarea', 'email', 'url', 'phoneNumber', 'password', 'number', 'currency'];

/** Select (dropdown) switches. */
export const SELECT_FEATURES: FeatureDescriptor[] = [
  {
    name: 'search',
    label: 'Search box',
    description: 'Type to search the options (single or multiple). Off: the browser\'s plain dropdown. Form.io widget "html5" or searchEnabled false turn it off.',
    fromSchema: (s) => (s.widget === 'html5' || s.searchEnabled === false ? false : undefined),
  },
];
