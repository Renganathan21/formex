import type { ReactNode } from 'react';
import { IconPaths } from '@formx/forms-react';

/** Palette icons: one drawn set (same grid and stroke as the form view's icons), by component type. */
const D: Record<string, string[]> = {
  textfield: ['M5 7V5h14v2', 'M12 5v14', 'M9 19h6'],
  textarea: ['M4 6h16', 'M4 10h16', 'M4 14h16', 'M4 18h9'],
  number: ['M5 9h15', 'M4 15h15', 'M10 4 8 20', 'M16 4l-2 16'],
  currency: ['M12 3v18', 'M16.5 7H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H7'],
  password: ['M5 11h14v10H5z', 'M8 11V8a4 4 0 0 1 8 0v3'],
  email: ['M4 6h16v12H4z', 'm4 7 8 6 8-6'],
  url: ['M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7', 'M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17'],
  phoneNumber: ['M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M11 18h2'],
  checkbox: ['M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'm8 12 3 3 5-6'],
  radio: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
  selectboxes: ['M4 5h5v5H4z', 'M13 7.5h7', 'M4 14h5v5H4z', 'M13 16.5h7'],
  select: ['M4 6h16v12H4z', 'm9 11 3 3 3-3'],
  datetime: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4', 'M16 3v4'],
  dateRange: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4', 'M16 3v4', 'M8 15h8'],
  day: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4', 'M16 3v4', 'M12 15h.01'],
  time: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7v5l3 2'],
  tags: ['M3 12V4h8l9 9-8 8z', 'M7.5 7.5h.01'],
  address: ['M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z', 'M12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'],
  signature: ['M3 20c3 0 4-3 6-3s2 2 4 2 3-1 4-2', 'M14 5l4 4-8 8H6v-4z'],
  file: ['M14 3H6v18h12V7z', 'M14 3v4h4'],
  survey: ['M10 6h10', 'M10 12h10', 'M10 18h10', 'm3 6 1.5 1.5L7 5', 'm3 12 1.5 1.5L7 11', 'm3 18 1.5 1.5L7 17'],
  hidden: ['M3 3l18 18', 'M10.6 10.6a2 2 0 0 0 2.8 2.8', 'M9.9 5.2A9 9 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-2.5 3.2', 'M6.6 6.6C4 8.3 2 12 2 12s4 7 10 7a9 9 0 0 0 4.2-1'],
  button: ['M4 8h16v8H4z', 'M9 12h6'],
  panel: ['M4 4h16v16H4z', 'M4 9h16'],
  fieldset: ['M4 7h16v13H4z', 'M7 7V5h6v2'],
  well: ['M5 5h14v14H5z'],
  columns: ['M4 4h16v16H4z', 'M12 4v16'],
  tabs: ['M3 9h18v11H3z', 'M3 9V5h7v4', 'M10 5h6v4'],
  table: ['M4 4h16v16H4z', 'M4 10h16', 'M4 15h16', 'M10 4v16'],
  htmlelement: ['m8 7-5 5 5 5', 'm16 7 5 5-5 5'],
  content: ['M6 3h9l4 4v14H6z', 'M9 11h7', 'M9 15h7'],
  container: ['M8 4H7a2 2 0 0 0-2 2v4l-2 2 2 2v4a2 2 0 0 0 2 2h1', 'M16 4h1a2 2 0 0 1 2 2v4l2 2-2 2v4a2 2 0 0 1-2 2h-1'],
  datagrid: ['M4 4h16v16H4z', 'M4 9h16', 'M4 14h16', 'M9 4v16', 'M15 4v16'],
  editgrid: ['M4 5h16', 'M4 11h9', 'M4 17h7', 'm14 19 6-6-2-2-6 6v2z'],
  datamap: ['M4 8h13l-3-3', 'M20 16H7l3 3'],
  formxDataSheet: ['M4 4h16v16H4z', 'M4 9h16', 'M4 14h16', 'M9 4v16', 'M15 4v16', 'M4 4h5v5H4z'],
  form: ['m12 3-9 5 9 5 9-5z', 'm3 13 9 5 9-5'],
  picklist: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'm20 20-4-4'],
  PickListComponent: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'm20 20-4-4'],
};

const SQUARE = ['M5 5h14v14H5z'];

/**
 * The icon for a component type. A custom component's builder.icon is used when it is a short
 * glyph (the starter kit's "★"); otherwise a neutral square.
 */
export function paletteIcon(type: string, custom?: string): ReactNode {
  const d = D[type];
  if (d) return <IconPaths d={d} />;
  if (custom && [...custom].length <= 2) return <span className="vb-type-glyph">{custom}</span>;
  return <IconPaths d={SQUARE} />;
}

/** One line on what each built-in component is for: the palette's tooltip, and words search matches. */
export const PALETTE_HINTS: Record<string, string> = {
  textfield: 'Single line of text: names, numbers with letters, codes',
  textarea: 'Several lines of text, or a rich text editor',
  number: 'A number, with optional decimals and limits',
  currency: 'An amount of money in a currency',
  password: 'Hidden text',
  email: 'An email address, checked as you type',
  url: 'A web address',
  phoneNumber: 'A phone number, with an optional mask',
  checkbox: 'Yes / no tick box',
  radio: 'Pick one of a few options shown at once',
  selectboxes: 'Tick several of a few options',
  select: 'Dropdown: one or several options, with search, from a list or an API',
  datetime: 'A date, a time, or both',
  dateRange: 'Start and end date (or date and time) in one picker',
  day: 'Day, month and year as separate boxes',
  time: 'A time of day',
  tags: 'Free tags typed by the user',
  address: 'A postal address',
  signature: 'Draw a signature',
  file: 'Upload files',
  survey: 'Several questions with the same answer scale',
  hidden: 'A value that is stored but not shown',
  button: 'Submit, reset, or run an action',
  panel: 'A titled box that groups fields; can collapse',
  fieldset: 'A group of fields with a legend',
  well: 'A shaded box around fields',
  columns: 'Fields side by side in columns',
  table: 'Fields laid out in rows and cells',
  tabs: 'Fields split over tabs: one set of fields per tab',
  htmlelement: 'Text or HTML; a <style> here applies only inside this form',
  content: 'Rich content: headings, text, images',
  container: 'Groups fields under one key in the data',
  datagrid: 'A table of rows the user adds to',
  editgrid: 'Rows edited one at a time in a form',
  datamap: 'Key / value pairs',
  formxDataSheet: 'Spreadsheet-style grid: paste from Excel, sort, filter',
  PickListComponent: 'Pick records from a searchable list',
  form: 'Another form inside this one',
};
