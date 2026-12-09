import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import defaultsDeep from 'lodash/defaultsDeep.js';
import { describe, expect, it } from 'vitest';
import { cloneJson } from '../src/utils/equal.js';
import { fillDefaults } from '../src/registry/loader.js';
import { defaultRegistry, FORMIO_DEFAULTS } from '../src/index.js';

/** fillDefaults must produce exactly what lodash defaultsDeep(component, cloneJson(defaults)) did. */
describe('fillDefaults matches lodash defaultsDeep', () => {
  const seed = join(__dirname, '../../../fixtures/seed');
  const components: Array<Record<string, unknown>> = [];
  const walk = (c: unknown) => {
    if (!c || typeof c !== 'object') return;
    if (Array.isArray(c)) return c.forEach(walk);
    const o = c as Record<string, unknown>;
    if (typeof o.type === 'string') components.push(o);
    for (const v of Object.values(o)) walk(v);
  };
  for (const dir of readdirSync(seed)) {
    const f = join(seed, dir, 'form.json');
    if (existsSync(f)) walk(JSON.parse(readFileSync(f, 'utf8')));
  }
  // Every built-in type with a few awkward shapes: null keys, partial nested objects, arrays.
  for (const type of Object.keys(FORMIO_DEFAULTS)) {
    components.push({ type, key: `k_${type}`, validate: { required: true }, data: { values: [{ label: 'A' }] }, values: [{ value: 'x' }], conditional: null, tags: ['t'] });
  }

  it(`gives identical schemas for ${'every'} seed and built-in component`, () => {
    expect(components.length).toBeGreaterThan(40);
    for (const c of components) {
      const defaults = defaultRegistry.get(String(c.type)).schema;
      const viaLodash = defaultsDeep(cloneJson(c), cloneJson(defaults));
      const viaFill = cloneJson(c);
      fillDefaults(viaFill, defaults);
      expect(viaFill, String(c.type)).toEqual(viaLodash);
    }
  });

  it('never shares objects with the defaults', () => {
    const defaults = defaultRegistry.get('select').schema;
    const a: Record<string, unknown> = { type: 'select', key: 'a' };
    fillDefaults(a, defaults);
    (a.validate as Record<string, unknown>).required = true;
    expect((defaults.validate as Record<string, unknown>).required).not.toBe(true);
  });
});
