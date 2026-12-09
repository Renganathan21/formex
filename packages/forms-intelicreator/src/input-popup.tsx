import { useEffect, useId, useRef, useState } from 'react';
import { defineComponent, Field, HoistedStyle, IconClose, type ComponentRenderProps } from '@formx/forms-react';
import { Spinner, useProviders } from './shared.js';
import { INTELICREATOR_CSS } from './styles.js';

/**
 * The AI tasks a field can offer (component.buttons). `task` is what the host's AI API receives.
 * "translation" sends "text-generation", exactly as the class version did.
 */
export const AI_TASKS: Record<string, { label: string; task: string; glyph: string }> = {
  summarization: { label: 'Summarization', task: 'summarization', glyph: '≡' },
  'sentiment-analysis': { label: 'Sentiment analysis', task: 'sentiment-analysis', glyph: '☺' },
  'spell-check': { label: 'Spell check', task: 'spell-check', glyph: '✓' },
  'text-generation': { label: 'Text generation', task: 'text-generation', glyph: '✎' },
  translation: { label: 'Translation', task: 'text-generation', glyph: '文' },
};

type Answer = { state: 'idle' } | { state: 'loading' } | { state: 'done'; result: unknown } | { state: 'error'; text: string };

function answerText(result: unknown): { glyph?: string; text: string } {
  if (result === 'POSITIVE') return { glyph: '😊', text: 'Positive' };
  if (result === 'NEGATIVE') return { glyph: '😠', text: 'Negative' };
  return { text: typeof result === 'string' ? result : JSON.stringify(result ?? '') };
}

function InputPopup({ node, state }: ComponentRenderProps) {
  const providers = useProviders();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const run = useRef(0);
  const [open, setOpen] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Answer>({ state: 'idle' });
  const [missing, setMissing] = useState(false);
  const value = state.value === null || state.value === undefined ? '' : String(state.value);
  const buttons = (Array.isArray(state.schema.buttons) ? state.schema.buttons : []).map(String).filter((b) => AI_TASKS[b]);

  useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  const ask = async (key: string) => {
    if (!value) {
      setMissing(true);
      return;
    }
    setMissing(false);
    setOpen(key);
    const id = ++run.current;
    if (!providers.ai) {
      setAnswer({ state: 'error', text: 'AI is not available in this app.' });
      return;
    }
    setAnswer({ state: 'loading' });
    try {
      const result = await providers.ai(AI_TASKS[key]!.task, value);
      if (id === run.current) setAnswer({ state: 'done', result });
    } catch {
      if (id === run.current) setAnswer({ state: 'error', text: 'Could not get an answer. Please try again.' });
    }
  };

  const close = () => {
    run.current++;
    setOpen(null);
    setAnswer({ state: 'idle' });
  };

  const shown = answer.state === 'done' ? answerText(answer.result) : null;

  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy }) => (
        <div className="vic-popup">
          <HoistedStyle id="formx-intelicreator" css={INTELICREATOR_CSS} />
          <div className="vic-popup-field" style={{ ['--vic-actions' as string]: `${buttons.length * 32}px` }}>
            <input id={inputId} type="text" className="vf-input form-control" value={value} readOnly aria-readonly="true" aria-describedby={describedBy} />
            {buttons.length > 0 && (
              <div className="vic-popup-actions">
                {buttons.map((b) => (
                  <button key={b} type="button" className="vic-icon-btn" title={AI_TASKS[b]!.label} aria-label={AI_TASKS[b]!.label} onClick={() => void ask(b)}>
                    <span aria-hidden="true">{AI_TASKS[b]!.glyph}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {missing && (
            <p className="vic-error" role="alert">
              Please provide a valid input to proceed.
            </p>
          )}
          {open && (
            <div className="vf-modal-backdrop" onClick={(e) => e.target === e.currentTarget && close()} onKeyDown={(e) => e.key === 'Escape' && close()}>
              <div className="vf-modal vic-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
                <div className="vf-modal-head">
                  <h2 id={titleId} className="vic-dialog-title">
                    {String(state.schema.label ?? '')} · {AI_TASKS[open]!.label}
                  </h2>
                  <button ref={closeRef} type="button" className="vic-icon-btn" aria-label="Close" onClick={close}>
                    <IconClose />
                  </button>
                </div>
                <div className="vic-chat">
                  <div className="vic-bubble vic-bubble-me">{value}</div>
                  <div className="vic-bubble" aria-live="polite" aria-busy={answer.state === 'loading' || undefined}>
                    {answer.state === 'loading' && (
                      <>
                        <Spinner /> <span className="vf-sr-only">Working…</span>
                      </>
                    )}
                    {shown &&
                      (shown.glyph ? (
                        <span className="vic-sentiment" role="img" aria-label={shown.text}>
                          {shown.glyph}
                        </span>
                      ) : (
                        <span className="vic-answer">{shown.text}</span>
                      ))}
                    {answer.state === 'error' && <span className="vic-error">{answer.text}</span>}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </Field>
  );
}

/** "InputPopup": a read-only text with AI buttons (summarise, sentiment, spell check…) that open the answer in a dialog. */
export const inputPopupComponent = defineComponent({
  type: 'InputPopup',
  kind: 'input',
  schema: { input: true, label: 'InputPopup', key: 'InputPopup', tableView: false, buttons: [], redrawOn: 'data' },
  emptyValue: () => null,
  toString: (v) => (v === null || v === undefined ? '' : String(v)),
  render: InputPopup,
  builder: { title: 'Text with AI', group: 'custom', icon: '✦', weight: 22, description: 'Read-only text with AI buttons' },
  editForm: {
    add: {
      display: [
        {
          type: 'select',
          key: 'buttons',
          label: 'AI buttons',
          input: true,
          multiple: true,
          widget: 'choicesjs',
          dataSrc: 'values',
          data: { values: Object.entries(AI_TASKS).map(([value, t]) => ({ value, label: t.label })) },
        },
      ],
    },
  },
});
