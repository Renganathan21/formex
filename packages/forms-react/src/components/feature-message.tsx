import { useFormContext } from '../context.js';
import type { FeatureAction } from '../features.js';
import { IconClose } from '../icons.js';

/** A before hook's "not allowed" message, dismissible. */
export function FeatureMessage({ actions }: { actions: FeatureAction }) {
  const { translator } = useFormContext();
  if (!actions.blocked) return null;
  return (
    <div className="vf-feature-blocked" role="alert">
      <span>{actions.blocked}</span>
      <button type="button" className="vf-feature-dismiss" aria-label={translator.t('Dismiss')} onClick={actions.dismiss}>
        <IconClose />
      </button>
    </div>
  );
}
