import { Children, type ComponentRenderProps } from '@formx/forms-react';
import { Icon } from '../shared.js';
import { DEFAULT_STATES, type StatusState } from './status-defaults.js';
import { cls, settingsOf, useBound, useBoundText, useShowIf } from './common.js';

/**
 * Status view: shows where something stands (a payment, an identity check, an approval, an
 * upload) from one value, with states you define. Each state has its own look and words;
 * buttons and other components placed inside show under it (e.g. "Try again").
 *
 *   value:  "{{ page.payment.status }}"
 *   states: [{ match: "paid, success", tone: "success", title: "Payment received", … },
 *            { match: "pending, processing", tone: "info", busy: true, … }, …]
 * A state with an empty match is used when nothing else matches.
 */
export interface StatusSettings {
  value?: unknown;
  states?: StatusState[];
  /** Label: value lines under the message, e.g. Reference: {{ page.payment.ref }}. */
  details?: Array<{ label?: string; value?: string }>;
  size?: 'compact' | 'full';
}



const pickState = (value: unknown, states: StatusState[]): StatusState => {
  const v = String(value ?? '').trim().toLowerCase();
  const hit = states.find((s) => s.match && s.match.split(',').map((m) => m.trim().toLowerCase()).filter(Boolean).includes(v));
  return hit ?? states.find((s) => !s.match?.trim()) ?? states[states.length - 1] ?? { tone: 'neutral' };
};

function Mark({ state }: { state: StatusState }) {
  const tone = state.tone ?? 'neutral';
  const icon = state.icon ?? (tone === 'success' ? 'success' : tone === 'danger' ? 'failed' : tone === 'warning' ? 'warning' : 'pending');
  if (icon === 'success')
    return (
      <svg className="vp-mark-draw" viewBox="0 0 104 104" aria-hidden="true">
        <circle cx="52" cy="52" r="46" />
        <path d="M33 53.5 46 66l26-28" />
      </svg>
    );
  if (icon === 'failed' || icon === 'cancelled')
    return (
      <svg className="vp-mark-draw" viewBox="0 0 104 104" aria-hidden="true">
        <circle cx="52" cy="52" r="46" />
        {icon === 'failed' ? <path d="M39 39l26 26M65 39 39 65" /> : <path d="M36 52h32" />}
      </svg>
    );
  if (icon === 'warning')
    return (
      <svg className="vp-mark-draw" viewBox="0 0 104 104" aria-hidden="true">
        <circle cx="52" cy="52" r="46" />
        <path d="M52 32v26M52 70v1" />
      </svg>
    );
  if (icon === 'pending') return <span className="vp-mark-icon"><Icon name="clock" /></span>;
  return <span className="vp-mark-icon"><Icon name={icon} /></span>;
}

function Detail({ label, value, nodeId }: { label?: string | undefined; value?: string | undefined; nodeId: string }) {
  const l = useBoundText(label, nodeId);
  const v = useBoundText(value, nodeId);
  if (!v) return null;
  return (
    <div className="vp-status2-detail">
      <dt>{l}</dt>
      <dd>{v}</dd>
    </div>
  );
}

export function StatusView({ node, state }: ComponentRenderProps) {
  const s = settingsOf<StatusSettings>(state.schema, 'status');
  const value = useBound(s.value, node.id);
  const states = s.states?.length ? s.states : DEFAULT_STATES;
  const st = pickState(value, states);
  const title = useBoundText(st.title, node.id);
  const message = useBoundText(st.message, node.id);
  const visible = useShowIf(state.schema, node.id);
  if (!visible) return null;
  const tone = st.tone ?? 'neutral';
  return (
    <section
      key={`${tone}|${st.match ?? ''}`}
      className={cls('vp-status2', `vp-tone-${tone}`, s.size === 'compact' && 'vp-status2-compact', st.busy && 'vp-status2-busy', state.schema.customClass as string)}
      role={tone === 'danger' ? 'alert' : 'status'}
      aria-live="polite"
      data-path={node.pathStr} data-key={node.key}
    >
      <div className="vp-status2-mark">
        <Mark state={st} />
      </div>
      <div className="vp-status2-text">
        {title && <h2 className="vp-status2-title">{title}</h2>}
        {message && <p className="vp-status2-message">{message}</p>}
      </div>
      {!!s.details?.length && (
        <dl className="vp-status2-details">
          {s.details.map((d, i) => (
            <Detail key={i} label={d.label} value={d.value} nodeId={node.id} />
          ))}
        </dl>
      )}
      <div className="vp-status2-actions">
        <Children nodes={node.children} parent={node} slot="components" />
      </div>
    </section>
  );
}

/** Progress tracker: Submitted → Verified → Approved, with where things stand now. */
export interface StepsSettings {
  steps?: Array<{ key?: string; label?: string; hint?: string }>;
  /** The current step's key (or its number, from 1). */
  current?: unknown;
  /** Set when the current step failed (shown in red), e.g. {{ page.kyc.status === 'rejected' }}. */
  failed?: unknown;
  /** All steps done. */
  done?: unknown;
  direction?: 'horizontal' | 'vertical';
}

export function ProgressSteps({ node, state }: ComponentRenderProps) {
  const s = settingsOf<StepsSettings>(state.schema, 'steps');
  const current = useBound(s.current, node.id);
  const failed = !!useBound(s.failed, node.id);
  const done = !!useBound(s.done, node.id);
  const visible = useShowIf(state.schema, node.id);
  if (!visible) return null;
  const steps = s.steps ?? [];
  const byKey = steps.findIndex((x) => x.key !== undefined && String(x.key) === String(current));
  const at = done ? steps.length : byKey >= 0 ? byKey : Math.max(0, Number(current) - 1 || 0);
  return (
    <ol className={cls('vp-steps', `vp-steps-${s.direction ?? 'horizontal'}`, state.schema.customClass as string)} data-path={node.pathStr} data-key={node.key}>
      {steps.map((x, i) => {
        const st = i < at ? 'done' : i === at ? (failed ? 'failed' : 'current') : 'todo';
        return (
          <li key={i} className={`vp-step vp-step-${st}`} aria-current={st === 'current' ? 'step' : undefined}>
            <span className="vp-step-dot" aria-hidden="true">
              {st === 'done' ? <Icon name="check" /> : st === 'failed' ? <Icon name="x" /> : i + 1}
            </span>
            <span className="vp-step-text">
              <span className="vp-step-label">{x.label}</span>
              {x.hint && <span className="vp-step-hint">{x.hint}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
