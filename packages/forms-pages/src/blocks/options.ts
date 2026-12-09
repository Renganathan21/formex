/** Choices shared by the blocks' settings (kept apart so the definitions stay light). */
export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
export const TONES: Array<{ label: string; value: Tone }> = [
  { label: 'Neutral', value: 'neutral' },
  { label: 'Brand', value: 'primary' },
  { label: 'Success', value: 'success' },
  { label: 'Warning', value: 'warning' },
  { label: 'Danger', value: 'danger' },
  { label: 'Info', value: 'info' },
];
export const GAPS = [
  { label: 'None', value: 'none' },
  { label: 'Extra small', value: 'xs' },
  { label: 'Small', value: 'sm' },
  { label: 'Medium', value: 'md' },
  { label: 'Large', value: 'lg' },
  { label: 'Extra large', value: 'xl' },
];
/** Builder field shared by blocks: "Show only if" (reads item). */
export const showIfField = { type: 'textfield', key: 'formx.showIf', label: 'Show only if', input: true, placeholder: "{{ item.status === 'active' }}", description: 'A condition; inside a list it can use item and index. Empty: always shown.' };
