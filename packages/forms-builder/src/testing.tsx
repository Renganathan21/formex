/**
 * @formx/forms-builder/testing: checks a custom component the way the product uses it.
 *
 *   import { checkComponent } from '@formx/forms-builder/testing';
 *   test('rating works everywhere', async () => {
 *     const report = await checkComponent(ratingComponent, { sample: 4, other: 2 });
 *     expect(report.problems).toEqual([]);
 *   });
 *
 * Runs in a DOM test environment (vitest or jest with jsdom). Nothing here ships to users.
 */
import { act, createElement, type ComponentType, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ComponentSchema, FormSchema } from '@formx/forms-core';
import { createDefaultRegistry, Form, type ComponentRenderProps, type FormHandle, type ReactComponentDefinition, type ReactComponentRegistry } from '@formx/forms-react';
import { DATA_SHEET_TYPE, registerDataSheet } from '@formx/forms-grid';
import { FormBuilder } from './FormBuilder.js';
import { editFormOf, SettingsForm } from './SettingsForm.js';

export interface CheckOptions {
  /** A value the component stores (what a user would enter). */
  sample: unknown;
  /** A second, different value: used to check a write is picked up. */
  other?: unknown;
  /** Extra settings for the component instance in the test form. */
  schema?: Partial<ComponentSchema>;
  /** A registry that already has the app's other components. Default: the built-ins. */
  registry?: ReactComponentRegistry;
  /** Throw on the first problem instead of returning them. */
  strict?: boolean;
}

export interface CheckReport {
  /** Empty when everything passed. */
  problems: string[];
  /** Every check that ran, passed or not. */
  checks: Array<{ name: string; ok: boolean; detail?: string }>;
}

declare global {
  // React's flag for act() outside a test framework's own setup.
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

const json = (v: unknown) => JSON.stringify(v ?? null);

async function mount(el: ReactNode): Promise<{ root: Root; host: HTMLElement }> {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(el);
  });
  // Lazy components (defineComponent load) resolve on the next turns.
  for (let i = 0; i < 5; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
  return { root, host };
}

async function unmount(m: { root: Root; host: HTMLElement }) {
  await act(async () => m.root.unmount());
  m.host.remove();
}

/**
 * Checks that a component definition works with the form view (create, edit and view modes),
 * stores plain JSON, survives a value written from outside, does not redraw when an unrelated
 * field changes, appears in the builder palette and canvas, and that its settings tabs render.
 */
export async function checkComponent(def: ReactComponentDefinition, opts: CheckOptions): Promise<CheckReport> {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const checks: CheckReport['checks'] = [];
  const check = (name: string, ok: boolean, detail?: string) => {
    checks.push(detail ? { name, ok, detail } : { name, ok });
    if (!ok && opts.strict) throw new Error(`${def.type}: ${name}${detail ? ` (${detail})` : ''}`);
  };

  check('has a type', typeof def.type === 'string' && def.type.length > 0);
  check('has a render function', typeof def.render === 'function' || (typeof def.render === 'object' && def.render !== null));
  check('has a builder title and group', !!def.builder?.title && !!def.builder?.group, def.builder ? undefined : 'without builder it is not offered in the palette');

  // Count renders: wrap the component's own render function.
  let renders = 0;
  const Inner = def.render;
  // Called as a function, so its hooks (and the redraws they cause) belong to the counted one.
  const Counted: ComponentType<ComponentRenderProps> =
    typeof Inner === 'function'
      ? (p) => {
          renders += 1;
          return (Inner as (props: ComponentRenderProps) => ReactNode)(p);
        }
      : (p) => {
          renders += 1;
          return createElement(Inner, p);
        };
  const registry = opts.registry ?? createDefaultRegistry();
  registry.register({ ...def, render: Counted });

  const probe = { label: 'Probe', ...opts.schema, type: def.type, key: 'probe', input: true } as ComponentSchema;
  const form: FormSchema = { components: [probe, { type: 'textfield', key: 'unrelated', label: 'Unrelated', input: true }] };

  for (const mode of ['create', 'edit', 'view'] as const) {
    let handle: FormHandle | null = null;
    const m = await mount(
      createElement(Form, {
        schema: form,
        registry,
        mode,
        ...(mode === 'create' ? {} : { data: { probe: structuredClone(opts.sample) } }),
        ref: (h: FormHandle | null) => {
          handle = h;
        },
      }),
    );
    const failed = m.host.querySelector('.vf-component-error');
    check(`renders in ${mode} mode`, !failed, failed?.textContent ?? undefined);
    const h = handle as FormHandle | null;
    if (h && mode === 'edit') {
      const stored = h.engine.getValue('probe');
      check('keeps the value it was given', json(stored) === json(opts.sample), `stored ${json(stored)}`);
      check('stores plain JSON', json(JSON.parse(json(h.submission.data))) === json(h.submission.data));
      // A field the component does not read must not redraw it.
      const before = renders;
      await act(async () => {
        h.engine.setValue('unrelated', 'changed');
      });
      check('does not redraw when an unrelated field changes', renders === before, `${renders - before} extra render(s)`);
      if (opts.other !== undefined) {
        await act(async () => {
          h.engine.setValue('probe', structuredClone(opts.other));
        });
        check('picks up a value written from outside', json(h.engine.getValue('probe')) === json(opts.other) && !m.host.querySelector('.vf-component-error'));
      }
    }
    await unmount(m);
  }

  const core = registry.core.get(def.type);
  if (Object.hasOwn(core, 'toString') && core.toString) {
    let text: unknown;
    try {
      text = core.toString(opts.sample, probe);
    } catch (e) {
      text = e;
    }
    check('toString gives text', typeof text === 'string', typeof text === 'string' ? undefined : String(text));
  }

  // As a Data Sheet column (with its cell display, when it has one).
  {
    registerDataSheet(registry);
    const sheet = { type: DATA_SHEET_TYPE, key: 'rows', label: 'Rows', input: true, components: [probe] } as ComponentSchema;
    const m = await mount(createElement(Form, { schema: { components: [sheet] }, registry, data: { rows: [{ probe: structuredClone(opts.sample) }] } }));
    const failed = m.host.querySelector('.vf-component-error, .vf-sheet-error');
    check('works as a Data Sheet column', !failed && !!m.host.querySelector('[role="grid"]'), failed?.textContent ?? undefined);
    await unmount(m);
  }

  // Builder: the palette offers it, the canvas shows it, its settings tabs render.
  if (def.builder) {
    const b = await mount(createElement(FormBuilder, { initialForm: { components: [probe] }, registry, allowBlocks: false }));
    const titles = [...b.host.querySelectorAll('.vb-pal-title')].map((e) => e.textContent);
    check('is in the builder palette', titles.includes(def.builder.title));
    const failed = b.host.querySelector('.vf-component-error');
    check('renders on the builder canvas', !failed, failed?.textContent ?? undefined);
    await unmount(b);
  }
  const spec = editFormOf(registry.get(def.type));
  for (const tab of [...spec.tabs.map((t) => ({ name: `settings tab "${t.label}"`, components: t.components })), ...Object.entries(spec.add).map(([k, list]) => ({ name: `settings added to the ${k} tab`, components: list ?? [] }))]) {
    let patched: Partial<ComponentSchema> | null = null;
    const m = await mount(createElement(SettingsForm, { components: tab.components, c: probe, set: (p: Partial<ComponentSchema>) => (patched = p), registry }));
    const failed = m.host.querySelector('.vf-component-error');
    check(`${tab.name} renders`, !failed, failed?.textContent ?? undefined);
    check(`${tab.name} does not change the schema by itself`, patched === null);
    await unmount(m);
  }

  return { checks, problems: checks.filter((c) => !c.ok).map((c) => (c.detail ? `${c.name}: ${c.detail}` : c.name)) };
}
