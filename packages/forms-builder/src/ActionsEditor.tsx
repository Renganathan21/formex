import { useState } from 'react';
import type { ActionStep, ButtonRequestSettings } from '@formx/forms-react';
import { RequestSettingsEditor } from './ButtonRequest.js';
import type { TabContext } from './tabs.js';

/**
 * Builds a list of action steps (run by "Run actions" buttons, data sources and lists): call an
 * API, set or toggle a value, go to a page, show a message, raise an event, check the form,
 * submit, branch on a condition, wait, or run a little JavaScript. No code needed for most.
 */
type Kind = ActionStep['type'];

const KINDS: Array<[Kind, string, string]> = [
  ['request', 'Call an API', 'Sends fields, puts the answer in the data.'],
  ['set', 'Set a value', 'A field or screen state (page.x).'],
  ['toggle', 'Toggle', 'Flip yes/no, or add/remove an item in a list.'],
  ['navigate', 'Go to a page', 'An app route or a URL.'],
  ['toast', 'Show a message', 'A toast at the corner.'],
  ['event', 'Raise an event', 'For the app or a data source listening.'],
  ['validate', 'Check the form', 'Shows errors and stops if there are any.'],
  ['submit', 'Submit', 'Submits the form (or saves a draft).'],
  ['reset', 'Reset', 'Clears the form.'],
  ['when', 'If… then… else', 'Runs other steps on a condition.'],
  ['wait', 'Wait', 'Pauses for a moment.'],
  ['scroll', 'Scroll to', 'Brings a component into view.'],
  ['animate', 'Animate', 'Plays an effect on a component (shake, pulse, fade in…).'],
  ['stop', 'Stop', 'Ends the list (inside an If).'],
  ['script', 'JavaScript', 'For anything else; value = false stops.'],
];

const label = (k: Kind) => KINDS.find((x) => x[0] === k)?.[1] ?? k;

function blank(type: Kind): ActionStep {
  switch (type) {
    case 'request':
      return { type, request: { method: 'POST' } };
    case 'set':
    case 'toggle':
      return { type, path: '' };
    case 'navigate':
      return { type, url: '', target: 'route' };
    case 'toast':
      return { type, message: '', kind: 'success' };
    case 'event':
      return { type, name: '' };
    case 'when':
      return { type, if: '', then: [], else: [] };
    case 'wait':
      return { type, ms: 500 };
    case 'animate':
      return { type, target: '', preset: 'pulse' };
    case 'script':
      return { type, code: '' };
    default:
      return { type } as ActionStep;
  }
}

/** Typed text → a value: numbers, true/false, null, JSON objects and lists stay typed. */
function parseValue(text: string): unknown {
  const t = text.trim();
  if (t === '') return '';
  if (/^(-?\d+(\.\d+)?|true|false|null)$/.test(t) || /^[[{]/.test(t)) {
    try {
      return JSON.parse(t);
    } catch {
      return text;
    }
  }
  return text;
}
const showValue = (v: unknown) => (v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v));

function Field({ name, hint, children }: { name: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="vb-row">
      <span className="vb-row-label">{name}</span>
      {children}
      {hint && <span className="vb-hint">{hint}</span>}
    </label>
  );
}

export function ActionsEditor({ steps, onChange, ctx, depth = 0 }: { steps: ActionStep[] | undefined; onChange: (s: ActionStep[]) => void; ctx: TabContext; depth?: number }) {
  const list = steps ?? [];
  const [adding, setAdding] = useState(false);
  const put = (i: number, s: ActionStep) => onChange(list.map((x, j) => (j === i ? s : x)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const next = list.slice();
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  return (
    <div className="vb-actions" data-depth={depth}>
      {list.length === 0 && <p className="vb-hint">No steps yet.</p>}
      <ol className="vb-actions-list">
        {list.map((s, i) => (
          <li key={i} className="vb-action">
            <div className="vb-action-head">
              <span className="vb-action-n">{i + 1}</span>
              <b>{label(s.type)}</b>
              <span className="vb-action-tools">
                <button type="button" className="vb-icon-btn" aria-label={`Move step ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button type="button" className="vb-icon-btn" aria-label={`Move step ${i + 1} down`} disabled={i === list.length - 1} onClick={() => move(i, 1)}>
                  ↓
                </button>
                <button type="button" className="vb-icon-btn" aria-label={`Remove step ${i + 1}`} onClick={() => onChange(list.filter((_, j) => j !== i))}>
                  ✕
                </button>
              </span>
            </div>
            <StepFields step={s} onChange={(n) => put(i, n)} ctx={ctx} depth={depth} />
          </li>
        ))}
      </ol>
      {adding ? (
        <div className="vb-action-kinds" role="group" aria-label="Choose a step">
          {KINDS.map(([k, name, hint]) => (
            <button
              key={k}
              type="button"
              className="vb-action-kind"
              onClick={() => {
                onChange([...list, blank(k)]);
                setAdding(false);
              }}
            >
              <b>{name}</b>
              <span>{hint}</span>
            </button>
          ))}
          <button type="button" className="vb-link" onClick={() => setAdding(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" className="vb-btn" onClick={() => setAdding(true)}>
          + Add a step
        </button>
      )}
    </div>
  );
}

function StepFields({ step, onChange, ctx, depth }: { step: ActionStep; onChange: (s: ActionStep) => void; ctx: TabContext; depth: number }) {
  const text = (name: string, value: string | undefined, set: (v: string) => void, hint?: string, placeholder?: string, list?: string) => (
    <Field name={name} {...(hint ? { hint } : {})}>
      <input className="vb-input vb-mono" value={value ?? ''} placeholder={placeholder} onChange={(e) => set(e.target.value)} list={list} />
    </Field>
  );
  switch (step.type) {
    case 'request':
      return <RequestSettingsEditor value={step.request ?? {}} onChange={(r: ButtonRequestSettings) => onChange({ ...step, request: r })} ctx={ctx} intro={false} />;
    case 'set':
      return (
        <div className="vb-grid2">
          {text('Path', step.path, (v) => onChange({ ...step, path: v }), 'A field key, or page.x for screen-only state.', 'page.tab', ctx.pathList)}
          {text('Value', showValue(step.value), (v) => onChange({ ...step, value: parseValue(v) }), 'Text, a number, {{ data.x }} or {{ item.id }}.')}
        </div>
      );
    case 'toggle':
      return (
        <div className="vb-grid2">
          {text('Path', step.path, (v) => onChange({ ...step, path: v }), 'Yes/no value, or a list.', 'page.compare', ctx.pathList)}
          {text('Item', showValue(step.value), (v) => onChange({ ...step, value: v === '' ? undefined : parseValue(v) } as ActionStep), 'Empty: flips yes/no. Otherwise added to / removed from the list.', '{{ item.id }}')}
          {text('At most', step.max === undefined ? '' : String(step.max), (v) => onChange({ ...step, max: v ? Number(v) : undefined } as ActionStep), 'For lists, e.g. compare up to 3.')}
        </div>
      );
    case 'navigate':
      return (
        <div className="vb-grid2">
          {text('Go to', step.url, (v) => onChange({ ...step, url: v }), 'A route or URL; {{ }} allowed.', '/orders/{{ page.quote.id }}')}
          <Field name="Open">
            <select className="vb-input" value={step.target ?? 'route'} onChange={(e) => onChange({ ...step, target: e.target.value as 'route' })}>
              <option value="route">In the app (route)</option>
              <option value="_self">This tab (full page)</option>
              <option value="_blank">A new tab</option>
            </select>
          </Field>
        </div>
      );
    case 'toast':
      return (
        <div className="vb-grid2">
          {text('Message', step.message, (v) => onChange({ ...step, message: v }), '{{ }} allowed.')}
          <Field name="Kind">
            <select className="vb-input" value={step.kind ?? 'info'} onChange={(e) => onChange({ ...step, kind: e.target.value as 'info' })}>
              <option value="success">Success</option>
              <option value="info">Info</option>
              <option value="error">Error</option>
            </select>
          </Field>
        </div>
      );
    case 'event':
      return <div className="vb-grid2">{text('Event name', step.name, (v) => onChange({ ...step, name: v }), 'A data source with “Run on event” set to this name reloads.', 'refreshQuotes')}</div>;
    case 'submit':
      return (
        <Field name="Save as">
          <select className="vb-input" value={step.state ?? 'submitted'} onChange={(e) => onChange({ ...step, state: e.target.value as 'draft' })}>
            <option value="submitted">Submitted</option>
            <option value="draft">Draft</option>
          </select>
        </Field>
      );
    case 'when':
      return (
        <div className="vb-action-when">
          {text('If', showValue(step.if), (v) => onChange({ ...step, if: v }), 'A condition, e.g. {{ page.compare.length > 1 }}.', '{{ data.amount > 1000 }}')}
          <div className="vb-action-branch">
            <span className="vb-action-branch-label">Then</span>
            <ActionsEditor steps={step.then} onChange={(s) => onChange({ ...step, then: s })} ctx={ctx} depth={depth + 1} />
          </div>
          <div className="vb-action-branch">
            <span className="vb-action-branch-label">Else</span>
            <ActionsEditor steps={step.else} onChange={(s) => onChange({ ...step, else: s })} ctx={ctx} depth={depth + 1} />
          </div>
        </div>
      );
    case 'wait':
      return <div className="vb-grid2">{text('Milliseconds', String(step.ms ?? 0), (v) => onChange({ ...step, ms: Number(v) || 0 }))}</div>;
    case 'scroll':
      return <div className="vb-grid2">{text('Component key', step.to, (v) => onChange({ ...step, to: v }), 'The key of the component to bring into view.', 'compare')}</div>;
    case 'animate':
      return (
        <div className="vb-grid2">
          {text('Component key', step.target, (v) => onChange({ ...step, target: v }), 'The key of the component to animate.', 'receipt')}
          <Field name="Effect" hint="With reduced motion: fades are instant; pulse and shake do not play.">
            <select className="vb-input" value={step.preset} onChange={(e) => onChange({ ...step, preset: e.target.value as typeof step.preset })}>
              {(['fade', 'fadeUp', 'slideLeft', 'scaleIn', 'pulse', 'shake'] as const).map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </Field>
        </div>
      );
    case 'script':
      return (
        <Field name="JavaScript" hint="data, page, item, row and the form are available; value = false stops the list.">
          <textarea className="vb-input vb-mono vb-code" rows={4} value={step.code} onChange={(e) => onChange({ ...step, code: e.target.value })} />
        </Field>
      );
    default:
      return null;
  }
}
