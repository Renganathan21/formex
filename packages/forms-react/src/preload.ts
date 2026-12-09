/**
 * Code a schema feature needs before the form renders (beyond component types): <Form> asks each
 * registered preload whether the schema needs it and waits for those that do. Keeps rarely used
 * features out of the up-front bundle without loading states in the form.
 */
export interface SchemaPreload {
  /** Whether the schema (as JSON text, and the component types it uses) needs this code. */
  needed(json: string, types: ReadonlySet<string>): boolean;
  ready(): boolean;
  load(): Promise<unknown>;
}

const preloads: SchemaPreload[] = [];

export function registerSchemaPreload(p: SchemaPreload): void {
  preloads.push(p);
}

/** The preloads a schema needs that have not loaded yet. */
export function pendingPreloads(json: string, types: ReadonlySet<string>): SchemaPreload[] {
  return preloads.filter((p) => !p.ready() && p.needed(json, types));
}

/** A module loaded once, on demand. */
export function onDemand<T>(load: () => Promise<T>): { get: () => T | null; load: () => Promise<T> } {
  let value: T | null = null;
  let pending: Promise<T> | null = null;
  return {
    get: () => value,
    load: () =>
      (pending ??= load().then(
        (v) => (value = v),
        (err: unknown) => {
          pending = null;
          throw err;
        },
      )),
  };
}

/** Loads every registered feature now (an app at idle time, or tests before rendering). */
export function preloadSchemaFeatures(): Promise<void> {
  return Promise.all(preloads.map((p) => p.load())).then(() => undefined);
}
