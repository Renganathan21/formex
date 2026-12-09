/**
 * lodash (`_`) and moment for schema code: Form.io calculations, conditions and templates use
 * them, so they stay available, but they are only downloaded when a schema uses them.
 *
 *   provideFormLibs({ _: lodash, moment })   the app already has them: nothing is downloaded
 *   await loadFormLibs(libsNeeded(schema))   otherwise, before the engine evaluates the schema
 *
 * <Form> does this on its own (it waits for them before the first render). Code that calls
 * createFormEngine() directly awaits loadFormLibs() first.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface FormLibs {
  _?: any;
  moment?: any;
}
export interface LibsNeeded {
  lodash: boolean;
  moment: boolean;
}

const libs: FormLibs = {};
const listeners = new Set<() => void>();
let lodashLoad: Promise<void> | null = null;
let momentLoad: Promise<void> | null = null;

const notify = () => listeners.forEach((fn) => fn());

/** The loaded libraries (empty until provided or loaded). */
export function formLibs(): Readonly<FormLibs> {
  return libs;
}

/** Hands the app's own copies to the forms: nothing is downloaded then. */
export function provideFormLibs(given: FormLibs): void {
  if (given._) libs._ = given._;
  if (given.moment) libs.moment = given.moment;
  notify();
}

/** Called when a library finishes loading. */
export function subscribeFormLibs(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const LODASH_USE = /(^|[^\w$.])_\s*(\.|\(|\[)|"_[a-zA-Z]\w*"\s*:/;
const MOMENT_USE = /(^|[^\w$])moment\b/;

/** Which libraries a schema's code uses. A false alarm only costs a download. */
export function libsNeeded(schema: unknown): LibsNeeded {
  let text: string;
  try {
    text = typeof schema === 'string' ? schema : JSON.stringify(schema) ?? '';
  } catch {
    return { lodash: true, moment: true };
  }
  return { lodash: LODASH_USE.test(text), moment: MOMENT_USE.test(text) };
}

/** True when everything the schema needs is there. */
export function formLibsReady(needed: LibsNeeded): boolean {
  return (!needed.lodash || !!libs._) && (!needed.moment || !!libs.moment);
}

const unwrap = (m: any) => (m && m.default ? m.default : m);

/** Loads what is needed (both when called without an argument). Safe to call many times. */
export function loadFormLibs(needed: LibsNeeded = { lodash: true, moment: true }): Promise<void> {
  const jobs: Promise<void>[] = [];
  if (needed.lodash && !libs._) {
    lodashLoad ??= import('lodash').then((m) => {
      libs._ ??= unwrap(m);
      notify();
    }, (err: unknown) => {
      lodashLoad = null;
      throw err;
    });
    jobs.push(lodashLoad);
  }
  if (needed.moment && !libs.moment) {
    momentLoad ??= import('moment').then((m) => {
      libs.moment ??= unwrap(m);
      notify();
    }, (err: unknown) => {
      momentLoad = null;
      throw err;
    });
    jobs.push(momentLoad);
  }
  return Promise.all(jobs).then(() => undefined);
}
