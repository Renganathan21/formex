/**
 * inlineEditFilterGrid (the app's "Filter Grid"), rebuilt on the Data Sheet. Same schema:
 * { type: "inlineEditFilterGrid", label, dataKey, editableInExport: [keys], gridSchema }.
 *
 * A button opens a dialog over the grid named by dataKey. The dialog works on a copy of its rows
 * (the app's two-phase design): view, search, filter, sort, delete rows, export to CSV / Excel,
 * and import a file with a review step, where only the editableInExport columns can change.
 * "Save changes" writes the rows back to the grid in one change; Cancel discards everything.
 */
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { defineComponent, Form, HoistedStyle, useFormContext, type ComponentRenderProps, type FormHandle } from '@formx/forms-react';
import { INTELICREATOR_CSS } from './styles.js';
import type { ComponentSchema, FormSchema } from '@formx/forms-core';

interface FilterGridSchema extends ComponentSchema {
  dataKey?: string;
  editableInExport?: string[];
}

const SHEET_KEY = 'rows';

function FilterGrid({ node, state }: ComponentRenderProps) {
  const ctx = useFormContext();
  const s = state.schema as FilterGridSchema;
  // The dialog's data, made once when it opens: a new object on each render would reload the sheet.
  const [open, setOpen] = useState<{ data: Record<string, unknown> } | null>(null);
  const [handle, setHandle] = useState<FormHandle | null>(null);
  const [dirty, setDirty] = useState(false);
  const target = s.dataKey ? ctx.engine.getNode(s.dataKey) : undefined;
  const title = String(s.label || 'Filter Grid');

  // The dialog's own form: the grid's columns as a Data Sheet. Editable: the columns listed in
  // editableInExport (also the only ones an import may change); everything else is shown as is.
  const sheetForm = useMemo<FormSchema | null>(() => {
    if (!target) return null;
    const editable = new Set(s.editableInExport ?? []);
    const columns = ((target.schema.components ?? []) as ComponentSchema[])
      .filter((c) => c && c.key && c.type !== 'button')
      .map((c) => {
        // Calculations read the whole form; here the values are shown as they are.
        const { calculateValue: _calc, logic: _logic, conditional: _cond, customConditional: _cc, validate: _v, ...rest } = c;
        return { ...rest, disabled: !editable.has(c.key) } as ComponentSchema;
      });
    return {
      components: [
        {
          type: 'formxDataSheet', key: SHEET_KEY, label: title, input: true, components: columns,
          formx: { features: { import: true, add: false, remove: true } },
        } as ComponentSchema,
      ],
    };
  }, [target, s.editableInExport, title]);

  const openDialog = () => {
    const rows = s.dataKey ? (ctx.engine.getValue(s.dataKey) as Array<Record<string, unknown>> | undefined) : undefined;
    setDirty(false);
    setOpen({ data: { [SHEET_KEY]: structuredClone(Array.isArray(rows) ? rows : []) } });
  };
  const save = () => {
    const rows = handle?.engine.getValue(SHEET_KEY);
    if (s.dataKey && Array.isArray(rows)) ctx.engine.setValue(s.dataKey, structuredClone(rows), { userEdit: true });
    setOpen(null);
  };

  const count = s.dataKey ? ((ctx.engine.getValue(s.dataKey) as unknown[] | undefined)?.length ?? 0) : 0;
  return (
    <div className="vic-filtergrid" data-key={node.key}>
      <HoistedStyle id="formx-intelicreator" css={INTELICREATOR_CSS} />
      <button type="button" className="vf-btn" onClick={openDialog} disabled={state.disabled || !target}>
        {title}
        {target ? ` (${count})` : ''}
      </button>
      {!target && <span className="vic-muted"> {s.dataKey ? `No grid "${s.dataKey}" in this form.` : 'Choose the grid it reviews (dataKey) in its settings.'}</span>}
      {open &&
        sheetForm &&
        createPortal(
          <div className="vf-form vic-portal">
            <div className="vf-modal-backdrop">
            <div className="vf-modal vic-filtergrid-dialog" role="dialog" aria-modal="true" aria-label={title}>
              <header className="vf-modal-head">
                <b>{title}</b>
                <span className="vic-muted">{(s.editableInExport ?? []).length ? `Changes allowed in: ${(s.editableInExport ?? []).join(', ')}` : 'Read-only columns; rows can be deleted'}</span>
              </header>
              <div className="vic-filtergrid-body">
                <Form
                  schema={sheetForm}
                  data={open.data}
                  registry={ctx.registry}
                  ref={setHandle}
                  onChange={(_d, meta) => {
                    // Edits, row deletions and imports; not the load-time calculations.
                    if (meta.source === 'user' || meta.source === 'rows' || meta.source === 'api') setDirty(true);
                  }}
                />
              </div>
              <footer className="vic-filtergrid-foot">
                <button type="button" className="vf-btn" onClick={() => setOpen(null)}>
                  {dirty ? 'Discard changes' : 'Close'}
                </button>
                <button type="button" className="vf-btn btn-primary" onClick={save} disabled={!dirty}>
                  Save changes
                </button>
              </footer>
            </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export const inlineEditFilterGridComponent = defineComponent({
  type: 'inlineEditFilterGrid',
  kind: 'content',
  schema: { label: 'Filter Grid', key: 'filterGrid', input: false, tableView: false, dataKey: '', gridSchema: {}, editableInExport: [] },
  render: FilterGrid,
  builder: { title: 'Inline Edit Filter Grid', group: 'data', icon: 'table', weight: 1, description: 'Review, filter, delete and import the rows of another grid' },
});
