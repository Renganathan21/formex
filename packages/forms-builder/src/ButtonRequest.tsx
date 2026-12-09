import { useState, useContext } from 'react';
import type { ComponentSchema } from '@formx/forms-core';
import { AuthContext, getPath, prepareRequest, sendRequest, type ButtonRequestSettings, type RequestConfig } from '@formx/forms-react';
import { RequestEditor } from './RequestEditor.js';
import type { TabContext } from './tabs.js';

/**
 * Settings of a button with action "API request": the call (method, URL, params, headers), the
 * fields to send, where the answer goes, a loading flag for the page, and the messages. Replaces
 * the custom-JavaScript "collect keys → fetch → merge → redraw" buttons with no code.
 */
/** Settings that name a data path: the path picker suggests the form's fields and page keys. */
const PATH_KEYS = new Set<string>(['into', 'loadingKey', 'errorKey']);

export function ButtonRequestSettingsEditor({ c, set, ctx }: { c: ComponentSchema; set: (patch: Partial<ComponentSchema>) => void; ctx: TabContext }) {
  const s = ((c.formx as { request?: ButtonRequestSettings } | undefined)?.request ?? {}) as ButtonRequestSettings;
  return <RequestSettingsEditor value={s} onChange={(next) => set({ formx: { ...((c.formx as Record<string, unknown> | undefined) ?? {}), request: next } as never })} ctx={ctx} />;
}

/** The request settings on their own: used by API request buttons, action steps and data sources. */
export function RequestSettingsEditor({ value: s, onChange, ctx, intro = true }: { value: ButtonRequestSettings; onChange: (next: ButtonRequestSettings) => void; ctx: TabContext; intro?: boolean }) {
  const update = (patch: { [K in keyof ButtonRequestSettings]?: ButtonRequestSettings[K] | undefined }) => {
    const next: Record<string, unknown> = { ...s, ...patch };
    for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === '') delete next[k];
    onChange(next as ButtonRequestSettings);
  };
  const auth = useContext(AuthContext);
  const [trial, setTrial] = useState<{ busy: boolean; status?: number; value?: unknown; error?: string }>({ busy: false });
  const tryIt = async () => {
    setTrial({ busy: true });
    try {
      if (!s.url) throw new Error('Set the URL first.');
      const data = ctx.engine?.getData() ?? {};
      const own = new Set([s.loadingKey, s.errorKey, s.into].filter(Boolean));
      const fields = s.send === 'all' ? Object.fromEntries(Object.entries(data).filter(([k]) => !own.has(k))) : Object.fromEntries((Array.isArray(s.send) ? s.send : []).map((k) => [k.split('.').pop()!, getPath(data, k)]));
      const cfg: RequestConfig = { url: s.url, method: s.method ?? 'POST', ...(s.params ? { params: s.params } : {}), ...(s.headers ? { headers: s.headers } : {}), ...(s.body ? { body: s.body } : {}) };
      const res = await sendRequest(prepareRequest(cfg, {}, (t) => ctx.engine?.interpolate(t, ctx.evalPath) ?? t, undefined, { body: fields }), undefined, auth);
      const value = s.resultPath ? getPath(res.raw, s.resultPath) : res.raw;
      setTrial({ busy: false, status: res.status, value, ...(res.ok ? {} : { error: `The server answered ${res.status}.` }) });
    } catch (e) {
      setTrial({ busy: false, error: e instanceof Error ? e.message : String(e) });
    }
  };
  /** "response: 8 items (planVal, insurer, totalPremium, …)". */
  const describe = (v: unknown): string[] => {
    const one = (k: string, x: unknown) => (Array.isArray(x) ? `${k}: ${x.length} item${x.length === 1 ? '' : 's'}${x[0] && typeof x[0] === 'object' ? ` (${Object.keys(x[0] as object).slice(0, 8).join(', ')})` : ''}` : x && typeof x === 'object' ? `${k}: ${Object.keys(x).slice(0, 8).join(', ')}` : `${k}: ${String(x)}`);
    if (s.into) return [one(s.into, v)];
    return v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v as object).map(([k, x]) => one(k, x)) : [one('answer', v)];
  };
  const keys = ctx.fields.filter((f) => f.ref.startsWith('data.')).map((f) => ({ key: f.ref.slice(5), label: f.label }));
  const sendAll = s.send === 'all';
  const sent = Array.isArray(s.send) ? s.send : [];
  const req: RequestConfig = { url: s.url ?? '', method: s.method ?? 'POST', ...(s.params ? { params: s.params } : {}), ...(s.headers ? { headers: s.headers } : {}), ...(s.body ? { body: s.body } : {}) };
  const row = (label: string, key: keyof ButtonRequestSettings, hint: string, placeholder = '') => (
    <label className="vb-row">
      <span className="vb-row-label">{label}</span>
      <input className="vb-input vb-mono" value={String(s[key] ?? '')} placeholder={placeholder} onChange={(e) => update({ [key]: e.target.value })} list={PATH_KEYS.has(key) ? ctx.pathList : undefined} />
      <span className="vb-hint">{hint}</span>
    </label>
  );
  return (
    <div className="vb-btnreq">
      {intro && <p className="vb-hint">Calls an API when the button is pressed, with the app's API token, and puts the answer into the form data. Templates, conditions and components that read that data update at once.</p>}
      <RequestEditor value={req} onChange={(r) => update({ url: r.url, method: r.method, params: r.params, headers: r.headers, body: r.body })} engine={ctx.engine} evalPath={ctx.evalPath} variables={[]} paging={false} />
      <fieldset className="vb-fs">
        <legend>Send</legend>
        <label className="vb-check">
          <input type="checkbox" checked={sendAll} onChange={(e) => update({ send: e.target.checked ? 'all' : [] })} /> The whole form data
        </label>
        {!sendAll && (
          <div className="vb-btnreq-keys" role="group" aria-label="Fields to send">
            {keys.map((k) => (
              <label key={k.key} className="vb-check">
                <input type="checkbox" checked={sent.includes(k.key)} onChange={(e) => update({ send: e.target.checked ? [...sent, k.key] : sent.filter((x) => x !== k.key) })} />
                {k.label} <code>{k.key}</code>
              </label>
            ))}
            {keys.length === 0 && <span className="vb-muted">No fields in the form yet.</span>}
          </div>
        )}
        <span className="vb-hint">In the body for POST / PUT / PATCH, as query parameters for GET.</span>
      </fieldset>
      <fieldset className="vb-fs">
        <legend>The answer</legend>
        <div className="vb-grid2">
          {row('Take from the response', 'resultPath', 'A path such as data or data.result. Empty: the whole response.', 'data')}
          {row('Put it in', 'into', 'A data key such as response, or page.quotes for screen-only data (never submitted). Empty: an object answer is merged into the form data.', 'page.quotes')}
          {row('Loading flag', 'loadingKey', 'Set to true while waiting (lists show placeholders). page.loading keeps it out of the submission.', 'page.loading')}
          {row('Error message in', 'errorKey', 'Receives the error text, e.g. page.error.', 'page.error')}
          {row('Button text while waiting', 'busyLabel', 'e.g. Fetching quotes…')}
          {row('Message when done', 'success', 'A toast (Form settings → Toast messages).')}
          {row('Message when it fails', 'error', 'Default: the error itself.')}
        </div>
        <div className="vb-btnreq-try">
          <button type="button" className="vb-btn" disabled={trial.busy} onClick={() => void tryIt()}>
            {trial.busy ? 'Calling…' : 'Try it now'}
          </button>
          <span className="vb-hint">Calls the API with the preview's data and your token, and shows what comes back.</span>
        </div>
        {trial.error && <p className="vb-error" role="alert">{trial.error}</p>}
        {!trial.busy && !trial.error && trial.value !== undefined && (
          <div className="vb-btnreq-result" role="status">
            <b>The form data gets:</b>
            <ul>
              {describe(trial.value).map((line) => (
                <li key={line}>
                  <code>{line}</code>
                </li>
              ))}
            </ul>
            <button type="button" className="vb-btn vb-primary" onClick={() => update({ sample: trial.value })}>
              Use as sample data in the builder
            </button>
            <span className="vb-hint">Offers, tables and templates on the canvas and in the preview show it. It is never used when the form runs.</span>
          </div>
        )}
        {s.sample !== undefined && (
          <p className="vb-hint">
            Sample data saved for the builder.{' '}
            <button type="button" className="vb-link" onClick={() => update({ sample: undefined })}>
              Remove it
            </button>
          </p>
        )}
        <label className="vb-check">
          <input type="checkbox" checked={!!s.validate} onChange={(e) => update({ validate: e.target.checked || undefined })} /> Check the form first (errors show and nothing is sent)
        </label>
      </fieldset>
    </div>
  );
}
