import { useMemo } from 'react';
import { extractStyles, scopeCss } from '@formx/forms-core';

/** The placeholder scope shown in the builder; each rendered form gets its own. */
const PREVIEW_SCOPE = '.formx-scope-form';

function Notes({ notes }: { notes: string[] }) {
  if (!notes.length) return null;
  return (
    <ul className="vb-css-notes" role="status">
      {notes.map((n, i) => (
        <li key={i}>{n}</li>
      ))}
    </ul>
  );
}

/** Under an HTML / Content editor: says that a <style> block there is scoped to the form. */
export function CssScopeNote({ html }: { html: string }) {
  const info = useMemo(() => {
    const parts = extractStyles(html);
    if (!parts.css && !parts.notes.length) return null;
    return { notes: [...parts.notes, ...(parts.css ? scopeCss(parts.css, { scope: PREVIEW_SCOPE }).notes : [])], hasCss: !!parts.css };
  }, [html]);
  if (!info) return null;
  return (
    <div className="vb-css-info">
      {info.hasCss && (
        <p>
          The <code>&lt;style&gt;</code> here applies <b>only inside this form</b>. Each selector is placed under the form's own class (<code>.formx-scope-…</code>), so it cannot change the page around the form. <code>body</code> and <code>:root</code> mean the form itself.
        </p>
      )}
      <Notes notes={info.notes} />
    </div>
  );
}

/**
 * Form settings → Custom CSS: the form's own stylesheet (form.formx.css), scoped to the form when
 * it renders. Lists the custom classes the form's components use, to start a rule with one click.
 */
export function CustomCssEditor({ value, onChange, classes }: { value: string; onChange: (v: string) => void; classes: string[] }) {
  const result = useMemo(() => (value.trim() ? scopeCss(value, { scope: PREVIEW_SCOPE }) : null), [value]);
  const used = classes.filter((c) => !new RegExp(`\\.${c.replace(/[^\w-]/g, '')}(?![\\w-])`).test(value));
  return (
    <section className="vb-css-editor" aria-label="Custom CSS">
      <div className="vb-css-info">
        <p>
          CSS for this form only. Every selector is placed under the form's own class (<code>.formx-scope-…</code>), so <code>.btn</code> or <code>h3</code> here styles this form and nothing else on the page. <code>body</code> and <code>:root</code> mean the form itself, and <code>@import</code> is not allowed.
        </p>
      </div>
      <textarea
        className="vb-input vb-mono vb-code vb-css-text"
        rows={10}
        spellCheck={false}
        aria-label="Custom CSS"
        placeholder={'.panel-first .card-header {\n  background: #f4f7fb;\n}'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {used.length > 0 && (
        <div className="vb-css-classes">
          <span className="vb-muted">Classes in this form:</span>
          {used.map((c) => (
            <button key={c} type="button" className="vb-chip" title={`Add a rule for .${c}`} onClick={() => onChange(`${value}${value && !value.endsWith('\n') ? '\n' : ''}.${c} {\n  \n}\n`)}>
              .{c}
            </button>
          ))}
        </div>
      )}
      {result && (
        <>
          <Notes notes={result.notes} />
          <details className="vb-css-out">
            <summary>How it is applied</summary>
            <pre className="vb-pre">{result.css}</pre>
          </details>
        </>
      )}
    </section>
  );
}
