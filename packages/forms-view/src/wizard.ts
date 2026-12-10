import type { FormEngine, FormError, Node } from '@formx/forms-core';

/**
 * Wizard state (spec section 7, Root form API: nextPage, prevPage, setPage, pages, page).
 * Pages are the top-level panels of a display: "wizard" form; a page whose conditional
 * hides it is skipped. Framework-free so any form view can drive it.
 */
export interface WizardPage {
  index: number;
  key: string;
  title: string;
  node: Node;
}

export function wizardPages(engine: FormEngine): WizardPage[] {
  return engine
    .getTree()
    .root.filter((n) => n.type === 'panel' && engine.isVisible(n.fullPath))
    .map((node, index) => ({ index, key: node.key, title: String(node.schema.title ?? node.schema.label ?? node.key), node }));
}

/** Whether `node` sits on (or is) the given page. */
export function isOnPage(node: Node, page: WizardPage): boolean {
  for (let n: Node | undefined = node; n; n = n.parent) if (n === page.node || n.id === page.node.id) return true;
  return false;
}

/**
 * Validates only the fields of one page (Form.io beforeNext behaviour). Returns that
 * page's errors; errors elsewhere are untouched.
 */
export function validatePage(engine: FormEngine, page: WizardPage): FormError[] {
  const all = engine.validate({ all: true, filter: (n) => isOnPage(n, page) });
  const onPage = new Set<string>();
  for (const n of engine.getTree().all) if (isOnPage(n, page) && n.pathStr) onPage.add(n.pathStr);
  return all.filter((e) => onPage.has(e.context.path) || [...onPage].some((p) => e.context.path.startsWith(`${p}[`) || e.context.path.startsWith(`${p}.`)));
}

export interface WizardController {
  pages(): WizardPage[];
  current(): number;
  /** Moves forward when the current page is valid; returns the page's errors otherwise. */
  next(): FormError[];
  prev(): void;
  setPage(index: number): void;
  isLast(): boolean;
}

export function createWizard(engine: FormEngine, onChange: (index: number) => void, hooks: { beforeNext?: (page: WizardPage) => boolean } = {}): WizardController {
  let index = 0;
  const clamp = (i: number) => Math.max(0, Math.min(i, wizardPages(engine).length - 1));
  return {
    pages: () => wizardPages(engine),
    current: () => clamp(index),
    next() {
      const pages = wizardPages(engine);
      const page = pages[clamp(index)];
      if (!page) return [];
      const errors = validatePage(engine, page);
      if (errors.length) return errors;
      if (hooks.beforeNext && hooks.beforeNext(page) === false) return [];
      index = clamp(index + 1);
      onChange(index);
      return [];
    },
    prev() {
      index = clamp(index - 1);
      onChange(index);
    },
    setPage(i) {
      index = clamp(i);
      onChange(index);
    },
    isLast: () => clamp(index) === wizardPages(engine).length - 1,
  };
}
