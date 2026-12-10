import { describe, expect, test, vi, beforeAll } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createDefaultRegistry, Form, type FormHandle } from '@formx/forms-react';
import { checkComponent } from '@formx/forms-builder/testing';
import { FormBuilder, preloadBuilderEditor } from '@formx/forms-builder';

// The component editor loads on demand; load it before the tests open it.
beforeAll(() => preloadBuilderEditor());
import { ratingComponent, registerStarterComponents } from '../src/index.js';

describe('Rating (starter kit)', () => {
  test('passes the component check: form view, builder, settings, Data Sheet, redraws', async () => {
    const report = await checkComponent(ratingComponent, { sample: 4, other: 2 });
    expect(report.problems).toEqual([]);
    expect(report.checks.map((c) => c.name)).toEqual(
      expect.arrayContaining(['renders in view mode', 'does not redraw when an unrelated field changes', 'is in the builder palette', 'settings tab "Rating" renders', 'works as a Data Sheet column']),
    );
  });

  test('stores a number, validates the lowest rating, and the clear feature can be switched off', async () => {
    const registry = createDefaultRegistry();
    registerStarterComponents(registry);
    let handle: FormHandle | null = null;
    const schema = { components: [{ type: 'rating', key: 'score', label: 'Score', input: true, formx: { rating: { max: 4, min: 3 }, features: { clear: false } } }] };
    render(<Form schema={schema} registry={registry} ref={(h) => (handle = h)} />);
    const stars = screen.getAllByRole('radio');
    expect(stars).toHaveLength(4);
    await act(async () => fireEvent.click(stars[1]!));
    expect(handle!.engine.getValue('score')).toBe(2);
    // The field's error (role alert; a short copy also sits beside the label).
    expect((await screen.findByRole('alert')).textContent).toBe('Please give at least 3 stars.');
    expect(screen.queryByText('Clear')).toBeNull();
    // A string from an old submission is read as a number.
    await act(async () => handle!.engine.setValue('score', '3'));
    expect(handle!.engine.getValue('score')).toBe(3);
  });

  test('the builder shows the Rating tab and writes its settings into the component JSON', async () => {
    const registry = createDefaultRegistry();
    registerStarterComponents(registry);
    const onChange = vi.fn();
    render(<FormBuilder initialForm={{ components: [{ type: 'rating', key: 'score', label: 'Score', input: true }] }} registry={registry} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Score' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Rating' }));
    const stars = within(dialog).getByLabelText('Number of stars');
    fireEvent.change(stars, { target: { value: '7' } });
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Validation' }));
    fireEvent.change(within(dialog).getByLabelText('Lowest rating accepted'), { target: { value: '2' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    const saved = onChange.mock.calls.at(-1)![0].components[0];
    expect(saved.formx.rating).toEqual({ max: 7, min: 2 });
    // Settings left alone are not written.
    expect(saved.formx.rating.words).toBeUndefined();
  });
});
