/**
 * The builder's Checks view (lint + dependency inspector), Test lab view (scenarios, API mocks,
 * behaviour tests) and the review shown before save (schema diff, problems, failing tests).
 * Loaded on first use, like the component editor.
 */
import { useMemo, useState } from 'react';
import type { FormSchema, RenderMode } from '@formx/forms-core';
import { HoistedStyle } from '@formx/forms-react';
import { analyzeForm, SLOT_LABELS, type FormAnalysis, type LintIssue } from './analysis.js';
import { diffForms, showValue, type FormChange } from './diff.js';
import { describeExpectation, describeStep, labToVitest, recordTest, runLabTests, type BuilderLab, type LabResult, type LabScenario, type LabTest } from './lab.js';
import type { PreviewCall } from './preview-fetch.js';

const CSS = `
.vb-checks { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 16px; padding: 14px; overflow: auto; align-content: start; }
.vb-card { background: #fff; border: 1px solid var(--b-border); border-radius: 8px; padding: 12px 14px; display: grid; gap: 8px; align-content: start; min-width: 0; }
.vb-card > h3 { margin: 0; font-size: 14px; display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; }
.vb-issue { font: inherit; text-align: left; display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: 10px; padding: 8px 10px; border: 1px solid var(--b-border); border-radius: 6px; background: #fff; color: var(--b-text); cursor: pointer; }
.vb-issue:hover { border-color: var(--b-primary); }
.vb-sev { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .03em; border-radius: 4px; padding: 2px 6px; justify-self: start; align-self: start; }
.vb-sev-error, .vb-fail { background: #fdecec; color: var(--b-danger); }
.vb-sev-warning { background: var(--b-warn-soft); color: var(--b-warn); }
.vb-sev-info { background: var(--b-primary-soft); color: var(--b-primary); }
.vb-pass { background: #e6f5ee; color: #0a6b45; }
.vb-deps dl { margin: 0; display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 4px 12px; }
.vb-deps dt { color: var(--b-muted); }
.vb-deps dd { margin: 0; }
.vb-chip { display: inline-block; font-size: 12px; border: 1px solid var(--b-border); border-radius: 999px; padding: 1px 8px; margin: 0 4px 4px 0; background: var(--b-bg); }
.vb-chip-missing { border-color: var(--b-danger); color: var(--b-danger); background: #fff; }
.vb-lab { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; padding: 14px; overflow: auto; align-content: start; }
.vb-row-list { display: grid; gap: 6px; }
.vb-lab-item { border: 1px solid var(--b-border); border-radius: 6px; padding: 8px 10px; display: grid; gap: 6px; }
.vb-lab-item.vb-on { border-color: var(--b-primary); box-shadow: 0 0 0 1px var(--b-primary); }
.vb-lab-head { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.vb-lab-head > b { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.vb-inline { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.vb-inline > .vb-input { flex: 1 1 160px; min-width: 0; }
.vb-lab ol, .vb-lab ul, .vb-review ul { margin: 0; padding-left: 18px; display: grid; gap: 2px; }
.vb-code { width: 100%; min-height: 160px; font: 12px/1.45 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; box-sizing: border-box; }
.vb-err-text { color: var(--b-danger); font-size: 12px; }
.vb-calls { font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; display: grid; gap: 2px; max-height: 180px; overflow: auto; }
.vb-review { display: grid; gap: 12px; align-content: start; padding: 14px 18px; overflow: auto; max-height: 60vh; }
.vb-review h4 { margin: 0; font-size: 13px; }
.vb-change { border-left: 3px solid var(--b-border); padding: 2px 0 2px 10px; display: grid; gap: 2px; }
.vb-change-added { border-color: #0a6b45; }
.vb-change-removed { border-color: var(--b-danger); }
.vb-change-moved { border-color: var(--b-sync); }
.vb-change-changed, .vb-change-form { border-color: var(--b-calc); }
.vb-setting { font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow-wrap: anywhere; }
.vb-setting del { color: var(--b-danger); }
.vb-setting ins { color: #0a6b45; text-decoration: none; }
@media (max-width: 900px) { .vb-checks, .vb-lab { grid-template-columns: 1fr; } }
`;
const Style = () => <HoistedStyle id="formx-builder-lab" css={CSS} />;

const SEVERITY_WORD = { error: 'Error', warning: 'Warning', info: 'Note' } as const;
/** "1 step", "3 steps". */
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ------------------------------------------------------------------ Checks

export function ChecksView({ form, selectedId, onPick, onSelect }: { form: FormSchema; selectedId: string | null; onPick: (id: string) => void; onSelect: (id: string) => void }) {
  const analysis = useMemo(() => analyzeForm(form), [form]);
  const { issues } = analysis;
  const counts = { error: 0, warning: 0, info: 0 };
  for (const i of issues) counts[i.severity]++;
  const options = [...analysis.components.values()].filter((c) => c.path || c.reads.length);
  const current = selectedId && analysis.components.has(selectedId) ? selectedId : (options[0]?.id ?? '');
  return (
    <section className="vb-rules" aria-label="Checks">
      <Style />
      <div className="vb-preview-bar">
        <b>Checks</b>
        <span className="vb-muted">
          {count(counts.error, 'error')} · {count(counts.warning, 'warning')} · {count(counts.info, 'note')}
        </span>
      </div>
      <div className="vb-checks">
        <div className="vb-card">
          <h3>Problems</h3>
          {!issues.length && <p className="vb-muted">No problems found: keys are unique, every rule reads fields the form has, and calculations do not go in circles.</p>}
          {issues.map((i, n) => (
            <IssueRow key={n} issue={i} onPick={onPick} />
          ))}
        </div>
        <div className="vb-card vb-deps">
          <h3>Dependencies</h3>
          <label className="vb-inline">
            <span className="vb-muted">Component</span>
            <select className="vb-input" value={current} onChange={(e) => onSelect(e.target.value)} aria-label="Component to inspect">
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                  {c.path ? ` (${c.path})` : ''}
                </option>
              ))}
            </select>
          </label>
          {current && <Inspector analysis={analysis} id={current} onPick={onPick} onSelect={onSelect} />}
        </div>
      </div>
    </section>
  );
}

function IssueRow({ issue, onPick }: { issue: LintIssue; onPick: (id: string) => void }) {
  return (
    <button type="button" className="vb-issue" onClick={() => onPick(issue.id)} title="Open this component's settings">
      <span className={`vb-sev vb-sev-${issue.severity}`}>{SEVERITY_WORD[issue.severity]}</span>
      <span>{issue.message}</span>
    </button>
  );
}

function Inspector({ analysis, id, onPick, onSelect }: { analysis: FormAnalysis; id: string; onPick: (id: string) => void; onSelect: (id: string) => void }) {
  const c = analysis.components.get(id)!;
  const fieldChip = (path: string) => {
    const fid = analysis.fieldAt.get(path);
    const f = fid ? analysis.components.get(fid) : undefined;
    return (
      <button key={path} type="button" className="vb-chip vb-link" onClick={() => fid && onSelect(fid)} title={path}>
        {f?.label ?? path}
      </button>
    );
  };
  return (
    <dl>
      <dt>Data path</dt>
      <dd>{c.path ? <code>{c.path}</code> : <span className="vb-muted">none (layout)</span>}</dd>
      {c.reads.map((r, i) => (
        <div key={i} style={{ display: 'contents' }}>
          <dt>{SLOT_LABELS[r.slot]} reads</dt>
          <dd>
            {r.fields.map(fieldChip)}
            {r.missing.map((m) => (
              <span key={m} className="vb-chip vb-chip-missing" title="No field holds this data">
                {m} (missing)
              </span>
            ))}
            {r.anything && <span className="vb-chip">any field (JavaScript)</span>}
            {!r.fields.length && !r.missing.length && !r.anything && <span className="vb-muted">no fields</span>}
          </dd>
        </div>
      ))}
      {!c.reads.length && (
        <>
          <dt>Reads</dt>
          <dd className="vb-muted">no rules on this component</dd>
        </>
      )}
      <dt>Read by</dt>
      <dd>
        {c.readBy.length ? (
          c.readBy.map((r) => (
            <button key={`${r.id}:${r.slot}`} type="button" className="vb-chip vb-link" onClick={() => onSelect(r.id)}>
              {analysis.components.get(r.id)?.label} · {SLOT_LABELS[r.slot].toLowerCase()}
            </button>
          ))
        ) : (
          <span className="vb-muted">nothing reads it</span>
        )}
      </dd>
      <dt />
      <dd>
        <button type="button" className="vb-btn vb-small" onClick={() => onPick(id)}>
          Open settings
        </button>
      </dd>
    </dl>
  );
}

// ------------------------------------------------------------------ Test lab

export interface LabViewProps {
  form: FormSchema;
  lab: BuilderLab;
  onLab: (lab: BuilderLab) => void;
  /** The preview's data and mode now. */
  previewData: Record<string, unknown>;
  previewMode: RenderMode;
  /** The scenario loaded in the preview, if any. */
  activeScenario: string | null;
  onLoadScenario: (s: LabScenario | null) => void;
  calls: PreviewCall[];
}

const newLabId = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function LabView({ form, lab, onLab, previewData, previewMode, activeScenario, onLoadScenario, calls }: LabViewProps) {
  const [name, setName] = useState('');
  const [testName, setTestName] = useState('');
  const [results, setResults] = useState<LabResult[] | null>(null);
  const [editing, setEditing] = useState<{ kind: 'scenario' | 'test'; id: string; text: string; error?: string } | null>(null);
  const active = lab.scenarios.find((s) => s.id === activeScenario) ?? null;
  const resultOf = (id: string) => results?.find((r) => r.id === id);

  const saveScenario = () => {
    const s: LabScenario = { id: newLabId('s'), name: name.trim() || `Scenario ${lab.scenarios.length + 1}`, data: structuredClone(previewData), mode: previewMode };
    onLab({ ...lab, scenarios: [...lab.scenarios, s] });
    onLoadScenario(s);
    setName('');
  };
  const record = () => {
    const t = recordTest(form, active?.data ?? {}, previewData, { name: testName.trim() || `Test ${lab.tests.length + 1}`, ...(active ? { scenario: active.id } : {}) });
    onLab({ ...lab, tests: [...lab.tests, t] });
    setTestName('');
    setResults(null);
  };
  const run = () => setResults(runLabTests(form, lab));
  const exportFile = () => {
    const blob = new Blob([labToVitest(lab)], { type: 'text/typescript' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'form.behaviour.test.ts';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 0);
  };
  const applyEdit = () => {
    if (!editing) return;
    try {
      const value = JSON.parse(editing.text) as LabScenario | LabTest;
      if (!value || typeof value !== 'object') throw new Error('Expected an object.');
      if (editing.kind === 'scenario') {
        const s = value as LabScenario;
        if (!s.data || typeof s.data !== 'object') throw new Error('A scenario needs "data": { … }.');
        onLab({ ...lab, scenarios: lab.scenarios.map((x) => (x.id === editing.id ? { ...s, id: editing.id } : x)) });
        if (activeScenario === editing.id) onLoadScenario({ ...s, id: editing.id });
      } else {
        const t = value as LabTest;
        if (!Array.isArray(t.steps) || !Array.isArray(t.expect)) throw new Error('A test needs "steps": [ … ] and "expect": [ … ].');
        onLab({ ...lab, tests: lab.tests.map((x) => (x.id === editing.id ? { ...t, id: editing.id } : x)) });
        setResults(null);
      }
      setEditing(null);
    } catch (e) {
      setEditing({ ...editing, error: e instanceof Error ? e.message : String(e) });
    }
  };
  const edit = (kind: 'scenario' | 'test', item: LabScenario | LabTest) => {
    const { id, ...rest } = item;
    setEditing({ kind, id, text: JSON.stringify(rest, null, 2) });
  };
  const editor = (id: string) =>
    editing?.id === id && (
      <div className="vb-row-list">
        <textarea className="vb-input vb-code" value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} aria-label={editing.kind === 'scenario' ? 'Scenario JSON' : 'Test JSON'} spellCheck={false} />
        {editing.error && <span className="vb-err-text">{editing.error}</span>}
        <div className="vb-inline">
          <button type="button" className="vb-btn vb-small vb-primary" onClick={applyEdit}>
            Apply
          </button>
          <button type="button" className="vb-btn vb-small" onClick={() => setEditing(null)}>
            Cancel
          </button>
        </div>
      </div>
    );
  const passed = results?.filter((r) => r.pass).length ?? 0;

  return (
    <section className="vb-rules" aria-label="Test lab">
      <Style />
      <div className="vb-preview-bar">
        <b>Test lab</b>
        <span className="vb-muted">scenarios and behaviour tests are kept beside the form, never in the published schema</span>
      </div>
      <div className="vb-lab">
        <div className="vb-card">
          <h3>Scenarios</h3>
          <p className="vb-muted">A scenario is named data for the preview, with API mocks. Fill in the preview, then save it here.</p>
          <div className="vb-inline">
            <input className="vb-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="New quote, USD, 600 rows…" aria-label="Scenario name" />
            <button type="button" className="vb-btn" onClick={saveScenario}>
              Save preview data
            </button>
          </div>
          <div className="vb-row-list">
            {lab.scenarios.map((s) => (
              <div key={s.id} className={`vb-lab-item${s.id === activeScenario ? ' vb-on' : ''}`}>
                <div className="vb-lab-head">
                  <b>{s.name}</b>
                  <span className="vb-muted">
                    {s.mode ?? 'create'} · {count((s.mocks ?? []).length, 'mock')}
                  </span>
                  <button type="button" className="vb-btn vb-small" onClick={() => onLoadScenario(s.id === activeScenario ? null : s)} aria-pressed={s.id === activeScenario}>
                    {s.id === activeScenario ? 'In preview' : 'Load in preview'}
                  </button>
                  <button type="button" className="vb-btn vb-small" onClick={() => edit('scenario', s)} aria-label={`Edit ${s.name}`}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="vb-btn vb-small"
                    aria-label={`Delete ${s.name}`}
                    onClick={() => {
                      onLab({ ...lab, scenarios: lab.scenarios.filter((x) => x.id !== s.id) });
                      if (s.id === activeScenario) onLoadScenario(null);
                    }}
                  >
                    Delete
                  </button>
                </div>
                {editor(s.id)}
              </div>
            ))}
          </div>
          <h3>Preview requests</h3>
          <p className="vb-muted">GET requests go to the API unless a mock answers them. Other methods are never sent from the preview.</p>
          {calls.length ? (
            <div className="vb-calls" role="log" aria-label="Preview requests">
              {calls.map((c, i) => (
                <span key={i}>
                  {c.outcome === 'blocked' ? '⛔' : c.outcome === 'mocked' ? '◆' : '→'} {c.method} {c.url} · {c.outcome} {c.status}
                </span>
              ))}
            </div>
          ) : (
            <p className="vb-muted">No requests yet.</p>
          )}
        </div>

        <div className="vb-card">
          <h3>
            Behaviour tests
            {results && (
              <span className={`vb-sev ${passed === results.length ? 'vb-pass' : 'vb-fail'}`}>
                {passed} of {results.length} pass
              </span>
            )}
          </h3>
          <p className="vb-muted">
            Record: load a scenario, change fields in the preview, then record. The steps are your edits; the expectations are the calculated values now.
            {active ? ` Starts from "${active.name}".` : ' Starts from an empty form (no scenario loaded).'}
          </p>
          <div className="vb-inline">
            <input className="vb-input" value={testName} onChange={(e) => setTestName(e.target.value)} placeholder="ROE recalculates every line…" aria-label="Test name" />
            <button type="button" className="vb-btn" onClick={record}>
              Record from preview
            </button>
          </div>
          <div className="vb-inline">
            <button type="button" className="vb-btn vb-primary" onClick={run} disabled={!lab.tests.length}>
              Run tests
            </button>
            <button type="button" className="vb-btn" onClick={exportFile} disabled={!lab.tests.length}>
              Export to Vitest
            </button>
          </div>
          <div className="vb-row-list">
            {lab.tests.map((t) => {
              const r = resultOf(t.id);
              return (
                <div key={t.id} className="vb-lab-item">
                  <div className="vb-lab-head">
                    {r && <span className={`vb-sev ${r.pass ? 'vb-pass' : 'vb-fail'}`}>{r.pass ? 'Pass' : 'Fail'}</span>}
                    <b>{t.name}</b>
                    <button type="button" className="vb-btn vb-small" onClick={() => edit('test', t)} aria-label={`Edit ${t.name}`}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="vb-btn vb-small"
                      aria-label={`Delete ${t.name}`}
                      onClick={() => {
                        onLab({ ...lab, tests: lab.tests.filter((x) => x.id !== t.id) });
                        setResults(null);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                  <span className="vb-muted">
                    {t.scenario ? `from "${lab.scenarios.find((s) => s.id === t.scenario)?.name ?? 'deleted scenario'}"` : 'from an empty form'} · {count(t.steps.length, 'step')} · {count(t.expect.length, 'check')}
                  </span>
                  {r && !r.pass && (
                    <ul>
                      {r.failures.map((f, i) => (
                        <li key={i} className="vb-err-text">
                          {f}
                        </li>
                      ))}
                    </ul>
                  )}
                  {editing?.id !== t.id && t.steps.length + t.expect.length <= 8 && (
                    <ol>
                      {t.steps.map((s, i) => (
                        <li key={`s${i}`}>{describeStep(s)}</li>
                      ))}
                      {t.expect.map((e, i) => (
                        <li key={`e${i}`}>expect {describeExpectation(e)}</li>
                      ))}
                    </ol>
                  )}
                  {editor(t.id)}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ Save review

export function SaveReview({ before, after, lab, onConfirm, onCancel, saving }: { before: FormSchema; after: FormSchema; lab: BuilderLab; onConfirm: () => void; onCancel: () => void; saving: boolean }) {
  const changes = useMemo(() => diffForms(before, after), [before, after]);
  const issues = useMemo(() => analyzeForm(after).issues.filter((i) => i.severity !== 'info'), [after]);
  const failing = useMemo(() => runLabTests(after, lab).filter((r) => !r.pass), [after, lab]);
  return (
    <div className="vb-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <Style />
      <div className="vb-modal vb-modal-medium" role="dialog" aria-modal="true" aria-label="Review changes before saving" onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
        <header className="vb-ed-head">
          <div className="vb-ed-title">Review changes before saving</div>
        </header>
        <div className="vb-review">
          {failing.length > 0 && (
            <div className="vb-card">
              <h4 className="vb-err-text">
                {failing.length} behaviour {failing.length === 1 ? 'test fails' : 'tests fail'} with these changes
              </h4>
              <ul>
                {failing.map((r) => (
                  <li key={r.id}>
                    <b>{r.name}</b>: {r.failures[0]}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {issues.length > 0 && (
            <div className="vb-card">
              <h4>{count(issues.length, 'problem')} found by the checks</h4>
              <ul>
                {issues.map((i, n) => (
                  <li key={n}>
                    <span className={`vb-sev vb-sev-${i.severity}`}>{SEVERITY_WORD[i.severity]}</span> {i.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <h4>{changes.length ? `${count(changes.length, 'change')} since the last save` : 'No changes since the last save'}</h4>
          {changes.map((c, i) => (
            <ChangeRow key={i} change={c} />
          ))}
        </div>
        <footer className="vb-ed-foot">
          <button type="button" className="vb-btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="vb-btn vb-primary" onClick={onConfirm} disabled={saving}>
            {saving ? 'Saving…' : failing.length || issues.some((i) => i.severity === 'error') ? 'Save anyway' : 'Save'}
          </button>
        </footer>
      </div>
    </div>
  );
}

function ChangeRow({ change: c }: { change: FormChange }) {
  const title =
    c.kind === 'form' ? 'Form settings' : c.kind === 'added' ? `Added "${c.label}" (${c.type}) in ${c.where}` : c.kind === 'removed' ? `Removed "${c.label}" (${c.type}) from ${c.where}` : c.kind === 'moved' ? `Moved "${c.label}": ${c.from} → ${c.to}` : `Changed "${c.label}" (${c.type})`;
  return (
    <div className={`vb-change vb-change-${c.kind}`}>
      <span>{title}</span>
      {(c.kind === 'changed' || c.kind === 'form') &&
        c.settings.map((s) => (
          <span key={s.path} className="vb-setting">
            {s.path}: <del>{showValue(s.before)}</del> → <ins>{showValue(s.after)}</ins>
          </span>
        ))}
    </div>
  );
}
