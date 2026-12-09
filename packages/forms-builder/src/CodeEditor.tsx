/**
 * Settings of a code block (formxCode / formxReact): the source, what data it may read and
 * write, the events it may send, where it runs, and its approval. The code is compiled and
 * hashed while you edit, so compile errors and the approval state show at once. Only approvers
 * (permissions.approveCode, org admins: Q12) see "Approve this version".
 */
import { useEffect, useState } from 'react';
import type { CodeBlockSchema, ComponentSchema } from '@formx/forms-core';
import type { TabContext } from './tabs.js';

export interface BuilderPermissions {
  /** Edit code blocks (their source, reads, writes). Default true. */
  editCode?: boolean;
  /** Approve a code block's current version so it runs outside preview. Default false. */
  approveCode?: boolean;
  /** Who is editing: recorded on an approval. */
  user?: string;
}

const list = (v: string) => v.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);

export function CodeEditor({ c: raw, set, ctx }: { c: ComponentSchema; set: (patch: Partial<ComponentSchema>) => void; ctx: TabContext }) {
  const c = raw as CodeBlockSchema;
  const perms = ctx.permissions ?? {};
  const readOnly = perms.editCode === false;
  const [check, setCheck] = useState<{ hash?: string; error?: string; busy?: boolean }>({ busy: true });
  const [propsText, setPropsText] = useState(() => JSON.stringify(c.props ?? {}, null, 2));
  const [propsError, setPropsError] = useState('');
  const [approving, setApproving] = useState(false);

  // Compile and hash once typing pauses: shows compile errors and whether this version is approved.
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      import('./code-compile.js')
        .then((m) => m.prepareCodeBlock(c))
        .then(
          (r) => live && setCheck({ hash: r.hash }),
          (err: unknown) => live && setCheck({ error: err instanceof Error ? err.message : String(err) }),
        );
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [c]);

  const approved = c.approval?.status === 'approved' && !!check.hash && c.approval.hash === check.hash;
  const stale = c.approval?.status === 'approved' && !!check.hash && c.approval.hash !== check.hash;
  const approve = async () => {
    setApproving(true);
    try {
      const m = await import('./code-compile.js');
      const next = await m.approveCodeBlock(c, perms.user ?? 'admin');
      set({ ...next } as Partial<ComponentSchema>);
    } catch (err) {
      setCheck({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      setApproving(false);
    }
  };

  const area = (label: string, field: 'html' | 'css' | 'js' | 'source', rows: number, hint?: string) => (
    <label className="vb-row">
      <span className="vb-row-label">{label}</span>
      <textarea className="vb-input vb-mono vb-code" rows={rows} spellCheck={false} readOnly={readOnly} value={String(c[field] ?? '')} onChange={(e) => set({ [field]: e.target.value } as Partial<ComponentSchema>)} aria-label={label} />
      {hint && <span className="vb-hint">{hint}</span>}
    </label>
  );
  const listField = (label: string, field: 'reads' | 'writes' | 'emits', placeholder: string, hint: string) => (
    <label className="vb-row">
      <span className="vb-row-label">{label}</span>
      <input key={(c[field] ?? []).join(',')} className="vb-input" readOnly={readOnly} placeholder={placeholder} defaultValue={(c[field] ?? []).join(', ')} onBlur={(e) => set({ [field]: list(e.target.value) } as Partial<ComponentSchema>)} aria-label={label} />
      {field !== 'emits' && !readOnly && (
        <input
          className="vb-input vb-mono vb-small"
          list={ctx.pathList}
          placeholder="Add a path: pick from the form's fields…"
          aria-label={`Add to ${label.toLowerCase()}`}
          onKeyDown={(e) => {
            const v = e.currentTarget.value.trim();
            if (e.key !== 'Enter' || !v) return;
            e.preventDefault();
            const path = v.startsWith('page.') || v.startsWith('data.') ? v : `data.${v}`;
            if (!(c[field] ?? []).includes(path)) set({ [field]: [...(c[field] ?? []), path] } as Partial<ComponentSchema>);
            e.currentTarget.value = '';
          }}
        />
      )}
      <span className="vb-hint">{hint}</span>
    </label>
  );

  return (
    <div className="vb-code-editor">
      {readOnly && <p className="vb-hint">You can look at this code but not change it (code editing is not allowed for you).</p>}
      {c.type === 'formxReact' ? (
        area('Component (JSX / TSX)', 'source', 12, 'A default export component. Props: your props, plus data, page, emit, setValue, call, navigate, toast. Imports: react, motion.')
      ) : (
        <>
          {area('HTML', 'html', 6, '{{ data.x }} templates; sanitised. Without a script it updates as the data changes.')}
          {area('JavaScript', 'js', 8, 'function mount(el, ctx) { … return () => cleanup; } — ctx: data, page, props, setValue, emit, call, navigate, toast, on("change", fn).')}
        </>
      )}
      {area('CSS', 'css', 5, 'Only affects this block.')}
      <label className="vb-row">
        <span className="vb-row-label">Props (JSON)</span>
        <textarea
          className="vb-input vb-mono vb-code"
          rows={4}
          spellCheck={false}
          readOnly={readOnly}
          value={propsText}
          aria-label="Props (JSON)"
          onChange={(e) => {
            setPropsText(e.target.value);
            try {
              const v = JSON.parse(e.target.value || '{}') as unknown;
              if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Props are an object: { "name": value }.');
              setPropsError('');
              set({ props: v as Record<string, unknown> } as Partial<ComponentSchema>);
            } catch (err) {
              setPropsError(err instanceof Error ? err.message : String(err));
            }
          }}
        />
        <span className="vb-hint">{propsError || '{ "amount": { "bind": "data.amount" }, "title": "{{ data.name }}" }'}</span>
      </label>
      {listField('Data it may read', 'reads', 'data.amount, page.payment', 'Nothing else reaches the block.')}
      {listField('Data it may change', 'writes', 'data.accepted', 'Other changes are refused and logged.')}
      {listField('Events it may send', 'emits', 'download, payment.completed', 'Other events are refused and logged.')}
      <label className="vb-row">
        <span className="vb-row-label">Runs</span>
        <select className="vb-input" disabled={readOnly} value={c.sandbox ?? 'iframe'} onChange={(e) => set({ sandbox: e.target.value } as Partial<ComponentSchema>)} aria-label="Runs">
          <option value="iframe">In a sandbox (recommended)</option>
          <option value="trusted">On the page (only if the app allows it)</option>
        </select>
      </label>
      <div className={`vb-approval vb-approval-${approved ? 'ok' : 'draft'}`} role="status">
        {check.busy ? (
          <span>Checking the code…</span>
        ) : check.error ? (
          <span className="vb-err-text">Does not compile: {check.error}</span>
        ) : approved ? (
          <span>
            ✓ Approved{c.approval?.by ? ` by ${c.approval.by}` : ''}
            {c.approval?.at ? ` on ${c.approval.at.slice(0, 10)}` : ''}. Runs everywhere.
          </span>
        ) : (
          <span>{stale ? 'Changed since it was approved: ' : 'Draft: '}runs only in the builder preview until an approver approves this version.</span>
        )}
        {perms.approveCode && !approved && !check.error && !check.busy && (
          <button type="button" className="vb-btn vb-small vb-primary" onClick={() => void approve()} disabled={approving}>
            {approving ? 'Approving…' : 'Approve this version'}
          </button>
        )}
      </div>
    </div>
  );
}
