import { describe, expect, it } from 'vitest';
import { applyMask, createFormEngine, maskPlaceholder, matchesMask, registerMask, resolveMask } from '../src/index.js';

describe('input masks', () => {
  it('formats as typed: digits fill placeholders, literals are written, other characters skipped', () => {
    const m = { pattern: '(999) 999-9999' };
    expect(applyMask('1234567890', m)).toEqual({ shown: '(123) 456-7890', raw: '1234567890', complete: true });
    expect(applyMask('123', m)).toEqual({ shown: '(123', raw: '123', complete: false });
    expect(applyMask('12a3-4', m).shown).toBe('(123) 4');
    // Re-applying to an already formatted value gives the same text.
    expect(applyMask('(123) 456-7890', m).shown).toBe('(123) 456-7890');
    expect(maskPlaceholder(m)).toBe('(___) ___-____');
  });

  it('named masks: Indian phone (escaped 9), PAN upper-cased, GSTIN, IBAN as a function mask', () => {
    expect(applyMask('9876543210', resolveMask('phone-in')!).shown).toBe('+91 98765 43210');
    expect(applyMask('abcde1234f', resolveMask('pan')!).shown).toBe('ABCDE1234F');
    expect(applyMask('27aapfu0939f1zv', resolveMask('gstin')!).shown).toBe('27AAPFU0939F1ZV');
    const iban = resolveMask('iban')!;
    expect(applyMask('de89370400440532013000', iban)).toMatchObject({ shown: 'DE89 3704 0044 0532 0130 00', complete: true });
  });

  it('custom tokens, a company mask and a preset extended per component', () => {
    registerMask('employee-id', { pattern: 'EMP-99999', label: 'Employee ID' });
    expect(applyMask('42017', resolveMask('employee-id')!).shown).toBe('EMP-42017');
    const hex = { pattern: 'HH:HH:HH', tokens: { H: '[0-9A-Fa-f]' }, transform: 'upper' as const };
    expect(applyMask('0a1bzz2c', hex).shown).toBe('0A:1B:2C');
    expect(resolveMask({ preset: 'phone-us', store: 'raw' } as never)).toMatchObject({ pattern: '(999) 999-9999', store: 'raw' });
  });

  it('validation: Form.io inputMask, allowMultipleMasks, formx.mask with raw storage', () => {
    const phone = { type: 'textfield', key: 'p', inputMask: '(999) 999-9999' };
    expect(matchesMask(phone, '(123) 456-7890')).toBe(true);
    expect(matchesMask(phone, '(123) 45')).toBe('mask');
    expect(matchesMask(phone, '')).toBe(true);
    const multi = { type: 'textfield', key: 'p', allowMultipleMasks: true, inputMasks: [{ label: 'US', mask: '(999) 999-9999' }, { label: 'IN', mask: 'phone-in' }] };
    expect(matchesMask(multi, { value: '+91 98765 43210', maskName: 'IN' })).toBe(true);
    expect(matchesMask(multi, { value: '+91 98765 43210', maskName: 'US' })).toBe('mask');
    const raw = { type: 'textfield', key: 'p', formx: { mask: { preset: 'aadhaar', store: 'raw' } } };
    expect(matchesMask(raw, '123412341234')).toBe(true);

    const engine = createFormEngine({ components: [{ ...phone, label: 'Phone', input: true }] }, { data: { p: '(123) 4' } });
    expect(engine.validate().map((e) => e.message)).toEqual(['Phone does not match the mask.']);
  });
});
