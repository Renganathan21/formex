import { createRoot } from 'react-dom/client';
import { StrictMode } from 'react';
import { builtInComponents, createReactRegistry, FORMX_FORMS_CSS } from '@formx/forms-react';
import { dataSheetComponent } from '@formx/forms-grid';
import type { FormSchema } from '@formx/forms-core';
import { FormBuilder } from '../src/index.js';
import { ratingComponent, STARTER_CSS } from '../../../apps/component-starter/src/index.js';
import { pagesComponents } from '../../forms-pages/src/index.js';
import { hostComponents, registerHostOperations } from '../../forms-adapter/src/index.js';

const registry = createReactRegistry();
registry.register([...builtInComponents, dataSheetComponent, ratingComponent, ...pagesComponents, ...hostComponents]);
registerHostOperations();

const form: FormSchema = {
  title: 'Community Workshop Booking',
  display: 'form',
  components: [
    {
      type: 'panel', key: 'organizer', title: 'Organizer details', input: false,
      components: [
        {
          type: 'columns', key: 'contactColumns', input: false,
          columns: [
            { width: 6, size: 'md', components: [
              { type: 'textfield', key: 'organizerName', label: 'Organizer name', input: true, validate: { required: true } },
            ] },
            { width: 6, size: 'md', components: [
              { type: 'email', key: 'organizerEmail', label: 'Contact email', input: true, validate: { required: true } },
            ] },
          ],
        },
      ],
    },
    {
      type: 'panel', key: 'details', title: 'Workshop details', input: false,
      components: [
        { type: 'textfield', key: 'workshopName', label: 'Workshop name', input: true, validate: { required: true, maxLength: 80 } },
        {
          type: 'radio', key: 'format', label: 'Workshop format', input: true, inline: true, defaultValue: 'inPerson',
          values: [{ label: 'In person', value: 'inPerson' }, { label: 'Online', value: 'online' }],
        },
        {
          type: 'textfield', key: 'venue', label: 'Venue', input: true, validate: { required: true },
          conditional: { show: true, when: 'format', eq: 'inPerson' },
        },
        {
          type: 'url', key: 'meetingLink', label: 'Meeting link', input: true, validate: { required: true },
          conditional: { show: true, when: 'format', eq: 'online' },
        },
        { type: 'textarea', key: 'accessibilityNotes', label: 'Accessibility notes', input: true },
      ],
    },
    {
      type: 'panel', key: 'budget', title: 'Materials budget', input: false,
      components: [
        {
          type: 'formxDataSheet', key: 'materials', label: 'Materials', input: true,
          formx: { sheet: { height: 230, pinColumns: 1 } },
          components: [
            { type: 'textfield', key: 'item', label: 'Item', input: true, validate: { required: true } },
            { type: 'number', key: 'quantity', label: 'Quantity', input: true, defaultValue: 1, validate: { required: true, min: 1 } },
            { type: 'number', key: 'unitCost', label: 'Unit cost', input: true, decimalLimit: 2, validate: { required: true, min: 0 } },
            {
              type: 'number', key: 'lineCost', label: 'Line cost', input: true, disabled: true, decimalLimit: 2,
              calculateValue: { round: [{ '*': [{ var: 'row.quantity' }, { var: 'row.unitCost' }] }, 2] },
            },
          ],
        },
        {
          type: 'number', key: 'totalCost', label: 'Estimated total', input: true, disabled: true, decimalLimit: 2,
          calculateValue: { reduce: [{ var: 'data.materials' }, { '+': [{ var: 'accumulator' }, { var: 'current.lineCost' }] }, 0] },
        },
      ],
    },
    { type: 'button', key: 'submit', label: 'Submit booking', action: 'submit', input: true, theme: 'primary' },
  ],
};

const sample = {
  organizerName: 'Jamie Rivera',
  organizerEmail: 'jamie@example.com',
  workshopName: 'Beginner Printmaking',
  format: 'inPerson',
  venue: 'Community Arts Room',
  materials: [
    { item: 'Linoleum blocks', quantity: 12, unitCost: 4.5 },
    { item: 'Printing ink', quantity: 3, unitCost: 8 },
    { item: 'Paper packs', quantity: 2, unitCost: 6 },
  ],
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <style>{FORMX_FORMS_CSS}</style>
    <style>{STARTER_CSS}</style>
    <FormBuilder
      initialForm={form}
      initialView="split"
      registry={registry}
      sampleData={sample}
      permissions={{ approveCode: true, user: 'demo-admin' }}
      code={{ runtimeUrl: '/sandbox-runtime.js' }}
      onSave={(schema) => console.log('Saved form', schema)}
    />
  </StrictMode>,
);
