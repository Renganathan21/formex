import { deepEqual as isEqual } from '../utils/equal.js';
import type { ComponentSchema } from '../types.js';
import { matchesMask } from '../mask.js';

/**
 * Validation rules, one function per Form.io core rule, in Form.io's order
 * (@formio/core clientRules then evaluationRules). Each returns null (valid) or
 * a RuleFailure naming the message key and interpolation parameters.
 */

export interface RuleContext {
  component: ComponentSchema;
  value: unknown;
  /** Runs validate.custom (JS) / validate.json (JSON Logic); supplied by the engine. */
  evaluateCustom: (code: unknown, kind: 'custom' | 'json') => unknown;
  emptyValue: unknown;
  /** Option values for select / radio onlyAvailableItems. */
  availableValues?: unknown[];
}

export interface RuleFailure {
  /** Message key (or a literal message) passed through translate(). */
  messageKey: string;
  /** ruleName in the error, e.g. "required", "email". */
  ruleName: string;
  params: Record<string, unknown>;
}

export interface Rule {
  name: string;
  /** Whether the rule runs once per item of a multiple-value field (vs. on the full array). */
  fullValue?: boolean;
  check(ctx: RuleContext): RuleFailure | null;
}

const has = (o: Record<string, unknown> | undefined, k: string) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const fail = (messageKey: string, ruleName: string, params: Record<string, unknown> = {}): RuleFailure => ({ messageKey, ruleName, params });

/** @formio/core isValueEmpty + isComponentDataEmpty, for `required`. */
export function isComponentValueEmpty(component: ComponentSchema, value: unknown, emptyValue: unknown): boolean {
  const generic = (v: unknown): boolean => {
    if (v === null || v === undefined) return true;
    if ((typeof v === 'string' || Array.isArray(v)) && v.length === 0) return true;
    if (Array.isArray(v) && v.length === 1 && isEqual(v[0], emptyValue)) return true;
    return isEqual(v, emptyValue);
  };
  switch (component.type) {
    case 'checkbox':
      return generic(value) || value === false;
    case 'selectboxes':
      return generic(value) || !Object.values((value as Record<string, unknown>) ?? {}).some(Boolean);
    case 'address': {
      if (!value || typeof value !== 'object' || Object.keys(value).length === 0) return true;
      const { mode: _m, address: _a, ...rest } = value as Record<string, unknown>;
      return !Object.values(rest).some(Boolean);
    }
    case 'textarea':
      return generic(typeof value === 'string' ? value.replace(/<p>(&nbsp;|<br>)*<\/p>/g, '').trim() : value);
    default:
      if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0) return true;
      return generic(value);
  }
}

const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const EMAIL = /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;
const URL_RE = /^(?:(?:(?:https?|ftp):)?\/\/)?(?:\S+(?::\S*)?@)?(?:(?!(?:10|127)(?:\.\d{1,3}){3})(?!(?:169\.254|192\.168)(?:\.\d{1,3}){2})(?!172\.(?:1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2})(?:[1-9]\d?|1\d\d|2[01]\d|22[0-3])(?:\.(?:1?\d{1,2}|2[0-4]\d|25[0-5])){2}(?:\.(?:[1-9]\d?|1\d\d|2[0-4]\d|25[0-4]))|(?:(?:[a-z0-9¡-￿][a-z0-9¡-￿_-]{0,62})?[a-z0-9¡-￿]\.)+(?:[a-z¡-￿]{2,}\.?)|localhost)(?::\d{2,5})?(?:[/?#]\S*)?$/i;

const num = (v: unknown) => (typeof v === 'string' ? parseFloat(v) : (v as number));

export const RULES: Rule[] = [
  {
    name: 'email',
    check: ({ component, value }) => (component.type === 'email' && typeof value === 'string' && value && !EMAIL.test(value) ? fail('invalid_email', 'email') : null),
  },
  {
    name: 'json',
    check: ({ component, value, evaluateCustom }) => {
      const json = component.validate?.json;
      if (!json || typeof json !== 'object') return null;
      const valid = evaluateCustom(json, 'json');
      if (valid === null || valid === true) return null;
      void value;
      return fail(typeof valid === 'string' && valid ? valid : 'jsonLogic', 'json');
    },
  },
  {
    // Form.io validateMask: a value that does not fill its input mask.
    name: 'mask',
    fullValue: true,
    check: ({ component, value }) => {
      const r = matchesMask(component, value);
      return r === true ? null : fail(r, 'mask');
    },
  },
  {
    name: 'maxLength',
    check: ({ component, value }) => {
      if (!has(component.validate, 'maxLength') || !value || typeof value !== 'string') return null;
      const max = parseInt(String(component.validate!.maxLength), 10);
      if (!max || Number.isNaN(max)) return null;
      return value.length > max ? fail('maxLength', 'maxLength', { length: String(max) }) : null;
    },
  },
  {
    name: 'maxSelectedCount',
    fullValue: true,
    check: ({ component, value }) => {
      const max = num(component.validate?.maxSelectedCount);
      if (component.type !== 'selectboxes' || !max || !value) return null;
      const count = Object.values(value as Record<string, unknown>).filter(Boolean).length;
      return count > max ? fail(String(component.maxSelectedCountMessage || 'maxSelectedCount'), 'maxSelectedCount', { maxCount: max }) : null;
    },
  },
  {
    name: 'max',
    check: ({ component, value }) => {
      if (!has(component.validate, 'max') || value === null || value === undefined || value === '') return null;
      const max = num(component.validate!.max);
      if (Number.isNaN(max) || (component.validate!.max as unknown) === '') return null;
      return num(value) > max ? fail('max', 'max', { max }) : null;
    },
  },
  {
    name: 'maxWords',
    check: ({ component, value }) => {
      const max = parseInt(String(component.validate?.maxWords ?? ''), 10);
      if (!max || typeof value !== 'string') return null;
      return wordCount(value) > max ? fail('maxWords', 'maxWords', { length: max }) : null;
    },
  },
  {
    name: 'minLength',
    check: ({ component, value }) => {
      if (!has(component.validate, 'minLength') || !value || typeof value !== 'string') return null;
      const min = parseInt(String(component.validate!.minLength), 10);
      if (!min || Number.isNaN(min)) return null;
      return value.length < min ? fail('minLength', 'minLength', { length: String(min) }) : null;
    },
  },
  {
    name: 'minSelectedCount',
    fullValue: true,
    check: ({ component, value }) => {
      const min = num(component.validate?.minSelectedCount);
      if (component.type !== 'selectboxes' || !min) return null;
      const count = Object.values((value as Record<string, unknown>) ?? {}).filter(Boolean).length;
      // Form.io only checks a minimum once something is selected (required covers "none").
      return count > 0 && count < min ? fail(String(component.minSelectedCountMessage || 'minSelectedCount'), 'minSelectedCount', { minCount: min }) : null;
    },
  },
  {
    name: 'min',
    check: ({ component, value }) => {
      if (!has(component.validate, 'min') || value === null || value === undefined || value === '') return null;
      const min = num(component.validate!.min);
      if (Number.isNaN(min) || (component.validate!.min as unknown) === '') return null;
      return num(value) < min ? fail('min', 'min', { min }) : null;
    },
  },
  {
    name: 'minWords',
    check: ({ component, value }) => {
      const min = parseInt(String(component.validate?.minWords ?? ''), 10);
      if (!min || typeof value !== 'string' || !value) return null;
      return wordCount(value) < min ? fail('minWords', 'minWords', { length: min }) : null;
    },
  },
  {
    name: 'pattern',
    check: ({ component, value }) => {
      const pattern = component.validate?.pattern as string | undefined;
      if (!pattern || !value || typeof value !== 'string') return null;
      return new RegExp(`^${pattern}$`).test(value)
        ? null
        : fail(String(component.validate?.patternMessage || 'pattern'), 'pattern', { pattern, regex: pattern });
    },
  },
  {
    name: 'required',
    fullValue: true,
    check: ({ component, value, emptyValue }) => (component.validate?.required && isComponentValueEmpty(component, value, emptyValue) ? fail('required', 'required') : null),
  },
  {
    name: 'url',
    check: ({ component, value }) => (component.type === 'url' && typeof value === 'string' && value && !URL_RE.test(value) ? fail('invalid_url', 'url') : null),
  },
  {
    name: 'number',
    check: ({ component, value }) =>
      (component.type === 'number' || component.type === 'currency') && value !== null && value !== undefined && value !== '' && typeof value !== 'number'
        ? fail('number', 'number')
        : null,
  },
  // evaluationRules
  {
    name: 'custom',
    check: ({ component, evaluateCustom }) => {
      const code = component.validate?.custom;
      if (!code) return null;
      const valid = evaluateCustom(code, 'custom');
      if (valid === null || valid === true || valid === undefined) return null;
      return fail(typeof valid === 'string' ? valid : 'custom', 'custom');
    },
  },
  {
    name: 'onlyAvailableItems',
    fullValue: true,
    check: ({ component, value, availableValues }) => {
      if (!component.validate?.onlyAvailableItems || !availableValues || value === '' || value === null || value === undefined) return null;
      const values = Array.isArray(value) ? value : [value];
      return values.every((v) => availableValues.some((a) => isEqual(a, v))) ? null : fail('invalidOption', 'onlyAvailableItems');
    },
  },
];
