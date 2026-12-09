import type { ComponentSchema } from '@formx/forms-core';
import type { ActionStep, DataSourceSettings } from '@formx/forms-react';
import { ActionsEditor } from './ActionsEditor.js';
import { RequestSettingsEditor } from './ButtonRequest.js';
import type { TabContext } from './tabs.js';

/** Settings of a Data source: the API call, when it runs, and the steps after it. */
export function DataSourceEditor({ c, set, ctx }: { c: ComponentSchema; set: (patch: Partial<ComponentSchema>) => void; ctx: TabContext }) {
  const s = ((c.formx as { source?: DataSourceSettings } | undefined)?.source ?? {}) as DataSourceSettings;
  const update = (patch: Partial<Record<keyof DataSourceSettings, unknown>>) => {
    const next: Record<string, unknown> = { ...s, ...patch };
    for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === '' || (Array.isArray(next[k]) && !(next[k] as unknown[]).length && k === 'refreshOn')) delete next[k];
    set({ formx: { ...((c.formx as Record<string, unknown> | undefined) ?? {}), source: next } as never });
  };
  const keys = ctx.fields.filter((f) => f.ref.startsWith('data.')).map((f) => ({ key: f.ref.slice(5), label: f.label }));
  const watched = s.refreshOn ?? [];
  return (
    <div className="vb-btnreq">
      <p className="vb-hint">Loads data for the page: calls an API with the app's token and puts the answer in the data (use page.x for screen-only data). Nothing is shown on the page; lists, cards and templates that read the data update.</p>
      <RequestSettingsEditor value={s.request ?? {}} onChange={(r) => update({ request: r })} ctx={ctx} intro={false} />
      <fieldset className="vb-fs">
        <legend>When it runs</legend>
        <label className="vb-check">
          <input type="checkbox" checked={s.when !== 'manual'} onChange={(e) => update({ when: e.target.checked ? undefined : 'manual' })} /> When the page opens
        </label>
        <div className="vb-row">
          <span className="vb-row-label">Again when these change</span>
          <div className="vb-btnreq-keys" role="group" aria-label="Fields that reload the data">
            {keys.map((k) => (
              <label key={k.key} className="vb-check">
                <input type="checkbox" checked={watched.includes(k.key)} onChange={(e) => update({ refreshOn: e.target.checked ? [...watched, k.key] : watched.filter((x) => x !== k.key) })} />
                {k.label} <code>{k.key}</code>
              </label>
            ))}
            {keys.length === 0 && <span className="vb-muted">No fields in the form yet.</span>}
          </div>
          <span className="vb-hint">Waits until typing pauses (0.4 s).</span>
        </div>
        <div className="vb-grid2">
          <label className="vb-row">
            <span className="vb-row-label">Every (seconds)</span>
            <input className="vb-input" inputMode="numeric" value={s.every ?? ''} onChange={(e) => update({ every: e.target.value ? Number(e.target.value) : undefined })} />
            <span className="vb-hint">Keeps checking, e.g. a payment or verification status.</span>
          </label>
          <label className="vb-row">
            <span className="vb-row-label">Until</span>
            <input className="vb-input vb-mono" value={typeof s.until === 'string' ? s.until : ''} placeholder="{{ page.status.state !== 'pending' }}" onChange={(e) => update({ until: e.target.value || undefined })} />
            <span className="vb-hint">Stops checking when this is true.</span>
          </label>
          <label className="vb-row">
            <span className="vb-row-label">Give up after (seconds)</span>
            <input className="vb-input" inputMode="numeric" value={s.maxSeconds ?? ''} placeholder="90" onChange={(e) => update({ maxSeconds: e.target.value ? Number(e.target.value) : undefined })} />
            <span className="vb-hint">Then the "If it takes too long" steps run.</span>
          </label>
          <label className="vb-row">
            <span className="vb-row-label">Run on event</span>
            <input className="vb-input vb-mono" value={s.listen ?? ''} placeholder="refreshQuotes" onChange={(e) => update({ listen: e.target.value || undefined })} />
            <span className="vb-hint">A button step “Raise an event” with this name reloads it.</span>
          </label>
        </div>
      </fieldset>
      <fieldset className="vb-fs">
        <legend>After it loads</legend>
        <ActionsEditor steps={s.after} onChange={(v: ActionStep[]) => update({ after: v.length ? v : undefined })} ctx={ctx} />
      </fieldset>
      <fieldset className="vb-fs">
        <legend>If it fails</legend>
        <ActionsEditor steps={s.onError} onChange={(v: ActionStep[]) => update({ onError: v.length ? v : undefined })} ctx={ctx} />
      </fieldset>
      {!!s.every && (
        <fieldset className="vb-fs">
          <legend>If it takes too long</legend>
          <ActionsEditor steps={s.onTimeout} onChange={(v: ActionStep[]) => update({ onTimeout: v.length ? v : undefined })} ctx={ctx} />
        </fieldset>
      )}
    </div>
  );
}
