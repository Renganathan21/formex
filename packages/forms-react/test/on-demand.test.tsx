import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { componentsLoaded, createDefaultRegistry, defineComponent, Form } from '../src/index.js';

describe('components loaded on demand', () => {
  it('a form waits for the component types it uses, then renders them with no loading state', async () => {
    const registry = createDefaultRegistry();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    registry.register(
      defineComponent({
        type: 'slowWidget',
        load: () => gate.then(() => () => <p>widget ready</p>),
      }),
    );
    expect(componentsLoaded(registry, ['slowWidget'])).toBe(false);
    expect(componentsLoaded(registry, ['textfield'])).toBe(true);
    const schema = {
      components: [
        { type: 'textfield', key: 'name', label: 'Name', input: true },
        { type: 'slowWidget', key: 'w', input: false },
      ],
    };
    const { container } = render(<Form schema={schema} registry={registry} />);
    // Nothing half-rendered while the code loads.
    expect(container.querySelector('.vf-form-loading')).not.toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
    release();
    expect(await screen.findByText('widget ready')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeTruthy();
    expect(container.querySelector('.vf-loading')).toBeNull();
  });
});
