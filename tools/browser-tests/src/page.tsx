/**
 * The page the browser tests drive: every component FormX ships (built-ins, Data Sheet, Pages
 * blocks, IntelliCreator customs) in one registry, and a small API on window.formx.
 */
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { ComponentSchema, FormSchema } from '@formx/forms-core';
import { createDefaultRegistry, Form, loadFormLibs, loadSanitizer, preloadComponents, preloadSchemaFeatures, type FormHandle, type FormOptions } from '@formx/forms-react';
import { registerDataSheet } from '@formx/forms-grid';
import { pagesComponents } from '@formx/forms-pages';
import { registerInteliCreatorComponents } from '@formx/forms-intelicreator';
import { newComponent } from '@formx/forms-builder';

const registry = createDefaultRegistry();
registerDataSheet(registry);
registry.register(pagesComponents);
registerInteliCreatorComponents(registry);

let root: Root | null = null;
let handle: FormHandle | null = null;

/** Types that are not a field on their own (rendered inside others, or by the app). */
const SKIP = new Set(['form', 'unknown', 'recaptcha', 'hidden']);

/** One component of a type with the builder's palette defaults; grids and containers get one text column. */
function sample(type: string): ComponentSchema {
  const title = type.replace(/^formx/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
  const c = newComponent({ components: [] }, type, title.charAt(0).toUpperCase() + title.slice(1));
  c.key = `c_${type}`;
  if (type === 'columns') {
    (c as { columns: Array<{ components: ComponentSchema[] }> }).columns.forEach((col, i) => (col.components = [{ type: 'textfield', key: `col${i}`, label: `Column ${i + 1}`, input: true }]));
  }
  if (['datagrid', 'editgrid', 'formxDataSheet', 'container', 'panel', 'fieldset', 'well', 'formxStack', 'formxCard', 'formxSelectionBar', 'formxGrid'].includes(type) && !(c.components as unknown[] | undefined)?.length) {
    c.components = [{ type: 'textfield', key: 'name', label: 'Name', input: true }];
  }
  if (type === 'formxImage') c.formx = { image: { src: PIXEL, alt: 'A sample picture', width: 120, ratio: 1 } };
  if (type === 'formxSelectionBar') c.formx = { selection: { path: 'picked' } };
  return c;
}

/** A 1×1 grey PNG, so the image block has something to show without a network request. */
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN8+/9/PQAI8wNPvd7POQAAAABJRU5ErkJggg==';

/** Components with no UI of their own (they load data for others). */
export const NO_UI = ['formxDataSource'];

/** Values that make a component show content rather than its empty state. */
const SAMPLE_DATA: Record<string, unknown> = {
  c_datagrid: [{ name: 'First' }, { name: 'Second' }],
  c_editgrid: [{ name: 'First' }],
  c_formxDataSheet: [{ name: 'First' }, { name: 'Second' }],
  c_DownloadFile: [{ attachmentId: 'f1', originalName: 'invoice.pdf' }],
  c_TableCustom: [{ claimNo: 'C-1', status: 'Open' }],
  c_InputPopup: 'Some notes',
  c_UrlOpenerComponent: { sharePointUrl: 'https://example.com/doc.pdf' },
  c_formxSelectionBar: { picked: ['a', 'b'] },
};

const api = {
  types: (): string[] => registry.types().filter((t) => !SKIP.has(t)),
  sample,
  noUi: (type: string) => NO_UI.includes(type),
  sampleData: (type: string): Record<string, unknown> => {
    const v = SAMPLE_DATA[`c_${type}`];
    if (v === undefined) return {};
    // Whole-form data (several keys) or one value for the component's own key.
    return type === 'formxSelectionBar' ? (v as Record<string, unknown>) : { [`c_${type}`]: v };
  },
  /** Renders a form and waits until on-demand components and libraries are in. */
  async render(schema: FormSchema, data?: Record<string, unknown>, options: FormOptions = {}): Promise<void> {
    await Promise.all([loadFormLibs(), loadSanitizer(), preloadComponents(registry), preloadSchemaFeatures()]);
    root?.unmount();
    handle = null;
    root = createRoot(document.getElementById('root')!);
    flushSync(() => root!.render(<Form schema={schema} registry={registry} data={data} options={options} ref={(h) => void (handle = h)} />));
    for (let i = 0; i < 20 && !handle; i++) await new Promise((r) => setTimeout(r, 10));
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  },
  setValue: (path: string, value: unknown) => handle!.engine.setValue(path, value, { userEdit: true }),
  /** Engine events heard since listen() was called for them. */
  log: [] as Array<{ name: string; payload: unknown }>,
  listen(...names: string[]) {
    for (const name of names) handle!.engine.on(name, (payload) => api.log.push({ name, payload: JSON.parse(JSON.stringify(payload ?? null)) }));
  },
  data: () => handle!.engine.getData(),
  /** A component's schema as the engine holds it. */
  schemaOf: (key: string) => handle!.engine.getNode(key)?.schema,
  /** Input paths, as in the jsdom seed test: rendered (data-path in the DOM) or not. */
  inputs(): Array<{ path: string; onScreen: boolean }> {
    const onScreen = new Set(Array.from(document.querySelectorAll<HTMLElement>('[data-path]')).map((el) => el.dataset.path!));
    const tree = handle!.engine.getTree();
    const inEditGrid = (n: (typeof tree.all)[number]) => {
      for (let p = n.parent; p; p = p.parent) if (p.type === 'editgrid') return true;
      return false;
    };
    return tree.all
      .filter((n) => n.pathStr && n.kind === 'input' && n.type !== 'hidden' && n.type !== 'button' && !inEditGrid(n))
      .map((n) => ({ path: n.pathStr, onScreen: onScreen.has(n.pathStr) }));
  },
};

declare global {
  interface Window {
    formx: typeof api;
  }
}
window.formx = api;
document.body.dataset.ready = 'true';
