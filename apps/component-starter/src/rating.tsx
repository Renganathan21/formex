import type { ComponentSchema, FeatureDescriptor } from '@formx/forms-core';
import { defineComponent, Field, useFeature, useField, useFormMode, type ComponentRenderProps } from '@formx/forms-react';

/**
 * Rating: 1 to N stars, stored as a number (null when not rated).
 *
 * Its settings live under `formx.rating` in the component JSON, so a stored form stays plain
 * Form.io JSON: { "type": "rating", "key": "score", "formx": { "rating": { "max": 5 } } }.
 */
export interface RatingSettings {
  /** How many stars. Default 5. */
  max?: number;
  /** The lowest rating accepted once the field has a value. */
  min?: number;
  /** Words read out for each star, comma-separated ("Poor, Fair, Good, Very good, Excellent"). */
  words?: string;
}

const settingsOf = (s: ComponentSchema): RatingSettings => ((s.formx as { rating?: RatingSettings } | undefined)?.rating ?? {});
const maxOf = (s: ComponentSchema) => Math.min(10, Math.max(1, Math.round(Number(settingsOf(s).max) || 5)));

/** Switchable behaviour: a "clear" button. Off or on per app, form or component (Phase 1 features). */
export const RATING_FEATURES: FeatureDescriptor[] = [
  { name: 'clear', label: 'Clear button', description: 'Shows a button that removes the rating.', default: true },
];

/** The field as it appears in a form. Reads only its own state, so other fields' changes do not redraw it. */
function Rating({ node, state }: ComponentRenderProps) {
  const field = useField();
  const mode = useFormMode();
  const clear = useFeature(node, 'clear');
  const max = maxOf(state.schema);
  const words = String(settingsOf(state.schema).words ?? '').split(',').map((w) => w.trim());
  const value = typeof field.value === 'number' ? field.value : null;
  const readOnly = mode === 'view' || state.disabled;
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy, invalid }) => (
        <div className="rating" id={inputId} role="radiogroup" aria-describedby={describedBy} aria-invalid={invalid || undefined}>
          {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={value === n}
              aria-label={words[n - 1] || `${n} of ${max}`}
              className={`rating-star${value !== null && n <= value ? ' rating-on' : ''}`}
              disabled={readOnly}
              onClick={() => field.setValue(n)}
            >
              ★
            </button>
          ))}
          {clear.enabled && !readOnly && value !== null && (
            <button type="button" className="rating-clear" onClick={() => field.setValue(null)}>
              Clear
            </button>
          )}
        </div>
      )}
    </Field>
  );
}

/** How a Data Sheet cell shows the value when not editing. */
function RatingCell({ value, node }: { value: unknown; node: { schema: ComponentSchema } }) {
  const n = typeof value === 'number' ? value : 0;
  const max = maxOf(node.schema);
  return <span aria-label={`${n} of ${max}`}>{'★'.repeat(n)}{'☆'.repeat(Math.max(0, max - n))}</span>;
}

export const ratingComponent = defineComponent({
  type: 'rating',
  kind: 'input',
  schema: { input: true, label: 'Rating', formx: { rating: { max: 5 } } },
  emptyValue: () => null,
  // Numbers only; a string from an old submission ("4") is read as a number.
  normalize: (v) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null),
  validate: (value, { schema }) => {
    const min = Number(settingsOf(schema).min);
    if (value === null || value === undefined || !min) return true;
    return Number(value) >= min ? true : `Please give at least ${min} stars.`;
  },
  toString: (v, schema) => (typeof v === 'number' ? `${v} / ${maxOf(schema)}` : ''),
  features: RATING_FEATURES,
  render: Rating,
  cell: { render: RatingCell, filterKind: 'number', exportValue: (v) => (typeof v === 'number' ? String(v) : '') },
  builder: { title: 'Rating', group: 'custom', icon: '★', weight: 10, description: 'Stars from 1 to N' },
  // The builder turns this into a "Rating" settings tab, plus one field on the Validation tab.
  editForm: {
    tabs: [
      {
        key: 'rating',
        label: 'Rating',
        components: [
          { type: 'number', key: 'formx.rating.max', label: 'Number of stars', input: true, validate: { min: 1, max: 10 }, description: '1 to 10' },
          { type: 'textfield', key: 'formx.rating.words', label: 'Words for each star', input: true, placeholder: 'Poor, Fair, Good, Very good, Excellent', description: 'Read out by screen readers, comma-separated.' },
        ],
      },
    ],
    add: {
      validation: [{ type: 'number', key: 'formx.rating.min', label: 'Lowest rating accepted', input: true }],
    },
  },
});
