import { forwardRef, lazy, Suspense, useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type FormEvent, type Ref, useContext } from 'react';
import { flushSync } from 'react-dom';
import { createFormEngine, cssScopeClass, formLibsReady, libsNeeded, loadFormLibs, subscribeFormLibs, scopeCss, type FormEngine, type Node, type FormError, type FormSchema, type RenderMode, type Submission } from '@formx/forms-core';
import { createTranslator, hasMarkup, loadSanitizer, sanitizerReady, subscribeSanitizer, validatePage, wizardPages, type Translator } from '@formx/forms-renderer';
import { defaultReactRegistry } from './builtins.js';
import { AuthContext, createSubmitPending, FormContext, SubmitPendingContext, type FormContextValue, type FormOptions } from './context.js';
import type { AuthConfig } from './request.js';
import { componentsLoaded, preloadComponents, type ReactComponentRegistry } from './registry.js';
import { pendingPreloads } from './preload.js';
import { themeStyle, type FormTheme } from './theme.js';
import { Children, preloadInputTools } from './render.js';
import { preloadRichText } from './components/inputs.js';
import { useEngineFormFeature } from './features.js';
import type { ExtrasApi, FormExtrasProps } from './form-extras.js';

// Drafts and toasts load only when a form switches one of them on.
let LoadedExtras: ComponentType<FormExtrasProps> | null = null;
/** Loads the drafts / toasts module ahead of time (tests, or an app that always uses them). */
const loadExtras = () =>
  Promise.all([import('./form-extras.js'), preloadInputTools()]).then(([m]) => (LoadedExtras = m.FormExtras));
export const preloadFormExtras = (): Promise<void> => loadExtras().then(() => undefined);
const LazyExtras = lazy(() => loadExtras().then((c) => ({ default: c })));
import { FORMX_FORMS_CSS } from './styles.js';
import { IconAlert, IconChevronLeft, IconChevronRight } from './icons.js';
import { HoistedStyle } from './react-compat.js';

/** What onChange receives besides the data (spec section 7, step 8: no full copy per keystroke). */
export interface ChangeMeta {
  changedPaths: string[];
  isValid: boolean;
  source: string;
}

/** Imperative API with Form.io names (spec section 7, Root form API). */
export interface FormHandle {
  engine: FormEngine;
  form: FormSchema;
  readonly submission: Submission;
  setSubmission(submission: { data?: Record<string, unknown> }): Promise<void>;
  submit(): Promise<Submission | undefined>;
  checkValidity(): boolean;
  showErrors(): FormError[];
  setServerErrors(errors: Array<{ path: string; message: string }>): void;
  getComponent(pathOrKey: string): { getValue(): unknown; setValue(v: unknown): void; readonly visible: boolean; readonly component: unknown } | undefined;
  on(event: string, handler: (payload: unknown) => void): () => void;
  emit(event: string, payload?: unknown): void;
  batch(fn: () => void): void;
  /** Wizard */
  readonly page: number;
  readonly pages: string[];
  setPage(index: number): void;
  nextPage(): Promise<boolean>;
  prevPage(): void;
  resetValue(): void;
}

export interface FormProps {
  /** Form JSON. `form` is accepted as an alias (the @formio/react prop name). */
  schema?: FormSchema;
  form?: FormSchema;
  /** Submission data. `submission={{ data }}` is accepted as an alias. */
  data?: Record<string, unknown>;
  submission?: { data?: Record<string, unknown> };
  mode?: RenderMode;
  options?: FormOptions;
  /** The API token and header every request of this form carries (see AuthConfig); same as options.auth. */
  auth?: AuthConfig;
  registry?: ReactComponentRegistry;
  className?: string;
  onChange?: (data: Record<string, unknown>, meta: ChangeMeta) => void;
  onSubmit?: (submission: Submission) => void | Promise<void>;
  onSubmitDone?: (submission: Submission) => void;
  onError?: (errors: FormError[]) => void;
  onCustomEvent?: (event: { type: unknown; component: unknown; data: unknown }) => void;
  onFormReady?: (handle: FormHandle) => void;
  onNextPage?: (page: number) => void;
  onPrevPage?: (page: number) => void;
  /** The form handle (submit, setPage, engine…). */
  ref?: Ref<FormHandle>;
}

type HandlerKey = 'onChange' | 'onSubmit' | 'onSubmitDone' | 'onError' | 'onCustomEvent' | 'onFormReady' | 'onNextPage' | 'onPrevPage';
type Handlers = { [K in HandlerKey]?: FormProps[K] | undefined };

const EMPTY_SCHEMA: FormSchema = { components: [] };
const EMPTY_OPTIONS: FormOptions = {};

function callHook<T>(hook: ((arg: T, next: (err?: unknown) => void) => void) | undefined, arg: T): Promise<void> {
  if (!hook) return Promise.resolve();
  return new Promise((resolve, reject) => hook(arg, (err) => (err ? reject(err) : resolve())));
}

function makeEngine(schema: FormSchema, mode: RenderMode, registry: ReactComponentRegistry, options: FormOptions, data: Record<string, unknown> | undefined): FormEngine {
  return createFormEngine(schema, {
    mode,
    ...(data ? { data } : {}),
    ...(options.disableCalculation ? { disableCalculation: true } : {}),
    ...(options.readOnly ? { readOnly: true } : {}),
    ...(options.evaluator ? { evaluator: options.evaluator } : {}),
    ...(options.evalContext ? { evalContext: options.evalContext } : {}),
    ...(options.language ? { language: options.language } : {}),
    registry: registry.core,
    ...(options.features ? { features: options.features } : {}),
    options,
  });
}

function unsavedRowsError(translator: Translator): FormError {
  return {
    message: translator.t('unsavedRowsError'),
    level: 'error',
    path: [],
    formattedKeyOrPath: '',
    context: { key: '', label: '', path: '', value: null, index: 0, validator: 'unsavedRows' },
    ruleName: 'unsavedRows',
    component: { type: 'form', key: '' },
  };
}

/** A key that changes only when the set or titles of visible wizard pages change. */
function wizardKey(engine: FormEngine): string {
  return wizardPages(engine)
    .map((p) => `${p.key}:${p.title}`)
    .join('|');
}

/** Every component type a schema uses (nested anywhere: panels, columns, tables, grids). */
const noSubscription = () => () => undefined;

function typesIn(schema: unknown): Set<string> {
  const out = new Set<string>();
  const visit = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      if (typeof o.type === 'string') out.add(o.type);
      for (const k of ['components', 'columns', 'rows', 'valueComponent']) if (o[k]) visit(o[k]);
    }
  };
  visit((schema as { components?: unknown })?.components);
  return out;
}

const subscribeLoads = (fn: () => void) => {
  const a = subscribeFormLibs(fn);
  const b = subscribeSanitizer(fn);
  return () => {
    a();
    b();
  };
};

/**
 * The form. HTML in the schema waits for the sanitiser (DOMPurify, unless sanitize is false).
 * Schema code that uses lodash (`_`) or moment gets them before the first render:
 * they load on demand (or come from provideFormLibs() / options.evalContext), so a form that
 * does not use them never downloads them.
 */
export const Form = forwardRef<FormHandle, FormProps>(function Form(props, ref) {
  const schema = props.schema ?? props.form ?? EMPTY_SCHEMA;
  const ctx = props.options?.evalContext;
  const sanitize = props.options?.sanitize !== false;
  const json = useMemo(() => {
    try {
      return JSON.stringify(schema) ?? '';
    } catch {
      return '';
    }
  }, [schema]);
  const types = useMemo(() => typesIn(schema), [schema]);
  const needed = useMemo(() => {
    const n = libsNeeded(json);
    return { lodash: n.lodash && !ctx?._, moment: n.moment && !ctx?.moment, purify: sanitize && hasMarkup(json) };
  }, [json, ctx, sanitize]);
  const isReady = () => formLibsReady(needed) && (!needed.purify || sanitizerReady());
  const libsReady = useSyncExternalStore(subscribeLoads, isReady, isReady);
  // Components and schema features that load on demand, fetched in parallel.
  const registry = props.registry ?? defaultReactRegistry;
  const [, setLoaded] = useState(0);
  const extras = pendingPreloads(json, types);
  const ready = libsReady && componentsLoaded(registry, types) && extras.length === 0;
  const [failed, setFailed] = useState<unknown>(null);
  useEffect(() => {
    if (ready) return;
    const jobs = [loadFormLibs(needed), needed.purify ? loadSanitizer() : null, preloadComponents(registry, types), ...pendingPreloads(json, types).map((p) => p.load())];
    Promise.all(jobs).then(() => setLoaded((n) => n + 1), setFailed);
  }, [ready, needed, registry, types, json]);
  if (ready) return <FormBody {...props} handleRef={ref} />;
  if (failed) return <div className={`vf-form ${props.className ?? ''}`} role="alert">This form could not load: {String((failed as Error)?.message ?? failed)}</div>;
  return <div className={`vf-form vf-form-loading ${props.className ?? ''}`} aria-busy="true" />;
});

function FormBody(props: FormProps & { handleRef?: Ref<FormHandle> | undefined }) {
  const { mode = 'create', options: rawOptions = EMPTY_OPTIONS, registry = defaultReactRegistry, className, handleRef: ref } = props;
  // The API token: the auth prop, else options.auth, else the app's <AuthContext>.
  const appAuth = useContext(AuthContext);
  const auth = props.auth ?? rawOptions.auth ?? appAuth;
  const options = useMemo<FormOptions>(() => (!auth || auth === rawOptions.auth ? rawOptions : { ...rawOptions, auth }), [rawOptions, auth]);
  const { onChange, onSubmit, onSubmitDone, onError, onCustomEvent, onFormReady, onNextPage, onPrevPage } = props;
  const schema = props.schema ?? props.form ?? EMPTY_SCHEMA;
  const initialData = props.data ?? props.submission?.data;

  // One engine per schema, mode and registry: derived state, recreated during render when they change.
  const [built, setBuilt] = useState(() => ({ schema, mode, registry, engine: makeEngine(schema, mode, registry, options, initialData) }));
  let current = built;
  if (built.schema !== schema || built.mode !== mode || built.registry !== registry) {
    current = { schema, mode, registry, engine: makeEngine(schema, mode, registry, options, initialData) };
    setBuilt(current);
  }
  const engine = current.engine;
  // Components that load on demand start loading as soon as the form knows it uses them.
  useMemo(() => {
    const types = typesIn(schema);
    void preloadComponents(registry, types).catch(() => undefined);
    // A rich text field: fetch the editor while the form renders.
    if (types.has('textarea') && /"(editor"\s*:\s*"(quill|ckeditor|tiptap)|wysiwyg")/.test(JSON.stringify(schema))) void preloadRichText().catch(() => undefined);
  }, [registry, schema]);

  // Latest callbacks and options, read only from event handlers and effects.
  const handlers = useRef<Handlers>({});
  const optionsRef = useRef(options);
  useEffect(() => {
    handlers.current = { onChange, onSubmit, onSubmitDone, onError, onCustomEvent, onFormReady, onNextPage, onPrevPage };
    optionsRef.current = options;
  });

  // A new data / submission prop after mount replaces the submission (Form.io setSubmission).
  const loaded = useRef(initialData);
  // Every data object onChange handed out. Passed back as a prop (a "controlled" form) it is
  // already loaded, or older than what is loaded (a field changed again in the same commit, e.g. a
  // Pick List clearing itself): reloading it would loop, or undo that later change.
  const emitted = useRef(new WeakSet<object>());
  useEffect(() => {
    if (initialData && initialData !== loaded.current) {
      loaded.current = initialData;
      // A copy with the same values (a host merging onChange data into its own object) is already
      // loaded too: reloading it would emit a change, the host would copy again, and so on.
      if (!emitted.current.has(initialData) && initialData !== engine.getData() && !sameValues(initialData, engine.getData())) engine.setSubmission({ data: initialData });
    }
  }, [engine, initialData]);

  const translator = useMemo(() => createTranslator(options.language ?? 'en', options.i18n ?? {}), [options.language, options.i18n]);
  const [summary, setSummary] = useState<FormError[] | null>(null);
  // Form-wide switches (FORM_FEATURES): app options.features.form, form.formx.features.form.
  const summaryF = useEngineFormFeature(engine, 'errorSummary');
  const fieldErrF = useEngineFormFeature(engine, 'fieldErrors');
  const errorStyle: 'compact' | 'inline' = !fieldErrF.enabled || fieldErrF.options.style === 'inline' ? 'inline' : 'compact';
  const navF = useEngineFormFeature(engine, 'wizardNav');
  const submitF = useEngineFormFeature(engine, 'submit');
  const toastsF = useEngineFormFeature(engine, 'toasts');
  const draftF = useEngineFormFeature(engine, 'draft');
  const extrasOn = draftF.enabled || toastsF.enabled;
  // Set by <FormExtras> once loaded: what it does after a submit (clear the draft, show a toast).
  const extras = useRef<ExtrasApi | null>(null);
  const onExtrasReady = useCallback((api: ExtrasApi | null) => {
    extras.current = api;
  }, []);
  const [page, setPage] = useState(0);
  // Edit grids with an open row. A ref, not state: it only gates submit.
  const openRows = useRef<Set<string>>(new Set());

  useEffect(
    () =>
      engine.on('change', (evt) => {
        const e = evt as { data: Record<string, unknown>; changed: string[]; source: string };
        if (e.data && typeof e.data === 'object') emitted.current.add(e.data);
        const onChange = handlers.current.onChange;
        if (!onChange) return;
        // isValid validates the whole form; compute it only if the handler reads it.
        let valid: boolean | undefined;
        const meta = {
          changedPaths: e.changed,
          source: e.source,
          get isValid() {
            valid ??= engine.checkValidity();
            return valid;
          },
        };
        onChange(e.data, meta);
      }),
    [engine],
  );
  useEffect(() => engine.on('customEvent', (e) => handlers.current.onCustomEvent?.(e as { type: unknown; component: unknown; data: unknown })), [engine]);

  // Bringing a field into view: containers (tabs, collapsed panels) register revealers.
  const revealers = useRef(new Set<(target: Node) => void>());
  const formRef = useRef<HTMLFormElement>(null);
  const revealPath = useCallback(
    (path: string) => {
      const node = engine.getNode(path);
      // Synchronous, so the field exists and is visible when the caller focuses it next.
      if (node) flushSync(() => revealers.current.forEach((fn) => fn(node)));
    },
    [engine],
  );
  /** After a failed submit / page check: open and focus the first field with an error. */
  const focusFirstError = useCallback(
    (errors: FormError[]) => {
      const path = errors.find((e) => e.context.path)?.context.path;
      if (path) focusField(path, revealPath, formRef.current);
    },
    [revealPath],
  );

  /** Submit and draft save; stable per engine so the context does not change on every render. */
  const submitWith = useCallback(
    async (state: 'draft' | 'submitted'): Promise<Submission | undefined> => {
      if (openRows.current.size > 0) {
        setSummary([unsavedRowsError(translator)]);
        return undefined;
      }
      const result = engine.submit();
      if (!result.valid && state !== 'draft') {
        extras.current?.invalid();
        setSummary(result.errors);
        focusFirstError(result.errors);
        engine.emit('error', result.errors);
        handlers.current.onError?.(result.errors);
        return undefined;
      }
      setSummary(null);
      const submission: Submission = { ...result.submission, state };
      try {
        await callHook(optionsRef.current.hooks?.customValidation, submission);
        await callHook(optionsRef.current.hooks?.beforeSubmit, submission);
        engine.emit('submit', submission);
        await handlers.current.onSubmit?.(submission);
        engine.emit('submitDone', submission);
        handlers.current.onSubmitDone?.(submission);
        extras.current?.submitted(state);
        return submission;
      } catch (err) {
        // Server validation errors map onto fields (spec section 7, step 10).
        const list = (err as { errors?: Array<{ path: string; message: string }> })?.errors;
        if (Array.isArray(list)) engine.setServerErrors(list);
        engine.emit('submitError', err);
        extras.current?.failed(err);
        throw err;
      }
    },
    [engine, translator, focusFirstError],
  );

  // Submit: pending state for the submit buttons and a double-submit lock (React 18 and 19).
  const [pending] = useState(createSubmitPending);
  const onFormSubmit = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (pending.get()) return;
      pending.set(true);
      // Errors are already reported (summary, onError, submitError event).
      submitWith('submitted')
        .catch(() => undefined)
        .finally(() => {
          pending.set(false);
        });
    },
    [submitWith, pending],
  );

  // Custom CSS is scoped to this form instance (see scopeCss).
  const cssScope = cssScopeClass(useId());
  const formCss = (schema.formx as { css?: unknown } | undefined)?.css;
  // Form theme (formx.theme): design tokens on the form root.
  const themeVars = useMemo(() => themeStyle((schema.formx as { theme?: FormTheme } | undefined)?.theme), [schema]);
  const scopedFormCss = useMemo(() => (typeof formCss === 'string' && formCss.trim() ? scopeCss(formCss, { scope: `.${cssScope}` }).css : ''), [formCss, cssScope]);

  const ctx: FormContextValue = useMemo(
    () => ({
      engine,
      mode,
      options,
      translator,
      registry,
      openRows: {
        add: (id: string) => void openRows.current.add(id),
        remove: (id: string) => void openRows.current.delete(id),
      },
      emit: (event: string, payload?: unknown) => engine.emit(event, payload),
      submit: async (opts?: { state?: 'draft' | 'submitted' }) => {
        await submitWith(opts?.state ?? 'submitted');
      },
      reset: () => engine.setSubmission({ data: loaded.current ?? {} }),
      cssScope,
      errorStyle,
      showErrors: () => {
        const e = engine.validate();
        setSummary(e.length ? e : null);
        focusFirstError(e);
        return e;
      },
      reveal: {
        add: (fn: (target: Node) => void) => {
          revealers.current.add(fn);
          return () => void revealers.current.delete(fn);
        },
        show: revealPath,
      },
    }),
    [engine, mode, options, translator, registry, submitWith, cssScope, errorStyle, revealPath, focusFirstError],
  );

  // Wizard pages: subscribe only for wizard forms, and re-render only when the page set changes.
  const isWizard = schema.display === 'wizard';
  const subscribeWizard = useCallback((cb: () => void) => (isWizard ? engine.subscribe(cb) : () => undefined), [engine, isWizard]);
  const getWizardKey = useCallback(() => (isWizard ? wizardKey(engine) : ''), [engine, isWizard]);
  const pagesKey = useSyncExternalStore(subscribeWizard, getWizardKey, getWizardKey);
  const pages = useMemo(() => (isWizard && pagesKey !== null ? wizardPages(engine) : []), [isWizard, engine, pagesKey]);
  const currentPage = Math.min(page, Math.max(pages.length - 1, 0));

  const handle: FormHandle = useMemo(() => {
    const goNext = async (): Promise<boolean> => {
      const target = pages[currentPage];
      if (!target) return false;
      const errors = validatePage(engine, target);
      if (errors.length) {
        setSummary(errors);
        focusFirstError(errors);
        return false;
      }
      try {
        await callHook(optionsRef.current.hooks?.beforeNext, target);
      } catch {
        return false;
      }
      setSummary(null);
      const next = Math.min(currentPage + 1, pages.length - 1);
      setPage(next);
      engine.emit('nextPage', { page: next });
      handlers.current.onNextPage?.(next);
      return true;
    };
    const goPrev = () => {
      const prev = Math.max(currentPage - 1, 0);
      setPage(prev);
      engine.emit('prevPage', { page: prev });
      handlers.current.onPrevPage?.(prev);
    };
    return {
      engine,
      form: schema,
      get submission() {
        return { data: engine.getData() };
      },
      setSubmission: async (s) => engine.setSubmission(s),
      submit: () => submitWith('submitted'),
      checkValidity: () => engine.checkValidity(),
      showErrors: () => {
        const e = engine.validate();
        setSummary(e.length ? e : null);
        focusFirstError(e);
        return e;
      },
      setServerErrors: (e) => engine.setServerErrors(e),
      getComponent(p) {
        const node = engine.getNode(p);
        if (!node) return undefined;
        return {
          getValue: () => engine.getValue(node.pathStr),
          setValue: (v: unknown) => engine.setValue(node.pathStr, v, { userEdit: false }),
          get visible() {
            return engine.isVisible(node.id);
          },
          get component() {
            return engine.getField(node.id)?.schema;
          },
        };
      },
      on: (e, h) => engine.on(e, h),
      emit: (e, p) => engine.emit(e, p),
      batch: (fn) => engine.batch(fn),
      page: currentPage,
      pages: pages.map((p) => p.title),
      setPage: (i) => {
        setPage(i);
        engine.emit('wizardPageSelected', { page: i });
      },
      nextPage: goNext,
      prevPage: goPrev,
      resetValue: () => engine.setSubmission({ data: {} }),
    };
  }, [engine, schema, submitWith, pages, currentPage, focusFirstError]);
  useImperativeHandle(ref, () => handle, [handle]);

  // Ready fires once per engine, also under StrictMode's double effect run (spec section 7, rule 5).
  const readyFor = useRef<FormEngine | null>(null);
  useEffect(() => {
    if (readyFor.current === engine) return;
    readyFor.current = engine;
    engine.emit('initialized');
    handlers.current.onFormReady?.(handle);
  }, [engine, handle]);

  // The component tree object only changes when rows are added, removed or moved, so this
  // re-renders the form for structural changes, never for ordinary value changes.
  const tree = useSyncExternalStore(engine.subscribe, engine.getTree, engine.getTree);
  const showSummary = !!summary && summary.length > 0 && !options.noAlerts && summaryF.enabled;
  const buttons = options.buttonSettings ?? {};
  const showPrev = buttons.showPrevious !== false && navF.enabled && navF.options.previous !== false;
  const showNext = buttons.showNext !== false && navF.enabled && navF.options.next !== false;
  // Submit can be switched off, or held until a rule holds / the form is valid.
  const untilValid = submitF.options.untilValid === true;
  const getValid = useCallback(() => (untilValid ? engine.checkValidity() : true), [engine, untilValid]);
  const valid = useSyncExternalStore(untilValid ? engine.subscribe : noSubscription, getValid, getValid);
  const canSubmit = submitF.enabled && valid;

  return (
    <FormContext.Provider value={ctx}>
      <SubmitPendingContext.Provider value={pending}>
        <HoistedStyle id="formx" css={FORMX_FORMS_CSS} />
        <form ref={formRef} className={`vf-form formio-form ${cssScope}${className ? ` ${className}` : ''}`} style={themeVars} onSubmit={onFormSubmit} noValidate data-mode={mode}>
          {scopedFormCss && <style>{scopedFormCss}</style>}
          {extrasOn && (
            <Suspense fallback={null}>
              {(() => {
                const Extras = LoadedExtras ?? LazyExtras;
                return <Extras engine={engine} schema={schema} mode={mode} hasData={!!initialData} draftF={draftF} toastsF={toastsF} t={translator.t} onReady={onExtrasReady} />;
              })()}
            </Suspense>
          )}
          {showSummary && <ErrorSummary errors={summary} title={translator.t('errorListHotkey')} reveal={ctx.reveal.show} t={translator.t} />}
          {isWizard ? (
            <>
              <nav className="vf-wizard-steps" aria-label="Steps">
                <ol>
                  {pages.map((p, i) => (
                    <li key={p.key} aria-current={i === currentPage ? 'step' : undefined} className={i === currentPage ? 'active' : undefined}>
                      {p.title}
                    </li>
                  ))}
                </ol>
              </nav>
              {pages[currentPage] && <Children nodes={[pages[currentPage]!.node]} />}
              <div className="vf-wizard-nav">
                {currentPage > 0 && showPrev && (
                  <button type="button" className="vf-btn btn btn-secondary" onClick={handle.prevPage}>
                    {translator.t('previous')}
                  </button>
                )}
                {currentPage < pages.length - 1 && showNext && (
                  <button type="button" className="vf-btn btn btn-primary" onClick={() => void handle.nextPage()}>
                    {translator.t('next')}
                  </button>
                )}
                {currentPage === pages.length - 1 && buttons.showSubmit !== false && mode !== 'view' && (
                  <button type="submit" className="vf-btn btn btn-primary" disabled={!canSubmit}>
                    {translator.t('submit')}
                  </button>
                )}
              </div>
            </>
          ) : (
            // Long forms build sections after the first few in the background (lazyMount: false: all
            // at once). With an error summary shown, every field it links to must exist.
            <Children nodes={tree.root} parent={null} slot="root" deferAfter={options.lazyMount === false || showSummary ? undefined : 3} />
          )}
        </form>
      </SubmitPendingContext.Provider>
    </FormContext.Provider>
  );
}

/** Brings a field into view (its tab / panel first) and focuses its first control. */
function focusField(path: string, reveal: (path: string) => void, root: ParentNode | null) {
  reveal(path);
  // Inside a quoted attribute value only " and \ need escaping (and CSS.escape is missing in some test DOMs).
  const field = (root ?? document).querySelector<HTMLElement>(`[data-path="${path.replace(/["\\]/g, '\\$&')}"]`);
  const target = field?.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea, [contenteditable="true"], [role="combobox"], [tabindex]:not([tabindex="-1"])');
  if (!target) return;
  target.focus({ preventScroll: true });
  field?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
}

/**
 * After a failed submit: a bar (sticky at the top of the form) saying how many fields need
 * attention, with Previous / Next to step through them and the full list on demand. The first
 * field with an error is focused, so its message shows at once (WCAG 2.2: errors identified and
 * linked to their fields).
 */
function ErrorSummary({ errors, title, reveal, t }: { errors: FormError[]; title: string; reveal: (path: string) => void; t: Translator['t'] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  // The position resets when a new set of errors arrives (a new failed submit).
  const [pos, setPos] = useState({ errors, at: 0 });
  const at = pos.errors === errors ? pos.at : 0;
  // One stop per field (a field can fail several rules), in form order; form-level errors have no field.
  const paths = [...new Set(errors.map((e) => e.context.path).filter(Boolean))];
  const n = paths.length || errors.length;
  const go = (i: number) => {
    if (!paths.length) return;
    const next = (i + paths.length) % paths.length;
    setPos({ errors, at: next });
    focusField(paths[next]!, reveal, ref.current?.closest('form') ?? null);
  };
  const listId = useId();
  return (
    <div ref={ref} className="vf-alert vf-issues alert alert-danger" role="alert">
      <div className="vf-issues-bar">
        <span className="vf-issues-icon" aria-hidden="true">
          <IconAlert />
        </span>
        <span className="vf-issues-text">
          <b>{n === 1 ? t('issuesOne') : t('issuesMany', { count: n })}</b>
          <span className="vf-issues-hint">{title}</span>
        </span>
        {paths.length > 1 && (
          <span className="vf-issues-nav">
            <button type="button" className="vf-issues-btn" aria-label={t('previousIssue')} title={t('previousIssue')} onClick={() => go(at - 1)}>
              <IconChevronLeft />
            </button>
            <span className="vf-issues-pos" aria-live="polite">
              {at + 1} / {paths.length}
            </span>
            <button type="button" className="vf-issues-btn" aria-label={t('nextIssue')} title={t('nextIssue')} onClick={() => go(at + 1)}>
              <IconChevronRight />
            </button>
          </span>
        )}
        <button type="button" className="vf-issues-toggle" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)}>
          {open ? t('hideIssues') : t('showAllIssues')}
        </button>
      </div>
      <ul id={listId} hidden={!open}>
        {errors.map((e, i) => (
          <li key={i}>
            {e.context.path ? (
              <a
                href={`#${e.context.path}`}
                onClick={(ev) => {
                  ev.preventDefault();
                  go(paths.indexOf(e.context.path));
                }}
              >
                {e.message}
              </a>
            ) : (
              e.message
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Whether two data objects hold the same values (top level by identity, the way the engine shares unchanged parts). */
function sameValues(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && Object.is(a[k], b[k]));
}
