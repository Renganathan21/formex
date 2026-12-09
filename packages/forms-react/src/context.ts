import { createContext, useContext } from 'react';
import type { CodeOptions, FeatureDefaults, FormEngine, FormError, Node, RenderMode } from '@formx/forms-core';
import type { SanitizeOptions, Translator } from '@formx/forms-renderer';
import type { ReactComponentRegistry } from './registry.js';
import type { RequestManager } from './requests.js';
import type { AuthConfig } from './request.js';

/** Renderer options with Form.io names (spec section 3, "Options passed to the renderer"). */
export interface FormOptions extends SanitizeOptions {
  readOnly?: boolean;
  noAlerts?: boolean;
  language?: string;
  i18n?: Record<string, Record<string, string> | string>;
  evalContext?: Record<string, unknown>;
  disableCalculation?: boolean;
  evaluator?: 'trusted' | 'sandboxed';
  /** Form.io component-level validateOn default: "change" or "blur". */
  validateOn?: 'change' | 'blur';
  showHiddenFields?: boolean;
  highlightErrors?: boolean;
  hide?: Record<string, boolean>;
  disabled?: Record<string, boolean>;
  buttonSettings?: { showPrevious?: boolean; showNext?: boolean; showCancel?: boolean; showSubmit?: boolean };
  hooks?: {
    beforeSubmit?: (submission: { data: Record<string, unknown> }, next: (err?: unknown) => void) => void;
    customValidation?: (submission: { data: Record<string, unknown> }, next: (err?: unknown) => void) => void;
    beforeNext?: (page: unknown, next: (err?: unknown) => void) => void;
  };
  /** Lookup cache / dedupe for selects and pick lists; defaults to one shared by every form. */
  requests?: RequestManager;
  /** false: build collapsed panels and inactive tabs up front (default: when first opened). */
  lazyMount?: boolean;
  /** App-level feature defaults by component type ("*" for all): { datagrid: { remove: { confirm: true } } }. */
  features?: FeatureDefaults;
  /** The API token and header every request carries (see AuthConfig). <Form auth> sets it too. */
  auth?: AuthConfig;
  /** Stores an image put into a rich text field and returns its URL (default: kept inline in the HTML). */
  uploadImage?: (file: File) => Promise<string>;
  /**
   * Opens a route of the app with its own router (React Router's navigate, Next's router.push…), for
   * links set to open as "App route" (Pick List Create new / Open record). Without it, the browser
   * goes to the URL. Can also be set once for the app with <NavigateContext.Provider value={…}>.
   */
  navigate?: NavigateFn;
  /** A component failed to render (it shows a message in its place). Also emitted as "componentError". */
  onComponentError?: (info: { component: unknown; key: string; type: string; path: string; error: unknown }) => void;
  /** Code blocks (formxCode / formxReact, @formx/forms-pages): off unless enabled. */
  code?: CodeOptions;
  [key: string]: unknown;
}

export interface FormContextValue {
  engine: FormEngine;
  mode: RenderMode;
  options: FormOptions;
  translator: Translator;
  registry: ReactComponentRegistry;
  /** Edit grids with an unsaved open row block submit (spec section 9). */
  openRows: { add(id: string): void; remove(id: string): void };
  /** Emits a Form.io-style event to the host (customEvent, blur, focus, …). */
  emit(event: string, payload?: unknown): void;
  /** Validates and submits (button action "submit"); `state: "draft"` for saveState. */
  submit(opts?: { state?: 'draft' | 'submitted' }): Promise<void>;
  /** Resets data to the initial submission (button action "reset"). */
  reset(): void;
  /**
   * The class on this form's root that its custom CSS is scoped to ("formx-scope-…"). Form CSS and
   * <style> blocks in HTML elements only match inside it (see scopeCss in @formx/forms-core).
   */
  cssScope: string;
  /**
   * Bringing a field into view: tabs switch to the tab holding it, collapsed panels open. Containers
   * register a revealer; the error list calls show() before focusing a field.
   */
  reveal: { add(fn: (target: Node) => void): () => void; show(path: string): void };
  /** How fields show errors (form feature "fieldErrors"): compact (no layout shift) or inline (classic). */
  errorStyle: 'compact' | 'inline';
  /** Checks the whole form and shows the errors (error bar, first field focused), as FormHandle.showErrors does. */
  showErrors(): FormError[];
}

export const FormContext = createContext<FormContextValue | null>(null);

/** Whether the form is submitting. A tiny store, so only the submit buttons re-render, not the form. */
export interface SubmitPending {
  get: () => boolean;
  set: (on: boolean) => void;
  subscribe: (cb: () => void) => () => void;
}

export function createSubmitPending(): SubmitPending {
  let on = false;
  const subs = new Set<() => void>();
  return {
    get: () => on,
    set: (next) => {
      if (next === on) return;
      on = next;
      subs.forEach((cb) => cb());
    },
    subscribe: (cb) => {
      subs.add(cb);
      return () => void subs.delete(cb);
    },
  };
}

/** The submit buttons read it: disabled and busy while the form submits. */
export const SubmitPendingContext = createContext<SubmitPending | null>(null);

/** Opens an app route; `reason` says which action asked. */
export type NavigateFn = (url: string, info: { reason: 'createNew' | 'openRecord' | 'action' }) => void;

/** The app's router for every form inside it: <NavigateContext.Provider value={(url) => navigate(url)}>. A form's options.navigate wins. */
export const NavigateContext = createContext<NavigateFn | undefined>(undefined);

/**
 * The API token for every form and builder inside it: set it once for the app,
 * <AuthContext.Provider value={{ token: () => auth.token }}>. A form's own auth prop or option wins.
 */
export const AuthContext = createContext<AuthConfig | undefined>(undefined);

/** The surrounding row scope for useRow() (datagrid/editgrid row, container). */
export const RowContext = createContext<Node | null>(null);

/** The node a component definition is rendering (lets useField() take no argument). */
export const NodeContext = createContext<Node | null>(null);

/** True inside a datagrid cell: the column header carries the label (Form.io behaviour). */
export const CellContext = createContext(false);

export function useFormContext(): FormContextValue {
  const ctx = useContext(FormContext);
  if (!ctx) throw new Error('FormX hooks must be used inside <Form>.');
  return ctx;
}

/**
 * Extra template variables for the components inside a list item (Repeater): `item`, `index`.
 * Templates ({{ item.name }}), conditions and action steps read them.
 */
export const ScopeContext = createContext<Record<string, unknown> | null>(null);
