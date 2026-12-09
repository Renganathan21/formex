import { themeStyle, type FormTheme } from '@formx/forms-react';

/** Form settings → Theme: brand colour, rounding, density and font, with a live sample. */
const FONTS: Array<[string, string]> = [
  ['', 'System (default)'],
  ['"Plus Jakarta Sans", system-ui, sans-serif', 'Plus Jakarta Sans'],
  ['Inter, system-ui, sans-serif', 'Inter'],
  ['"IBM Plex Sans", system-ui, sans-serif', 'IBM Plex Sans'],
  ['"Source Serif 4", Georgia, serif', 'Source Serif (serif)'],
];
const SWATCHES = ['#4f46e5', '#2563eb', '#0f766e', '#7c3aed', '#ea580c', '#e11d48', '#0f172a'];

export function ThemeEditor({ value, onChange }: { value: FormTheme; onChange: (t: FormTheme) => void }) {
  const set = (patch: { [K in keyof FormTheme]?: FormTheme[K] | undefined }) => {
    const next: Record<string, unknown> = { ...value, ...patch };
    for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === '') delete next[k];
    onChange(next as FormTheme);
  };
  const seg = <K extends 'radius' | 'density'>(key: K, options: Array<[NonNullable<FormTheme[K]>, string]>, fallback: string) => (
    <div className="vb-modes" role="radiogroup" aria-label={key}>
      {options.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={(value[key] ?? fallback) === v} className={`vb-mode${(value[key] ?? fallback) === v ? ' vb-mode-on' : ''}`} onClick={() => set({ [key]: v === fallback ? undefined : v } as { [K in keyof FormTheme]?: FormTheme[K] | undefined })}>
          {label}
        </button>
      ))}
    </div>
  );
  return (
    <div className="vb-theme">
      <div className="vb-theme-fields">
        <div className="vb-row">
          <span className="vb-row-label">Brand colour</span>
          <div className="vb-theme-swatches">
            {SWATCHES.map((c) => (
              <button key={c} type="button" className={`vb-theme-swatch${(value.primary ?? '#4f46e5') === c ? ' vb-on' : ''}`} style={{ background: c }} aria-label={`Use ${c}`} onClick={() => set({ primary: c === '#4f46e5' ? undefined : c })} />
            ))}
            <input type="color" aria-label="Pick any colour" value={/^#[0-9a-f]{6}$/i.test(value.primary ?? '') ? value.primary : '#4f46e5'} onChange={(e) => set({ primary: e.target.value })} />
          </div>
        </div>
        <div className="vb-row">
          <span className="vb-row-label">Corners</span>
          {seg('radius', [['none', 'Square'], ['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['round', 'Pill']], 'medium')}
        </div>
        <div className="vb-row">
          <span className="vb-row-label">Density</span>
          {seg('density', [['compact', 'Compact'], ['comfortable', 'Comfortable'], ['spacious', 'Spacious']], 'compact')}
          <span className="vb-hint">Compact suits back-office forms; spacious suits public pages.</span>
        </div>
        <label className="vb-row">
          <span className="vb-row-label">Font</span>
          <select className="vb-input" value={FONTS.some(([v]) => v === (value.font ?? '')) ? (value.font ?? '') : '__custom'} onChange={(e) => set({ font: e.target.value === '__custom' ? (value.font ?? 'system-ui') : e.target.value })}>
            {FONTS.map(([v, label]) => (
              <option key={label} value={v}>
                {label}
              </option>
            ))}
            <option value="__custom">Other…</option>
          </select>
          {!FONTS.some(([v]) => v === (value.font ?? '')) && <input className="vb-input vb-mono" value={value.font ?? ''} onChange={(e) => set({ font: e.target.value })} placeholder="Roboto, sans-serif" />}
          <span className="vb-hint">The app loads web fonts; this picks the family.</span>
        </label>
      </div>
      <div className="vb-theme-preview vf-form" style={themeStyle(value)} aria-label="Theme sample">
        <div className="vb-theme-card">
          <b>Sample</b>
          <label className="vf-label" htmlFor="vb-theme-input">
            Full name
          </label>
          <input id="vb-theme-input" className="vf-input form-control" defaultValue="Aisha Rahman" />
          <div className="vb-theme-actions">
            <button type="button" className="vf-btn btn btn-primary">
              Continue
            </button>
            <button type="button" className="vf-btn btn btn-secondary">
              Back
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
