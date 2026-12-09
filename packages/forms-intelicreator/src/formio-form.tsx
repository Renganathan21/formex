/**
 * <FormioForm>: a drop-in for @formio/react's <Form> as the IntelliCreator app uses it, on the new
 * renderer (phase 5: swap per form behind a flag). Same props and callbacks:
 *
 *   form, submission, onSubmit(submission), onChange({ data, changed, isValid }, flags),
 *   onFormReady(instance), onReady(instance), onCustomEvent, onError,
 *   options: { sanitize, readOnly, validateOn, noAlerts, flatten, disableCalculation, evalContext }
 *
 * The instance handed to onFormReady / onReady is the form as Form.io scripts know it:
 * getComponent(key) with setValue, disabled, visible, component + redraw(), setItems(); data,
 * submission, everyComponent, on / emit. The app's custom JSON Logic operations, modify_data,
 * and the six custom components are registered.
 */
import { useEffect, useRef, useState } from 'react';
import type { FormSchema } from '@formx/forms-core';
import { createDefaultRegistry, Form, type FormHandle, type FormOptions, type ReactComponentRegistry } from '@formx/forms-react';
import { intelicreatorEvalContext, registerInteliCreatorOperations, setActiveForm } from './operations.js';
import { intelicreatorComponents } from './components.js';
import { dataSheetComponent } from '@formx/forms-grid';

let opsRegistered = false;
/** The app's JSON Logic operations, added to the shared library once. */
function ensureOperations(): void {
  if (opsRegistered) return;
  opsRegistered = true;
  registerInteliCreatorOperations();
}

/** The same object while its own values (and evalContext's) are unchanged: the app passes a new options object on most renders. */
function useStableOptions(next: FormOptions): FormOptions {
  const [kept, setKept] = useState(next);
  const same = (x: Record<string, unknown>, y: Record<string, unknown>) => {
    const kx = Object.keys(x);
    return kx.length === Object.keys(y).length && kx.every((k) => x[k] === y[k]);
  };
  const equal = kept === next || (same({ ...kept, evalContext: undefined }, { ...next, evalContext: undefined }) && same(kept.evalContext ?? {}, next.evalContext ?? {}));
  if (!equal) setKept(next);
  return equal ? kept : next;
}
let defaultRegistry: ReactComponentRegistry | null = null;
/** Built-in components plus the app's customs, made once. */
function appRegistry(): ReactComponentRegistry {
  if (!defaultRegistry) {
    defaultRegistry = createDefaultRegistry();
    defaultRegistry.register([dataSheetComponent, ...intelicreatorComponents]);
  }
  return defaultRegistry;
}

export interface FormioFormOptions extends FormOptions {
  /** Form.io readOnly: the form is shown, not edited (view mode). */
  readOnly?: boolean;
  disableCalculation?: boolean;
  noAlerts?: boolean;
  /** Form.io wizard flattening; accepted and ignored (pages render as one form when display is "form"). */
  flatten?: boolean;
}

export interface FormioFormProps {
  form: FormSchema;
  submission?: { data?: Record<string, unknown> };
  options?: FormioFormOptions;
  /** Form.io also takes this as a prop. */
  disableCalculation?: boolean;
  onSubmit?: (submission: { data: Record<string, unknown>; state?: string }) => void | Promise<void>;
  onChange?: (event: { data: Record<string, unknown>; changed?: { path: string }[]; isValid: boolean }, flags: { modified: boolean; source: string }) => void;
  onFormReady?: (instance: Record<string, unknown>) => void;
  onReady?: (instance: Record<string, unknown>) => void;
  onCustomEvent?: (event: { type: unknown; component: unknown; data: unknown }) => void;
  onError?: (errors: unknown[]) => void;
  /** Components (default: built-ins + the app's customs). */
  registry?: ReactComponentRegistry;
  className?: string;
}

export function FormioForm(props: FormioFormProps) {
  ensureOperations();
  const { form, submission, options = {}, disableCalculation, onSubmit, onChange, onFormReady, onReady, onCustomEvent, onError, registry, className } = props;
  const { readOnly, noAlerts: _noAlerts, flatten: _flatten, ...rest } = options;
  const merged = useStableOptions({
    ...rest,
    ...((disableCalculation ?? options.disableCalculation) ? { disableCalculation: true } : {}),
    // modify_data / modifyData in the schemas' JavaScript.
    evalContext: { ...intelicreatorEvalContext, ...options.evalContext },
  });
  const ready = useRef({ onFormReady, onReady });
  useEffect(() => {
    ready.current = { onFormReady, onReady };
  });
  return (
    <Form
      schema={form}
      {...(submission ? { submission } : {})}
      mode={readOnly ? 'view' : 'create'}
      options={merged}
      registry={registry ?? appRegistry()}
      {...(className ? { className } : {})}
      onChange={(data, meta) => onChange?.({ data, changed: meta.changedPaths.map((path) => ({ path })), isValid: meta.isValid }, { modified: meta.source === 'user', source: meta.source })}
      onSubmit={(sub) => onSubmit?.({ ...sub, data: sub.data as Record<string, unknown>, state: sub.state ?? 'submitted' })}
      {...(onCustomEvent ? { onCustomEvent } : {})}
      {...(onError ? { onError: (errors: unknown[]) => onError(errors) } : {})}
      onFormReady={(handle: FormHandle) => {
        const instance = handle.engine.instance();
        setActiveForm(instance);
        ready.current.onFormReady?.(instance);
        ready.current.onReady?.(instance);
      }}
    />
  );
}
