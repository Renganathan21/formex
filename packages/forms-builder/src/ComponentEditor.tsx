import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { pathSuggestions } from './path-suggestions.js';
import { createFormEngine, type CodeBlockSchema, type ComponentSchema, type FormEngine, type FormSchema } from '@formx/forms-core';
import type { BuilderPermissions } from './CodeEditor.js';
import { Form, type ReactComponentRegistry } from '@formx/forms-react';
import { referenceableFields, updateAt, walk, type WalkEntry } from './model.js';
import { ApiTab, ConditionalTab, DataTab, DisplayTab, JsonTab, LayoutTab, LogicTab, ValidationTab, type TabContext } from './tabs.js';
import { ToastHost } from './toast.js';
import { FeaturesTab } from './FeaturesTab.js';
import { editFormOf, SettingsForm } from './SettingsForm.js';
import { useSettled } from './settle.js';

import { IconClose, IconDialog, IconPanelRight } from '@formx/forms-react';
/** How long the editor's preview and rule results wait after the last change. */
const PREVIEW_PAUSE_MS = 200;

/**
 * The component settings editor (Form.io's edit form): tabs on the left, a live preview of
 * the component on the right. Shown as a modal dialog or as a right-side overlay panel; the
 * builder decides (`editor` prop) and the user can switch. Edits go to a draft until Save.
 */
export type EditorPresentation = 'modal' | 'drawer';
export type EditorTab = 'display' | 'data' | 'validation' | 'api' | 'conditional' | 'logic' | 'layout' | 'features' | 'json' | `custom:${string}`;

export interface ComponentEditorProps {
  entry: WalkEntry;
  form: FormSchema;
  registry: ReactComponentRegistry;
  sampleData: Record<string, unknown>;
  presentation: EditorPresentation;
  initialTab?: EditorTab;
  /** A component just dropped from the palette: Cancel removes it again (Form.io behaviour). */
  isNew?: boolean;
  onSave: (next: ComponentSchema) => void;
  onCancel: () => void;
  onRemove: () => void;
  onPresentationChange: (p: EditorPresentation) => void;
  /** Tabs the builder hides for every component (BuilderFeatures.tabs, json). */
  hiddenTabs?: EditorTab[];
  /** false hides Remove. */
  allowRemove?: boolean;
  /** false hides the dialog / side panel switch. */
  allowSwitch?: boolean;
  /** What the user may do with code blocks. */
  permissions?: BuilderPermissions;
}

export function ComponentEditor(p: ComponentEditorProps) {
  const [draft, setDraft] = useState<ComponentSchema>(p.entry.c);
  const [tab, setTab] = useState<EditorTab>(p.initialTab ?? 'display');
  const set = (patch: Partial<ComponentSchema>) => setDraft((d) => ({ ...d, ...patch }));

  // Rules are evaluated against the whole form with the draft applied, on the sample data.
  // The rule results and the preview follow the draft once typing pauses (one engine per pause, not per key).
  const settled = useSettled(draft, PREVIEW_PAUSE_MS);
  const formWithDraft = useMemo(() => updateAt(p.form, p.entry.at, settled), [p.form, p.entry.at, settled]);
  const engine = useMemo<FormEngine | null>(() => {
    try {
      return createFormEngine(formWithDraft, { data: structuredClone(p.sampleData), registry: p.registry.core, onExpressionError: () => undefined, onLoop: () => undefined });
    } catch {
      return null;
    }
  }, [formWithDraft, p.sampleData, p.registry]);

  const entries = useMemo(() => walk(formWithDraft), [formWithDraft]);
  // One list of every data path and page key: the path picker's suggestions in every path setting.
  const pathList = `vb-paths-${useId().replace(/:/g, '')}`;
  const paths = useMemo(() => pathSuggestions(formWithDraft, entries), [formWithDraft, entries]);
  const self = entries.find((e) => e.c.id === draft.id) ?? p.entry;
  const gridEntry = self.grid ? entries.find((e) => e.c.id === self.grid!.id) : undefined;
  let evalPath = self.tplPath;
  if (gridEntry) {
    const rows = engine?.getValue(gridEntry.tplPath);
    evalPath = Array.isArray(rows) && rows.length ? `${gridEntry.tplPath}[0].${self.path}` : gridEntry.tplPath;
  }
  const ctx: TabContext = {
    fields: referenceableFields(formWithDraft, self.at).filter((f) => f.ref !== `data.${self.path}` && f.ref !== `row.${self.path}`),
    engine,
    evalPath,
    keyTaken: (k) => entries.some((e) => e.c.key === k && e.c.id !== draft.id),
    rowSiblings: (self.grid?.components ?? []) as ComponentSchema[],
    inGrid: !!self.grid,
    ...(p.permissions ? { permissions: p.permissions } : {}),
    pathList,
    ...(self.grid ? { gridLabel: String(self.grid.label ?? self.grid.key) } : {}),
    formClasses: [...new Set(entries.flatMap((e) => String(e.c.customClass ?? '').split(/\s+/).filter(Boolean)))].sort(),
  };

  const featureList = p.registry.core.get(draft.type).features ?? [];
  // A component's own settings (defineComponent editForm): extra tabs, fields added to built-in tabs, hidden tabs.
  const editForm = useMemo(() => editFormOf(p.registry.get(draft.type)), [p.registry, draft.type]);
  const hidden = new Set<string>([...editForm.hide, ...(p.hiddenTabs ?? [])]);
  // Every Form.io edit-form tab, for every component; a tab that does not apply says so.
  const tabs: Array<[EditorTab, string, boolean]> = [
    ['display', 'Display', true],
    ...editForm.tabs.map((t): [EditorTab, string, boolean] => [`custom:${t.key}`, t.label, true]),
    ['data', 'Data', true],
    ['validation', 'Validation', true],
    ['api', 'API', true],
    ['conditional', 'Conditional', true],
    ['logic', 'Logic', true],
    ['layout', 'Layout', true],
    // Only for components that declare switchable features (grids, the Data Sheet, …).
    ['features', 'Features', featureList.length > 0],
    ['json', 'JSON', true],
  ];
  const visible = tabs.filter((t) => t[2] && !hidden.has(t[0]));
  const current = visible.some((t) => t[0] === tab) ? tab : (visible[0]?.[0] ?? 'json');
  const customTab = current.startsWith('custom:') ? editForm.tabs.find((t) => `custom:${t.key}` === current) : undefined;
  const added = editForm.add[current as keyof typeof editForm.add];
  const dot = (t: EditorTab) =>
    (t === 'conditional' && (draft.conditional?.json || draft.conditional?.when || draft.customConditional)) ||
    (t === 'data' && draft.calculateValue) ||
    (t === 'logic' && draft.logic?.length) ||
    (t === 'validation' && (draft.validate?.required || draft.validate?.custom || draft.validate?.json)) ||
    (t === 'layout' && (draft.formx as { layout?: unknown } | undefined)?.layout) ||
    (t === 'features' && (draft.formx as { features?: unknown } | undefined)?.features);

  const [saveError, setSaveError] = useState('');
  // Code blocks are compiled and hashed at save (spec 15.3); a block that does not compile is not saved.
  const save = async () => {
    if (draft.type !== 'formxCode' && draft.type !== 'formxReact') return p.onSave(draft);
    try {
      const { prepareCodeBlock } = await import('./code-compile.js');
      p.onSave((await prepareCodeBlock(draft as CodeBlockSchema)).block);
    } catch (err) {
      setSaveError(`Not saved: the code does not compile. ${err instanceof Error ? err.message : String(err)}`);
    }
  };
  // The key handler calls the latest save (it changes with the draft).
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') p.onCancel();
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void saveRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p, draft]);

  const title = String(draft.label ?? draft.title ?? draft.legend ?? draft.key);
  const typeTitle = p.registry.get(draft.type)?.builder?.title ?? draft.type;
  const tabProps = { c: draft, set, ctx };

  // The single-component preview ignores conditions that depend on the rest of the form.
  const previewSchema = useMemo<FormSchema>(() => ({ components: [{ ...settled, conditional: {}, customConditional: '', hidden: false } as ComponentSchema] }), [settled]);
  const previewData = useMemo(() => (engine ? structuredClone(engine.getData()) : p.sampleData), [engine, p.sampleData]);

  const body = (
    <>
      <datalist id={pathList}>
        {paths.map((x) => (
          <option key={x.value} value={x.value} label={x.label} />
        ))}
      </datalist>
      <header className="vb-ed-head">
        <div>
          <div className="vb-ed-title">
            {typeTitle} component{p.isNew ? ' — new' : ''}
          </div>
          <div className="vb-muted">
            {title} · <code>{self.tplPath || draft.key}</code>
            {self.grid && <> · column of {String(self.grid.label ?? self.grid.key)}</>}
          </div>
        </div>
        <div className="vb-ed-head-actions">
          {p.allowSwitch !== false && (
            <button type="button" className="vb-btn vb-small" onClick={() => p.onPresentationChange(p.presentation === 'modal' ? 'drawer' : 'modal')} title="Switch between dialog and side panel">
              {p.presentation === 'modal' ? <><IconPanelRight /> Side panel</> : <><IconDialog /> Dialog</>}
            </button>
          )}
          <button type="button" className="vb-icon-btn" aria-label="Close" onClick={p.onCancel}>
            <IconClose />
          </button>
        </div>
      </header>
      <div className="vb-ed-main">
        <div className="vb-ed-settings">
          <div className="vb-tabs" role="tablist" aria-label="Settings">
            {visible.map(([t, label]) => (
              <button key={t} type="button" role="tab" aria-selected={current === t} className={`vb-tab${current === t ? ' vb-tab-on' : ''}`} onClick={() => setTab(t)}>
                {label}
                {dot(t) ? <span className="vb-tab-dot" aria-label="(configured)" /> : null}
              </button>
            ))}
          </div>
          <div className="vb-ed-body" key={current}>
            {current === 'display' && <DisplayTab {...tabProps} />}
            {current === 'data' && <DataTab {...tabProps} />}
            {current === 'validation' && <ValidationTab {...tabProps} />}
            {current === 'api' && <ApiTab {...tabProps} />}
            {current === 'conditional' && <ConditionalTab {...tabProps} />}
            {current === 'logic' && <LogicTab {...tabProps} />}
            {current === 'layout' && <LayoutTab {...tabProps} />}
            {current === 'features' && <FeaturesTab {...tabProps} descriptors={featureList} />}
            {customTab && <SettingsForm components={customTab.components} c={draft} set={set} registry={p.registry} />}
            {added && added.length > 0 && (
              <section className="vb-section vb-settings-added">
                <div className="vb-section-title">{typeTitle} settings</div>
                <SettingsForm components={added} c={draft} set={set} registry={p.registry} />
              </section>
            )}
            {current === 'json' && (
              <JsonTab
                c={draft}
                onReplace={(next) => setDraft(next)}
              />
            )}
          </div>
        </div>
        <details className="vb-ed-preview" aria-label="Component preview" open={p.presentation === 'modal' || undefined}>
          <summary className="vb-section-title">Preview</summary>
          <div className="vb-ed-preview-box">
            {/* The whole form's computed data (draft applied), so calculations see their inputs. */}
            <Form schema={previewSchema} registry={p.registry} data={previewData} />
          </div>
          <p className="vb-hint">Live, with the sample data. Conditions that depend on other fields are ignored here; the result line in each tab shows them.</p>
        </details>
      </div>
      <footer className="vb-ed-foot">
        {p.allowRemove !== false && (
          <button type="button" className="vb-btn vb-danger-btn" onClick={p.onRemove}>
            Remove
          </button>
        )}
        <span className="vb-muted vb-grow">Ctrl+Enter saves · Esc cancels</span>
        <button type="button" className="vb-btn" onClick={p.onCancel}>
          Cancel
        </button>
        {saveError && (
          <span className="vb-err-text" role="alert">
            {saveError}
          </span>
        )}
        <button type="button" className="vb-btn vb-primary" onClick={() => void save()}>
          Save
        </button>
      </footer>
    </>
  );

  if (p.presentation === 'drawer') {
    return (
      <ToastHost>
        <div className="vb-drawer" role="dialog" aria-label={`Edit ${title}`}>
          {body}
        </div>
      </ToastHost>
    );
  }
  return (
    <ToastHost>
      <div className="vb-backdrop" onMouseDown={(e) => e.target === e.currentTarget && p.onCancel()}>
        <div className="vb-modal" role="dialog" aria-modal="true" aria-label={`Edit ${title}`}>
          {body}
        </div>
      </div>
    </ToastHost>
  );
}
