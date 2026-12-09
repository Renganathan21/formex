/**
 * Generates packages/forms-core/src/registry/formio-defaults.generated.ts from stock
 * @formio/js 5.2.5, so FormX's default schemas and empty values match Form.io exactly
 * (spec section 4: "Defaults must match exactly").
 *
 * For every registered component type it records:
 *   schema      Component.schema() — the defaults Form.io strips on save
 *   emptyValue  instance.emptyValue
 *   onLoad      what the instance writes into submission.data on a new form
 *               ("absent" when it writes nothing)
 *
 * Run: pnpm --filter @formx/compat-harness exec tsx scripts/dump-formio-defaults.ts
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installDom } from '../src/dom.js';
// @ts-expect-error plain JavaScript module
import { packedSource } from './pack-defaults.mjs';

interface FormioFormLike {
  ready: Promise<unknown>;
  submission: { data: Record<string, unknown> };
  getComponent(key: string): { emptyValue?: unknown } | undefined;
  destroy(all?: boolean): void;
}

installDom();
const mod = (await import('@formio/js')) as unknown as {
  Formio: { createForm(el: HTMLElement, schema: unknown, opts?: unknown): Promise<FormioFormLike> };
  Components: { components: Record<string, { schema(): Record<string, unknown> }> };
};
const { Formio, Components } = mod;

// Types not shipped in v1 or that need a server / premium licence.
const SKIP = new Set(['base', 'component', 'input', 'field', 'multivalue', 'nested', 'nesteddata', 'nestedarray', 'list', 'unknown', 'reviewpage']);

const withTimeout = <T,>(p: Promise<T>, ms: number, what: string): Promise<T> =>
  Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${what} timed out`)), ms))]);

const out: Record<string, { schema: unknown; emptyValue: unknown; onLoad: unknown }> = {};
for (const type of Object.keys(Components.components).sort()) {
  if (SKIP.has(type)) continue;
  const ctor = Components.components[type]!;
  let schema: Record<string, unknown>;
  try {
    schema = JSON.parse(JSON.stringify(ctor.schema()));
  } catch {
    continue;
  }
  let emptyValue: unknown = null;
  let onLoad: unknown = 'absent';
  try {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const key = (schema.key as string) || 'x';
    const component = { ...schema, key, label: 'X' };
    const form = await withTimeout(Formio.createForm(el, { components: [component] }, { noAlerts: true }), 5000, 'createForm');
    await withTimeout(form.ready, 5000, 'ready');
    await new Promise((r) => setTimeout(r, 30));
    const inst = form.getComponent(key);
    emptyValue = inst ? JSON.parse(JSON.stringify(inst.emptyValue ?? null)) : null;
    const data = JSON.parse(JSON.stringify(form.submission.data));
    onLoad = Object.prototype.hasOwnProperty.call(data, key) ? data[key] : 'absent';
    form.destroy(true);
    document.body.innerHTML = '';
  } catch (err) {
    console.warn(`  ${type}: could not instantiate (${(err as Error).message})`);
  }
  out[type] = { schema, emptyValue, onLoad };
  console.log(`${type.padEnd(16)} empty=${JSON.stringify(emptyValue)} onLoad=${JSON.stringify(onLoad)}`);
}

const target = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/forms-core/src/registry/formio-defaults.generated.ts');
// Packed: keys most types share are stored once (forms-core expands them in formio-defaults.ts).
writeFileSync(target, packedSource(out));
console.log(`\nWrote ${Object.keys(out).length} types to ${target}`);
process.exit(0);
