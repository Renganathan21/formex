import { useEffect, useRef, useState } from 'react';
import { authHeaders, defineComponent, Field, HoistedStyle, IconCheck, IconClose, IconCopy, IconExternal, useField, useFormContext, useFormMode, type ComponentRenderProps } from '@formx/forms-react';
import { safeOpen, Spinner, useProviders } from './shared.js';
import { INTELICREATOR_CSS } from './styles.js';

/** What the document API returns and the field stores (at least `sharePointUrl` once generated). */
export interface DocumentLink {
  sharePointUrl?: string;
  [key: string]: unknown;
}

const linkOf = (v: unknown): DocumentLink | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as DocumentLink) : null);

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const t = document.createElement('textarea');
    t.value = text;
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok;
  } catch {
    return false;
  }
}

function UrlOpener({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const ctx = useFormContext();
  const providers = useProviders();
  const readOnly = useFormMode() === 'view' || state.disabled || !!ctx.options.readOnly;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const url = linkOf(state.value)?.sharePointUrl;
  const schema = state.schema;

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const onCopy = async () => {
    if (copy !== 'idle' || !url) return;
    setCopy('loading');
    setCopy((await copyText(url)) ? 'success' : 'error');
    timer.current = setTimeout(() => {
      setCopy('idle');
      timer.current = null;
    }, 2500);
  };

  // Same request as the class version: POST { data, documentType, templateName, sourceKey } to apiUrl.
  const generate = async () => {
    const apiUrl = String(schema.apiUrl ?? '');
    if (!apiUrl) return;
    setBusy(true);
    setFailed(false);
    try {
      const payload = { data: ctx.engine.getData(), documentType: schema.documentType, templateName: schema.templateName, sourceKey: schema.key };
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders(ctx.options.auth, apiUrl)) },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(String(res.status));
      const result: unknown = await res.json();
      const link = linkOf(result);
      if (link) field.setValue(link);
      if (link?.sharePointUrl) safeOpen(link.sharePointUrl, providers);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Field node={node} state={state}>
      {({ inputId }) => (
        <div id={inputId} className="vic-link">
          <HoistedStyle id="formx-intelicreator" css={INTELICREATOR_CSS} />
          <div className="vic-link-head">
            <span className="vic-link-title">Document link</span>
            <span className={`vic-link-status${url ? ' vic-ready' : ''}`}>{url ? 'Ready' : 'Not generated'}</span>
          </div>
          <div className="vic-link-body">
            {url ? (
              <>
                <a className="vic-link-url" href={url} title={url} target="_blank" rel="noopener noreferrer" onClick={(e) => (e.preventDefault(), safeOpen(url, providers))}>
                  {url}
                </a>
                <button type="button" className="vic-icon-btn" aria-label="Open document" title="Open" onClick={() => safeOpen(url, providers)}>
                  <IconExternal />
                </button>
                <button type="button" className="vic-icon-btn" aria-label={copy === 'success' ? 'Copied' : copy === 'error' ? 'Copy failed' : 'Copy link'} title="Copy" disabled={copy === 'loading'} onClick={() => void onCopy()}>
                  {copy === 'loading' ? <Spinner /> : copy === 'success' ? <IconCheck /> : copy === 'error' ? <IconClose /> : <IconCopy />}
                </button>
                <span className="vf-sr-only" aria-live="polite">
                  {copy === 'success' ? 'Link copied' : copy === 'error' ? 'Could not copy the link' : ''}
                </span>
              </>
            ) : (
              <>
                <span className="vic-muted">No document generated yet</span>
                {!readOnly && (
                  <button type="button" className="vf-btn btn btn-primary btn-sm" disabled={busy || !schema.apiUrl} aria-busy={busy || undefined} onClick={() => void generate()}>
                    {busy ? 'Generating…' : 'Generate'}
                  </button>
                )}
              </>
            )}
          </div>
          {failed && (
            <p className="vic-error" role="alert">
              The document could not be generated. Please try again.
            </p>
          )}
        </div>
      )}
    </Field>
  );
}

/** "UrlOpenerComponent" (SharePoint Opener): generates a document through an API and keeps its link. */
export const urlOpenerComponent = defineComponent({
  type: 'UrlOpenerComponent',
  kind: 'input',
  schema: { input: true, label: 'SharePoint Opener', tableView: false, apiUrl: '', documentType: '', templateName: '' },
  emptyValue: () => null,
  // The class version kept only objects; anything else leaves the stored link alone.
  normalize: (v) => linkOf(v),
  toString: (v) => linkOf(v)?.sharePointUrl ?? '',
  render: UrlOpener,
  builder: { title: 'SharePoint opener', group: 'custom', icon: '🔗', weight: 23, description: 'Generates a document and keeps its link' },
  editForm: {
    add: {
      data: [
        { type: 'textfield', key: 'apiUrl', label: 'API endpoint', input: true, placeholder: 'https://api.yourdomain.com/get-sharepoint-link' },
        { type: 'textfield', key: 'documentType', label: 'Document type', input: true },
        { type: 'textfield', key: 'templateName', label: 'Template name', input: true },
        {
          type: 'datagrid',
          key: 'params',
          label: 'API parameters',
          input: true,
          addAnother: 'Add parameter',
          components: [
            { type: 'textfield', key: 'key', label: 'API parameter name', input: true, placeholder: 'policyId' },
            { type: 'textfield', key: 'value', label: 'Form data key', input: true, placeholder: 'policyId' },
          ],
        },
      ],
    },
    hide: ['validation'],
  },
});
