import { describe, expect, it } from 'vitest';
import { isFormXEnabled } from '../src/rollout.js';

describe('host application rollout', () => {
  it('keeps Form.io unless the exact persisted form ID is enabled', () => {
    expect(isFormXEnabled('claims')).toBe(false);
    expect(isFormXEnabled('claims', ['claims'])).toBe(true);
    expect(isFormXEnabled('claims-v2', ['claims'])).toBe(false);
    expect(isFormXEnabled('', [''])).toBe(false);
    expect(isFormXEnabled('claims', [])).toBe(false);
  });
});
