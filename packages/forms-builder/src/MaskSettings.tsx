import { useState } from 'react';
import { applyMask, maskNames, maskOf, type ComponentSchema, type MaskDef } from '@formx/forms-core';
import { IconClose } from '@formx/forms-react';

/**
 * Input mask settings (text and phone fields): a named mask from the app's standard set, or a
 * custom pattern stored as Form.io's inputMask (so Form.io renders it too); case and whether
 * the formatting is stored; Form.io's multiple masks; and a box to try it.
 */
type Patch = Partial<ComponentSchema>;
type VMask = { store?: 'raw' | undefined; transform?: 'upper' | 'lower' | undefined };

export function MaskSettings({ c, set }: { c: ComponentSchema; set: (p: Patch) => void }) {
  const named = maskNames();
  const own = (c.formx as { mask?: string | (VMask & { preset?: string }) } | undefined)?.mask;
  const preset = typeof own === 'string' ? own : own?.preset;
  const options: VMask = typeof own === 'object' && own ? own : {};
  const pattern = typeof c.inputMask === 'string' ? c.inputMask : '';
  const choice = preset && named.some((n) => n.name === preset) ? preset : pattern ? '__custom' : '';
  const [tryText, setTryText] = useState('');

  const writeFormX = (mask: string | (VMask & { preset?: string }) | undefined) => {
    const formx = { ...((c.formx as Record<string, unknown> | undefined) ?? {}) };
    const empty = !mask || (typeof mask === 'object' && !Object.values(mask).some((v) => v !== undefined));
    if (empty) delete formx.mask;
    else formx.mask = mask;
    set({ formx: (Object.keys(formx).length ? formx : undefined) as never });
  };
  const clean = (o: VMask & { preset?: string }) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as VMask & { preset?: string };
  const setOption = (patch: VMask) => {
    const next = clean({ ...(preset ? { preset } : {}), ...options, ...patch });
    writeFormX(Object.keys(next).length === 1 && next.preset ? next.preset : next);
  };

  const multiple = !!c.allowMultipleMasks;
  const masks = (Array.isArray(c.inputMasks) ? c.inputMasks : []) as Array<{ label: string; mask: string }>;
  const current: MaskDef | undefined = maskOf(c, masks[0]?.label);
  const tried = current && tryText ? applyMask(tryText, current) : null;

  return (
    <div className="vb-mask">
      <label className="vb-row">
        <span className="vb-row-label">Mask</span>
        <select
          className="vb-input"
          value={multiple ? '__multiple' : choice}
          onChange={(e) => {
            const v = e.target.value;
            if (v === '__multiple') {
              set({ allowMultipleMasks: true, inputMasks: masks.length ? masks : [{ label: 'Default', mask: pattern || '(999) 999-9999' }] });
              return;
            }
            set({ allowMultipleMasks: false });
            if (v === '') {
              set({ inputMask: '', allowMultipleMasks: false });
              writeFormX(undefined);
            } else if (v === '__custom') {
              set({ inputMask: pattern || '', allowMultipleMasks: false });
              writeFormX(Object.keys(options).length ? clean(options) : undefined);
            } else {
              // A named mask: its pattern also goes to inputMask, so Form.io formats it too.
              const n = named.find((x) => x.name === v);
              set({ inputMask: n?.pattern ?? '', allowMultipleMasks: false });
              writeFormX(Object.keys(clean(options)).length ? { preset: v, ...clean(options) } : v);
            }
          }}
        >
          <option value="">None</option>
          <optgroup label="Standard masks">
            {named.map((n) => (
              <option key={n.name} value={n.name}>
                {n.label}
                {n.pattern ? ` — ${n.pattern.replace(/\\(.)/g, '$1')}` : ''}
              </option>
            ))}
          </optgroup>
          <option value="__custom">Custom pattern…</option>
          <option value="__multiple">Several masks (the user picks one)…</option>
        </select>
      </label>

      {choice === '__custom' && !multiple && (
        <label className="vb-row">
          <span className="vb-row-label">Pattern</span>
          <input className="vb-input vb-mono" value={pattern} placeholder="(999) 999-9999" onChange={(e) => set({ inputMask: e.target.value })} />
          <span className="vb-hint">
            <code>9</code> digit · <code>a</code> letter · <code>A</code> letter, upper-cased · <code>*</code> letter or digit · anything else is written as it is (<code>\9</code> writes a 9).
          </span>
        </label>
      )}

      {multiple && (
        <div className="vb-rows">
          {masks.map((m, i) => (
            <div key={i} className="vb-rows-row" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.4fr) 28px' }}>
              <input className="vb-input" aria-label={`Mask ${i + 1} name`} value={m.label} onChange={(e) => set({ inputMasks: masks.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <input className="vb-input vb-mono" aria-label={`Mask ${i + 1} pattern`} value={m.mask} placeholder="(999) 999-9999 or phone-in" onChange={(e) => set({ inputMasks: masks.map((x, j) => (j === i ? { ...x, mask: e.target.value } : x)) })} />
              <button type="button" className="vb-icon-btn" aria-label={`Remove mask ${i + 1}`} onClick={() => set({ inputMasks: masks.filter((_, j) => j !== i) })}>
                <IconClose />
              </button>
            </div>
          ))}
          <button type="button" className="vb-link" onClick={() => set({ inputMasks: [...masks, { label: `Format ${masks.length + 1}`, mask: '' }] })}>
            + Add a mask
          </button>
          <span className="vb-hint">The value is stored as {'{ value, maskName }'}, as in Form.io. A pattern or a standard mask name.</span>
        </div>
      )}

      {(choice || multiple) && (
        <div className="vb-grid2">
          <label className="vb-row">
            <span className="vb-row-label">Letters</span>
            <select className="vb-input" value={options.transform ?? ''} onChange={(e) => setOption({ transform: (e.target.value || undefined) as VMask['transform'] })}>
              <option value="">As typed</option>
              <option value="upper">UPPER CASE</option>
              <option value="lower">lower case</option>
            </select>
          </label>
          <label className="vb-check">
            <input type="checkbox" checked={options.store === 'raw'} onChange={(e) => setOption({ store: e.target.checked ? 'raw' : undefined })} />
            Store without the formatting (1234567890)
          </label>
          <label className="vb-row">
            <span className="vb-row-label">Try it</span>
            <input className="vb-input" value={tryText} placeholder="Type here" onChange={(e) => setTryText(e.target.value)} />
            {tried && (
              <span className="vb-hint">
                Shows <code>{tried.shown}</code> · stores <code>{options.store === 'raw' ? tried.raw : tried.shown}</code>
                {tried.complete ? '' : ' · not complete yet'}
              </span>
            )}
          </label>
        </div>
      )}
    </div>
  );
}
