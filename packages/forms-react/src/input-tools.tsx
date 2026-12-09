/**
 * Clear / copy buttons and the character count (INPUT_FEATURES). Loaded the first time a form
 * shows one that is switched on (render.tsx decides, without loading this).
 */
import { useState } from 'react';
import type { FieldState, Node } from '@formx/forms-core';
import { useFormContext } from './context.js';
import { useFeature } from './features.js';

import { IconClose, IconCopy, IconCheck } from './icons.js';
const isBlank = (v: unknown) => v === null || v === undefined || v === '';

/** Clear and copy buttons (features "clear", "copy"; off by default). */
export function InputButtons({ node, state }: { node: Node; state: FieldState }) {
  const { engine, mode, translator } = useFormContext();
  const clear = useFeature(node, 'clear');
  const copy = useFeature(node, 'copy');
  const [copied, setCopied] = useState(false);
  if (!clear.enabled && !copy.enabled) return null;
  const empty = isBlank(state.value);
  const editable = mode !== 'view' && !state.disabled;
  return (
    <span className="vf-input-tools">
      {clear.enabled && editable && !empty && (
        <button type="button" className="vf-tool-btn" aria-label={translator.t('Clear')} title={translator.t('Clear')} onClick={() => engine.setValue(node.pathStr, node.schema.type === 'number' || node.schema.type === 'currency' ? null : '', { userEdit: true })}>
          <IconClose />
        </button>
      )}
      {copy.enabled && !empty && (
        <button
          type="button"
          className="vf-tool-btn"
          aria-label={translator.t(copied ? 'Copied' : 'Copy')}
          title={translator.t(copied ? 'Copied' : 'Copy')}
          onClick={() => {
            void globalThis.navigator?.clipboard?.writeText(String(state.value)).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }, () => undefined);
            engine.emit('copy', { component: node.schema, value: state.value });
          }}
        >
          {copied ? <IconCheck /> : <IconCopy />}
        </button>
      )}
    </span>
  );
}

/**
 * Characters or words typed against the maximum (feature "charCount"; Form.io showCharCount /
 * showWordCount), as a compact "13/20" on the label line. Shown while the field is focused, and
 * always once 80% of the maximum is used. Screen readers hear the count left only near the limit.
 */
export function CharCount({ node, state }: { node: Node; state: FieldState }) {
  const { translator } = useFormContext();
  const f = useFeature(node, 'charCount');
  if (!f.enabled) return null;
  const text = isBlank(state.value) ? '' : String(state.value);
  const words = f.options.words === true;
  const v = (state.schema.validate ?? {}) as { maxLength?: unknown; maxWords?: unknown };
  const count = words ? (text.trim() ? text.trim().split(/\s+/).length : 0) : text.length;
  const max = Number(words ? v.maxWords : v.maxLength) || 0;
  const left = max ? Math.max(0, max - count) : 0;
  const near = max > 0 && count >= max * 0.8;
  const unit = translator.t(words ? (left === 1 ? 'word' : 'words') : left === 1 ? 'character' : 'characters');
  const level = !max ? '' : count > max ? ' vf-count-over' : count === max ? ' vf-count-full' : near ? ' vf-count-near' : '';
  return (
    <span className={`vf-char-count${level}`}>
      <span aria-hidden="true">{max ? `${count}/${max}` : `${count} ${translator.t(words ? 'words' : 'characters')}`}</span>
      <span className="vf-sr-only" aria-live="polite">
        {near ? `${left} ${unit} ${translator.t('remaining')}` : ''}
      </span>
    </span>
  );
}
