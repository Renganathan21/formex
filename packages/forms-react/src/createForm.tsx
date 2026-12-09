import { createRoot } from 'react-dom/client';
import type { FormSchema, RenderMode } from '@formx/forms-core';
import type { FormOptions } from './context.js';
import { Form, type FormHandle } from './Form.js';
import { authHeaders } from './request.js';

/**
 * Formio.createForm(el, srcOrSchema, options) equivalent (spec section 7). Resolves with
 * the form handle once rendered. A string source is fetched as JSON (the host's schema
 * provider usually loads schemas instead). The handle's destroy() unmounts the root.
 */
export async function createForm(
  element: HTMLElement,
  source: FormSchema | string,
  options: FormOptions & { mode?: RenderMode; submission?: { data?: Record<string, unknown> } } = {},
): Promise<FormHandle & { destroy(): void; ready: Promise<FormHandle> }> {
  // A schema fetched from a URL carries the API token like every other request.
  const schema: FormSchema = typeof source === 'string' ? ((await (await fetch(source, { headers: await authHeaders(options.auth, source) })).json()) as FormSchema) : source;
  const { mode, submission, ...rest } = options;
  const root = createRoot(element);
  const handle = await new Promise<FormHandle>((resolve) => {
    root.render(
      <Form
        schema={schema}
        {...(mode ? { mode } : {})}
        {...(submission ? { submission } : {})}
        options={rest}
        onFormReady={resolve}
      />,
    );
  });
  const ready = Promise.resolve(handle);
  return Object.assign(Object.create(handle) as FormHandle, {
    ready,
    destroy: () => root.unmount(),
  }) as FormHandle & { destroy(): void; ready: Promise<FormHandle> };
}
