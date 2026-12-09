import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Form, themeStyle } from '../src/index.js';

describe('form theme (formx.theme)', () => {
  it('maps settings to design tokens and skips unsafe values', () => {
    expect(themeStyle({ primary: '#7c3aed', radius: 'large', density: 'spacious', font: 'Inter, sans-serif' })).toMatchObject({
      '--v-color-primary': '#7c3aed',
      '--v-radius': '10px',
      '--v-control-h': '46px',
      '--v-font-body': 'Inter, sans-serif',
    });
    expect(themeStyle({ primary: 'red; background: url(x)' })).toBeUndefined();
    expect(themeStyle(undefined)).toBeUndefined();
  });

  it('a form root carries its theme', async () => {
    const { container } = render(<Form schema={{ formx: { theme: { primary: '#0f6b5c', radius: 'none' } }, components: [{ type: 'textfield', key: 'a', label: 'A', input: true }] } as never} />);
    await screen.findByRole('textbox', { name: 'A' });
    const form = container.querySelector('form.vf-form') as HTMLElement;
    expect(form.style.getPropertyValue('--v-color-primary')).toBe('#0f6b5c');
    expect(form.style.getPropertyValue('--v-radius')).toBe('0px');
  });
});
