import type { Config } from 'dompurify';

/**
 * HTML sanitising for content, htmlelement, interpolated labels and templates
 * (spec section 17, rule 6). Form.io's `sanitize` / `sanitizeConfig` options keep
 * working: sanitize: false turns it off (the IntelliCreator app sets that today).
 *
 * DOMPurify loads on demand: <Form> waits for it when the schema has HTML (loadSanitizer);
 * HTML that turns up later prints once it has loaded (subscribeSanitizer).
 */
export interface SanitizeOptions {
  sanitize?: boolean;
  sanitizeConfig?: {
    addTags?: string[];
    addAttr?: string[];
    allowedTags?: string[];
    allowedAttrs?: string[];
    allowedUriRegex?: string;
  };
}

type Purifier = { sanitize: (html: string, config: Config) => unknown };
let purifier: Purifier | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function sanitizerReady(): boolean {
  return !!purifier;
}

export function subscribeSanitizer(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Loads DOMPurify (once). */
export function loadSanitizer(): Promise<void> {
  if (purifier) return Promise.resolve();
  loading ??= import('dompurify').then(
    (m) => {
      purifier = (m.default ?? m) as unknown as Purifier;
      listeners.forEach((fn) => fn());
    },
    (err: unknown) => {
      loading = null;
      throw err;
    },
  );
  return loading;
}

/** Whether a schema (or text) has markup that the sanitiser has to clean. */
export function hasMarkup(value: unknown): boolean {
  try {
    return /<[a-zA-Z!/]/.test(typeof value === 'string' ? value : JSON.stringify(value) ?? '');
  } catch {
    return true;
  }
}

const escapeText = (html: string) => html.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);

/**
 * Clean HTML. Until DOMPurify has loaded, markup returns '' (and the load starts): callers
 * subscribe and render again. Text without tags needs no sanitiser.
 */
export function sanitizeHtml(html: string, options: SanitizeOptions = {}): string {
  if (options.sanitize === false || typeof html !== 'string') return html;
  // DOMPurify needs a DOM; on the server return text-escaped HTML instead of raw markup.
  if (typeof window === 'undefined') return escapeText(html);
  // Without a "<" followed by a tag start no element can be created: already safe.
  if (!hasMarkup(html)) return html;
  if (!purifier) {
    void loadSanitizer().catch(() => undefined);
    return '';
  }
  const cfg = options.sanitizeConfig ?? {};
  const config: Config = {
    // Inline SVG icons are common in templates; DOMPurify cleans SVG as strictly as HTML.
    USE_PROFILES: { html: true, svg: true },
    ...(cfg.addTags ? { ADD_TAGS: cfg.addTags } : {}),
    ...(cfg.addAttr ? { ADD_ATTR: cfg.addAttr } : {}),
    ...(cfg.allowedTags ? { ALLOWED_TAGS: cfg.allowedTags } : {}),
    ...(cfg.allowedAttrs ? { ALLOWED_ATTR: cfg.allowedAttrs } : {}),
    ...(cfg.allowedUriRegex ? { ALLOWED_URI_REGEXP: new RegExp(cfg.allowedUriRegex) } : {}),
  };
  return purifier.sanitize(html, config) as string;
}
