import { useId } from 'react';
import type { ComponentSchema } from '@formx/forms-core';
import { defineComponent, Field, useField, useFormMode, type ComponentRenderProps } from '@formx/forms-react';
import { Icon, iconChoices } from './shared.js';

/**
 * Choice cards: a radio group drawn as cards with an icon and a line of text. Stores the chosen
 * value like a radio ("car"), so conditions, calculations and APIs read it the same way.
 *
 *   { "type": "formxChoiceCards", "key": "product", "values": [
 *       { "label": "Car", "value": "car", "description": "Own damage + third party", "icon": "car" } ] }
 */
interface Choice {
  label: string;
  value: string;
  description?: string;
  icon?: string;
}

const choicesOf = (s: ComponentSchema): Choice[] => ((s.values as Choice[] | undefined) ?? []).filter((c) => c && c.value !== undefined);

function ChoiceCards({ node, state }: ComponentRenderProps) {
  const field = useField();
  const mode = useFormMode();
  const groupId = useId();
  const choices = choicesOf(state.schema);
  const value = field.value === undefined || field.value === null ? '' : String(field.value);
  const readOnly = mode === 'view' || state.disabled;
  const columns = Number((state.schema.formx as { cards?: { columns?: number } } | undefined)?.cards?.columns) || Math.min(4, Math.max(choices.length, 1));
  const move = (from: number, d: number) => {
    const next = choices[(from + d + choices.length) % choices.length];
    if (!next) return;
    field.setValue(next.value);
    requestAnimationFrame(() => document.getElementById(`${groupId}-${next.value}`)?.focus());
  };
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy, invalid }) => (
        <div
          id={inputId}
          className="vp-cards"
          role="radiogroup"
          aria-label={String(state.schema.label ?? '')}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {choices.map((c, i) => {
            const on = String(c.value) === value;
            return (
              <button
                key={c.value}
                id={`${groupId}-${c.value}`}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on || (!value && i === 0) ? 0 : -1}
                disabled={readOnly}
                className="vp-card"
                onClick={() => field.setValue(c.value)}
                onKeyDown={(e) => {
                  const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
                  if (!d) return;
                  e.preventDefault();
                  move(i, d);
                }}
              >
                {c.icon && (
                  <span className="vp-card-icon">
                    <Icon name={c.icon} />
                  </span>
                )}
                <span className="vp-card-label">{c.label}</span>
                {c.description && <span className="vp-card-text">{c.description}</span>}
                <span className="vp-card-tick" aria-hidden="true">
                  <Icon name="check" />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </Field>
  );
}

export const choiceCardsComponent = defineComponent({
  type: 'formxChoiceCards',
  kind: 'input',
  schema: { input: true, label: 'Choose one', values: [{ label: 'Option A', value: 'a', description: 'A short line about it', icon: 'shield' }, { label: 'Option B', value: 'b', description: 'A short line about it', icon: 'star' }] },
  emptyValue: () => '',
  render: ChoiceCards,
  toString: (v, schema) => choicesOf(schema).find((c) => String(c.value) === String(v))?.label ?? String(v ?? ''),
  validate: (value, { schema }) => (value === '' || value === null || value === undefined || choicesOf(schema).some((c) => String(c.value) === String(value)) ? true : 'Choose one of the options.'),
  builder: { title: 'Choice cards', group: 'pages', icon: 'th-large', weight: 10, description: 'Pick one, shown as cards with icons' },
  editForm: {
    tabs: [
      {
        key: 'cards',
        label: 'Cards',
        components: [
          {
            type: 'datagrid',
            key: 'values',
            label: 'Cards',
            input: true,
            reorder: true,
            components: [
              { type: 'textfield', key: 'label', label: 'Title', input: true },
              { type: 'textfield', key: 'value', label: 'Value', input: true },
              { type: 'textfield', key: 'description', label: 'Text', input: true },
              { type: 'select', key: 'icon', label: 'Icon', input: true, widget: 'html5', dataSrc: 'values', data: iconChoices() },
            ],
          },
          { type: 'number', key: 'formx.cards.columns', label: 'Cards per row', input: true, description: 'Default: up to 4. Two per row on phones.', validate: { min: 1, max: 6 } },
        ],
      },
    ],
  },
});
