import { useState, useContext } from 'react';
import type { FormEngine } from '@formx/forms-core';
import { AuthContext, runRequest, type HttpMethod, type KeyValue, type RequestConfig, type RequestResult } from '@formx/forms-react';

import { IconClose, IconPlay } from '@formx/forms-react';
/**
 * A friendly editor for an API call: method, URL, query params, headers and body as
 * key / value rows (any key), response paths, and a Test button that calls the API with
 * the sample data so the result is visible before saving.
 */
export interface RequestEditorProps {
  value: RequestConfig;
  onChange: (v: RequestConfig) => void;
  engine: FormEngine | null;
  evalPath: string;
  /** Placeholders this request gets from its component ({{text}}, {{page}}, …). */
  variables: Array<[string, string]>;
  /** Show response paths (list + total). */
  paging?: boolean;
  testVars?: Record<string, unknown>;
}

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export function KeyValueTable({ rows, onChange, keyPlaceholder = 'key', valuePlaceholder = 'value', addLabel = '+ Add row' }: { rows: KeyValue[]; onChange: (r: KeyValue[]) => void; keyPlaceholder?: string; valuePlaceholder?: string; addLabel?: string }) {
  return (
    <div className="vb-kv">
      {rows.length > 0 && (
        <div className="vb-kv-head">
          <span title="Send this row">On</span>
          <span>Key</span>
          <span>Value</span>
          <span />
        </div>
      )}
      {rows.map((r, i) => (
        <div key={i} className="vb-kv-row">
          <input type="checkbox" aria-label={`Send ${r.key || 'row'}`} checked={r.enabled !== false} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)))} />
          <input className="vb-input vb-mono" placeholder={keyPlaceholder} aria-label="Key" value={r.key} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} />
          <input className="vb-input vb-mono" placeholder={valuePlaceholder} aria-label="Value" value={r.value} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
          <button type="button" className="vb-icon-btn" aria-label={`Remove ${r.key || 'row'}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            <IconClose />
          </button>
        </div>
      ))}
      <button type="button" className="vb-link" onClick={() => onChange([...rows, { key: '', value: '', enabled: true }])}>
        {addLabel}
      </button>
    </div>
  );
}

export function RequestEditor({ value, onChange, engine, evalPath, variables, paging = true, testVars = {} }: RequestEditorProps) {
  // The Test button carries the API token like the form would.
  const auth = useContext(AuthContext);
  const [tab, setTab] = useState<'params' | 'headers' | 'body' | 'response'>('params');
  const [testText, setTestText] = useState('');
  const [test, setTest] = useState<{ running: boolean; result?: RequestResult; error?: string } | null>(null);
  const method = value.method ?? 'GET';
  const set = (patch: Partial<RequestConfig>) => onChange({ ...value, ...patch });
  const count = (l?: KeyValue[]) => (l ?? []).filter((x) => x.key && x.enabled !== false).length;

  const run = async () => {
    setTest({ running: true });
    try {
      const result = await runRequest(value, { text: testText, q: testText, page: 0, pageNo: 0, pageSize: 25, limit: 25, skip: 0, id: '', ...testVars }, (s) => (engine ? engine.interpolate(s, evalPath || undefined) : s), undefined, auth);
      setTest({ running: false, result });
    } catch (e) {
      setTest({ running: false, error: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <div className="vb-req">
      <div className="vb-req-line">
        <select className="vb-input vb-req-method" aria-label="HTTP method" value={method} onChange={(e) => set({ method: e.target.value as HttpMethod })}>
          {METHODS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <input className="vb-input vb-mono" aria-label="Request URL" placeholder="https://api.example.com/items/{{data.country}}" value={value.url} onChange={(e) => set({ url: e.target.value })} />
      </div>
      <div className="vb-req-tabs" role="tablist">
        {(
          [
            ['params', `Query params${count(value.params) ? ` (${count(value.params)})` : ''}`],
            ['headers', `Headers${count(value.headers) ? ` (${count(value.headers)})` : ''}`],
            ['body', `Body${method !== 'GET' && value.body ? ' •' : ''}`],
            ...(paging ? ([['response', 'Response']] as const) : []),
          ] as Array<[typeof tab, string]>
        ).map(([t, label]) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`vb-req-tab${tab === t ? ' vb-req-tab-on' : ''}`} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'params' && <KeyValueTable rows={value.params ?? []} onChange={(params) => set({ params })} keyPlaceholder="search" valuePlaceholder="{{text}}" addLabel="+ Add query param" />}
      {tab === 'headers' && <KeyValueTable rows={value.headers ?? []} onChange={(headers) => set({ headers })} keyPlaceholder="Authorization" valuePlaceholder="Bearer {{token}}" addLabel="+ Add header" />}
      {tab === 'body' &&
        (method === 'GET' ? (
          <p className="vb-hint">GET requests have no body. Choose POST, PUT or PATCH to send one.</p>
        ) : (
          <textarea className="vb-input vb-mono vb-code" rows={6} aria-label="Request body" placeholder={'{\n  "query": "{{text}}",\n  "page": {{page}},\n  "pageSize": {{pageSize}}\n}'} value={value.body ?? ''} onChange={(e) => set({ body: e.target.value })} />
        ))}
      {tab === 'response' && paging && (
        <div className="vb-grid2">
          <label className="vb-row">
            <span className="vb-row-label">Path to the list</span>
            <input className="vb-input vb-mono" placeholder="data.items (empty: the response itself)" value={value.resultsPath ?? ''} onChange={(e) => set({ resultsPath: e.target.value })} />
          </label>
          <label className="vb-row">
            <span className="vb-row-label">Path to the total count</span>
            <input className="vb-input vb-mono" placeholder="data.total (optional, for paging)" value={value.totalPath ?? ''} onChange={(e) => set({ totalPath: e.target.value })} />
          </label>
        </div>
      )}
      <div className="vb-req-vars">
        <span className="vb-muted">Placeholders:</span>
        {variables.map(([v, tip]) => (
          <code key={v} title={tip}>{`{{${v}}}`}</code>
        ))}
        <code title="Any form value">{'{{data.key}}'}</code>
        <code title="A value in the same grid row">{'{{row.key}}'}</code>
      </div>
      <div className="vb-req-test">
        <input className="vb-input" aria-label="Test search text" placeholder="Test text for {{text}}" value={testText} onChange={(e) => setTestText(e.target.value)} />
        <button type="button" className="vb-btn" disabled={!value.url || test?.running} onClick={() => void run()}>
          {test?.running ? 'Calling…' : <><IconPlay /> Test request</>}
        </button>
      </div>
      {test && !test.running && (
        <div className={`vb-req-result${test.error || (test.result && !test.result.ok) ? ' vb-req-bad' : ''}`} role="status">
          {test.error ? (
            <>
              <b>Request failed:</b> {test.error}
              <div className="vb-muted">Check the URL, CORS on the API, and the headers.</div>
            </>
          ) : (
            test.result && (
              <>
                <div>
                  <b>HTTP {test.result.status}</b> · {test.result.items.length} item{test.result.items.length === 1 ? '' : 's'}
                  {test.result.total !== undefined ? ` · total ${test.result.total}` : ''}
                </div>
                <div className="vb-mono vb-req-url">{test.result.url}</div>
                <pre className="vb-pre">{JSON.stringify(test.result.items[0] ?? test.result.raw, null, 2)?.slice(0, 1500)}</pre>
              </>
            )
          )}
        </div>
      )}
    </div>
  );
}
