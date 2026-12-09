import { useCallback, useState, useSyncExternalStore, useContext } from 'react';
import { runButtonRequest, type ButtonRequestSettings } from '../button-request.js';
import { useRequestAuth } from '../useRequest.js';
import { NavigateContext, ScopeContext, SubmitPendingContext, useFormContext } from '../context.js';
import { useFormFeature } from '../features.js';

const noSubscription = () => () => undefined;
import { useFormMode } from '../hooks.js';
import { defineComponent, type ComponentRenderProps } from '../registry.js';
import { useText } from '../render.js';

/**
 * Button actions (spec section 5): submit, saveState, event, custom, reset, delete, url, oauth.
 * A submit button is a real <button type="submit">: while the form submits it is disabled
 * (pending state and double-submit lock, React 18 and 19).
 */
function Button({ node, state }: ComponentRenderProps) {
  const ctx = useFormContext();
  const schema = state.schema;
  const mode = useFormMode();
  const label = useText(schema.label, node);
  const action = String(schema.action ?? 'submit');
  const pendingStore = useContext(SubmitPendingContext);
  const getPending = useCallback(() => pendingStore?.get() ?? false, [pendingStore]);
  const pending = useSyncExternalStore(pendingStore ? pendingStore.subscribe : noSubscription, getPending, getPending);
  // The form's "submit" switch (FORM_FEATURES) applies to submit buttons.
  const submitF = useFormFeature('submit');
  const isSubmit = action === 'submit';
  const needValid = !!schema.disableOnInvalid || (isSubmit && submitF.options.untilValid === true);
  const getValid = useCallback(() => (needValid ? ctx.engine.checkValidity() : true), [ctx.engine, needValid]);
  const valid = useSyncExternalStore(needValid ? ctx.engine.subscribe : noSubscription, getValid, getValid);
  const auth = useRequestAuth();
  const appNavigate = useContext(NavigateContext);
  const scope = useContext(ScopeContext);
  const [running, setRunning] = useState(false);
  // An API request button is busy while its loading flag is set in the data (survives a redraw).
  const loadingKey = action === 'request' ? (schema.formx as { request?: ButtonRequestSettings } | undefined)?.request?.loadingKey : undefined;
  const getLoading = useCallback(() => (loadingKey ? !!ctx.engine.getValue(loadingKey) : false), [ctx.engine, loadingKey]);
  const loadingFlag = useSyncExternalStore(loadingKey ? ctx.engine.subscribe : noSubscription, getLoading, getLoading);
  const busy = running || loadingFlag;
  if (mode === 'view' && (action === 'submit' || action === 'saveState' || action === 'reset')) return null;
  const cls = `vf-btn btn btn-${String(schema.theme ?? 'primary')}${schema.size ? ` btn-${String(schema.size)}` : ''}${schema.block ? ' btn-block' : ''}`;
  const disabled = state.disabled || pending || busy || !valid || (isSubmit && !submitF.enabled);

  const onClick = () => {
    switch (action) {
      case 'event':
        ctx.emit('customEvent', { type: schema.event, component: schema, data: ctx.engine.getData() });
        if (schema.event) ctx.engine.emit(String(schema.event), { component: schema });
        break;
      case 'custom':
        // Free JS on click, with the full form context (spec 8.1; side effects allowed here).
        ctx.engine.evaluate(String(schema.custom ?? ''), node.id, 'value');
        break;
      case 'request': {
        // An API call set up in the builder: no code (see button-request.ts).
        const settings = ((schema.formx as { request?: ButtonRequestSettings } | undefined)?.request ?? {}) as ButtonRequestSettings;
        setRunning(true);
        void runButtonRequest(settings, { engine: ctx.engine, nodeId: node.id, auth, showErrors: ctx.showErrors, emit: ctx.emit, component: schema }).finally(() => setRunning(false));
        break;
      }
      case 'actions': {
        // A list of steps built in the builder (actions.ts), loaded on first click.
        const steps = (schema.formx as { actions?: unknown[] } | undefined)?.actions;
        setRunning(true);
        void import('../actions.js')
          .then((m) => m.runActions(steps as Parameters<typeof m.runActions>[0], { engine: ctx.engine, nodeId: node.id, auth, showErrors: ctx.showErrors, emit: ctx.emit, submit: ctx.submit, reset: ctx.reset, navigate: ctx.options.navigate ?? appNavigate, scope: scope ?? undefined, component: schema }))
          .finally(() => setRunning(false));
        break;
      }
      case 'reset':
        ctx.reset();
        break;
      case 'saveState':
        void ctx.submit({ state: String(schema.state ?? 'draft') === 'draft' ? 'draft' : 'submitted' });
        break;
      case 'url':
      case 'delete':
      case 'oauth':
        ctx.emit(action === 'url' ? 'requestButton' : action, { component: schema, url: schema.url, data: ctx.engine.getData() });
        break;
      default:
        break;
    }
  };
  return (
    <div className={`vf-field formio-component formio-component-button formio-component-${node.key}${schema.customClass ? ` ${String(schema.customClass)}` : ''}`}>
      <button type={action === 'submit' ? 'submit' : 'button'} className={cls} disabled={disabled} aria-busy={pending || busy || undefined} onClick={action === 'submit' ? undefined : onClick}>
        {busy && <span className="vf-btn-spinner" aria-hidden="true" />}
        {schema.leftIcon ? <i className={String(schema.leftIcon)} aria-hidden="true" /> : null}
        {busy ? String((schema.formx as { request?: ButtonRequestSettings } | undefined)?.request?.busyLabel || label) : label}
        {schema.rightIcon ? <i className={String(schema.rightIcon)} aria-hidden="true" /> : null}
      </button>
    </div>
  );
}

export const miscComponents = [
  defineComponent({ type: 'button', render: Button, builder: { title: 'Button', group: 'basic', icon: 'stop', weight: 110 } }),
];
