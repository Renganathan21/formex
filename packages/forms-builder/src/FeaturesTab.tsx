import type { ComponentSchema, FeatureDescriptor, FeatureOption, FeatureSetting } from '@formx/forms-core';
import { toSetting } from '@formx/forms-core';
import { ScriptHelp } from './ScriptHelp.js';
import { ModeSwitch, type TabProps } from './tabs.js';

/**
 * The Features tab: every switchable behaviour the component declares (a grid's add / remove /
 * reorder, the Data Sheet's totals, …). Each can be left to the form / app defaults, switched on
 * or off, or tied to a rule; its options and before / after hooks are set here. Writes
 * component.formx.features; blank fields inherit.
 */

type Mode = 'inherit' | 'on' | 'off' | 'rule';

const featuresOf = (c: ComponentSchema) => ((c.formx as { features?: Record<string, unknown> } | undefined)?.features ?? {}) as Record<string, unknown>;

export function FeaturesTab({ c, set, ctx, descriptors }: TabProps & { descriptors: FeatureDescriptor[] }) {
  const all = featuresOf(c);
  const write = (name: string, setting: FeatureSetting | undefined) => {
    const next = { ...all };
    // Blank options inherit; an empty rule keeps the switch on "When…" while it is being typed.
    const clean = setting ? Object.fromEntries(Object.entries(setting).filter(([k, v]) => v !== undefined && (v !== '' || k === 'enabled'))) : {};
    if (Object.keys(clean).length) next[name] = clean;
    else delete next[name];
    const formx = { ...((c.formx as Record<string, unknown> | undefined) ?? {}) };
    if (Object.keys(next).length) formx.features = next;
    else delete formx.features;
    set({ formx } as Partial<ComponentSchema>);
  };

  if (!descriptors.length) return <p className="vb-hint vb-note">This component has no switchable features.</p>;
  return (
    <div className="vb-features">
      <p className="vb-hint">
        Leave a setting blank to use the form or app default. Rules use the usual script variables; for row features (remove) <code>row</code> is that row.
      </p>
      {descriptors.map((d) => (
        <FeatureCard key={d.name} d={d} c={c} setting={toSetting(all[d.name] as never) ?? {}} onChange={(s) => write(d.name, s)} now={ctx.engine?.feature(ctx.evalPath, d.name)?.enabled} />
      ))}
    </div>
  );
}

function FeatureCard({ d, c, setting, onChange, now }: { d: FeatureDescriptor; c: ComponentSchema; setting: FeatureSetting; onChange: (s: FeatureSetting) => void; now: boolean | undefined }) {
  const en = setting.enabled;
  const mode: Mode = en === undefined ? 'inherit' : en === true ? 'on' : en === false ? 'off' : 'rule';
  const inherited = toSetting(d.fromSchema?.(c) as never) ?? {};
  // undefined clears a key back to "inherit" (write() drops undefined values).
  const update = (patch: Record<string, unknown>) => onChange({ ...setting, ...patch } as FeatureSetting);
  const ruleText = typeof en === 'string' ? en : en && typeof en === 'object' ? JSON.stringify(en) : '';
  const fromProps = inherited.enabled === undefined ? null : inherited.enabled === false ? 'off' : inherited.enabled === true ? 'on' : 'a rule';
  return (
    <fieldset className="vb-fs vb-feature">
      <legend>
        {d.label}
        {d.perRow && mode === 'rule' ? (
          <span className="vb-feature-now">Checked per row</span>
        ) : (
          now !== undefined && <span className={`vb-feature-now${now ? ' vb-feature-on' : ''}`}>{now ? 'On now' : 'Off now'}</span>
        )}
      </legend>
      {d.description && <p className="vb-hint">{d.description}</p>}
      <ModeSwitch
        value={mode}
        options={[
          ['inherit', `Default${fromProps ? ` (Form.io settings: ${fromProps})` : d.default === false ? ' (off)' : ' (on)'}`],
          ['on', 'On'],
          ['off', 'Off'],
          ['rule', 'When…'],
        ]}
        onChange={(m) => update({ enabled: m === 'inherit' ? undefined : m === 'on' ? true : m === 'off' ? false : ruleText || d.examples?.rule || '!data.locked' })}
      />
      {mode === 'rule' && (
        <>
          <textarea
            className="vb-input vb-mono vb-code"
            rows={2}
            spellCheck={false}
            aria-label={`${d.label} rule`}
            value={ruleText}
            onChange={(e) => {
              const v = e.target.value;
              let parsed: unknown = v;
              if (v.trim().startsWith('{')) {
                try {
                  parsed = JSON.parse(v);
                } catch {
                  parsed = v;
                }
              }
              update({ enabled: parsed as FeatureSetting['enabled'] });
            }}
          />
          <p className="vb-hint">An expression (<code>data.total &gt; 0</code>), code that sets <code>result</code>, or JSON Logic.</p>
          <ScriptHelp returns="result" />
        </>
      )}
      {(d.options ?? []).length > 0 && (
        <div className="vb-feature-options">
          {d.options!.map((o) => (
            <OptionInput key={o.key} o={o} value={setting[o.key]} inherited={inherited[o.key] ?? o.default} onChange={(v) => update({ [o.key]: v })} />
          ))}
        </div>
      )}
      {(d.hooks ?? []).map((phase) => (
        <div key={phase} className="vb-row">
          <span className="vb-row-label">{phase === 'before' ? 'Before (can stop it)' : 'After'}</span>
          <textarea
            className="vb-input vb-mono vb-code"
            rows={3}
            spellCheck={false}
            aria-label={`${d.label}: ${phase} hook`}
            placeholder={d.examples?.[phase] ?? (phase === 'before' ? "return data.locked ? 'The form is locked' : true;" : "instance.emit('done', params);")}
            value={typeof setting[phase] === 'string' ? (setting[phase] as string) : setting[phase] ? JSON.stringify(setting[phase]) : ''}
            onChange={(e) => update({ [phase]: e.target.value || undefined })}
          />
          {d.params && <span className="vb-hint">params: {d.params}</span>}
          <ScriptHelp returns={phase === 'before' ? 'verdict' : 'none'} />
        </div>
      ))}
    </fieldset>
  );
}

function OptionInput({ o, value, inherited, onChange }: { o: FeatureOption; value: unknown; inherited: unknown; onChange: (v: unknown) => void }) {
  const placeholder = inherited === undefined || inherited === '' ? '' : String(inherited);
  const label = <span className="vb-row-label">{o.label}</span>;
  const hint = o.description ? <span className="vb-hint">{o.description}</span> : null;
  if (o.type === 'boolean') {
    return (
      <label className="vb-row">
        {label}
        <select className="vb-input" value={value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value === 'true')}>
          <option value="">Default ({inherited ? 'yes' : 'no'})</option>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>
        {hint}
      </label>
    );
  }
  if (o.type === 'code') {
    // JSON that parses to an object is stored as an object; anything else as JavaScript.
    const text = value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    return (
      <label className="vb-row vb-feature-code">
        {label}
        <textarea
          className="vb-input vb-mono vb-code"
          rows={3}
          spellCheck={false}
          placeholder={placeholder || '{ "status": "Open" }'}
          value={text}
          onChange={(e) => {
            const v = e.target.value;
            if (!v.trim()) return onChange(undefined);
            try {
              const parsed: unknown = JSON.parse(v);
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return onChange(parsed);
            } catch {
              // not JSON: JavaScript
            }
            onChange(v);
          }}
        />
        {hint}
      </label>
    );
  }
  if (o.type === 'select') {
    return (
      <label className="vb-row">
        {label}
        <select className="vb-input" value={value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}>
          <option value="">Default{placeholder ? ` (${o.choices?.find((ch) => String(ch.value) === placeholder)?.label ?? placeholder})` : ''}</option>
          {(o.choices ?? []).map((ch) => (
            <option key={String(ch.value)} value={String(ch.value)}>
              {ch.label}
            </option>
          ))}
        </select>
        {hint}
      </label>
    );
  }
  return (
    <label className="vb-row">
      {label}
      <input
        className="vb-input"
        type={o.type === 'number' ? 'number' : 'text'}
        value={value === undefined ? '' : String(value)}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value === '' ? undefined : o.type === 'number' ? Number(e.target.value) : e.target.value)}
      />
      {hint}
    </label>
  );
}
