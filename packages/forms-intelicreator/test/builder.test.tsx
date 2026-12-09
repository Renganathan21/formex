import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FormSchema } from '@formx/forms-core';
import { preloadBuilderEditor } from '@formx/forms-builder';
import { featuresFromFormio, FormioBuilder } from '../src/builder.js';

beforeAll(() => preloadBuilderEditor());
afterEach(cleanup);

describe('<FormioBuilder>: the creator\'s builder on the new builder', () => {
  it('maps the backend builderSchema onto palette and editing switches', () => {
    expect(featuresFromFormio({ builder: { premium: false, basic: { components: { password: false } } }, noDragDrop: true }, true)).toEqual({
      palette: { groups: ['basic', 'advanced', 'layout', 'data', 'custom', 'pages'], hide: ['password'] },
      dragDrop: false,
    });
    expect(featuresFromFormio({ noSource: true }, true)).toEqual({ json: false });
    expect(featuresFromFormio({}, false)).toEqual({ json: false }); // only super admins see the form JSON
  });

  it('an empty form opens the creator layouts; choosing one hands its schema to onChange; the palette follows builderSchema', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const layout: FormSchema = { components: [{ type: 'textfield', key: 'policyNo', label: 'Policy number', input: true }] };
    render(<FormioBuilder form={{ components: [] }} onChange={onChange} options={{ builder: { basic: { components: { password: false } } } }} layouts={[{ label: 'Policy', imgSrc: '/img/policy.png', schema: layout }]} isSuperAdmin />);
    const gallery = await screen.findByRole('dialog', { name: 'Start from a template' }, { timeout: 5000 });
    expect(within(gallery).queryByRole('textbox', { name: 'Template name' })).toBeNull(); // layouts come from the app: no saving here
    await user.click(within(gallery).getByRole('button', { name: 'Use the template Policy' }));
    const used = onChange.mock.lastCall![0] as FormSchema;
    expect(used.components.map((c) => c.key)).toEqual(['policyNo']);
    const palette = screen.getByRole('complementary', { name: 'Components' });
    expect(within(palette).queryByText('Password')).toBeNull();
    expect(within(palette).getByText('Text Field')).toBeTruthy();
    expect(within(palette).getByText('Inline Edit Filter Grid')).toBeTruthy();
  });
});
