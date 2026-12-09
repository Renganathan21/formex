/**
 * The import review: reads the chosen file, shows what would change (cells, new rows, rows
 * missing from the file, problems) and applies nothing until the user confirms; then applies
 * it as one batch (one change event, one undo step).
 * Loaded on demand the first time a user imports. Only type imports from the FormX packages,
 * so no shared code is split out of the sheet's first download.
 */
import { useEffect, useRef, useState } from 'react';
import type { FormEngine, SheetColumn } from '@formx/forms-core';
import { planImport, readTable, type CellText, type ImportPlan, type ImportTarget } from './import.js';

const CSS = `
.vf-sheet-import-back { position: fixed; inset: 0; z-index: 1000; background: rgba(15, 23, 42, 0.35); display: grid; place-items: center; padding: 16px; }
.vf-sheet-import { box-sizing: border-box; width: min(720px, 100%); max-height: min(640px, calc(100vh - 32px)); display: flex; flex-direction: column; background: var(--s-surface); color: var(--s-text); border: 1px solid var(--s-border); border-radius: var(--s-radius); box-shadow: 0 12px 32px rgba(15, 23, 42, 0.18); }
.vf-sheet-import-head { padding: 14px 16px; border-bottom: 1px solid var(--s-border); font-weight: 650; overflow-wrap: anywhere; }
.vf-sheet-import-body { flex: 1; overflow: auto; padding: 12px 16px; display: grid; gap: 12px; align-content: start; }
.vf-sheet-import-sum { margin: 0; padding-left: 18px; display: grid; gap: 4px; }
.vf-sheet-import-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.vf-sheet-import-table th, .vf-sheet-import-table td { text-align: left; padding: 4px 6px; border-bottom: 1px solid var(--s-grid); vertical-align: top; overflow-wrap: anywhere; }
.vf-sheet-import-table th { background: var(--s-head); font-weight: 600; position: sticky; top: 0; }
.vf-sheet-import-old { color: var(--s-muted); text-decoration: line-through; }
.vf-sheet-import-problems { color: var(--s-danger); }
.vf-sheet-import-foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--s-border); }
.vf-sheet-import h4 { margin: 0 0 6px; font-size: 13px; }
`;

const LIMIT = 200;

/** What the sheet hands the dialog. */
export interface ImportHost extends CellText {
  engine: FormEngine;
  gridPath: string;
  columns: SheetColumn[];
  rows: Array<Record<string, unknown> | undefined>;
  rowHeader: string;
  cellPath(row: number, col: SheetColumn): string;
  editable(row: number, col: SheetColumn): boolean;
  /** Runs the writes as one engine batch with an undo snapshot. */
  commit(op: () => void): void;
  /** How many rows may be added (0: adding is off). */
  maxAdd: number;
  canRemove: boolean;
  minRows: number;
  notify(message: string): void;
  t(s: string): string;
}

export interface ImportDialogProps {
  file: { name: string; bytes: Uint8Array };
  host: ImportHost;
  onClose(): void;
}

function targetOf(h: ImportHost): ImportTarget {
  return {
    columns: h.columns,
    headers: h.columns.map((c) => h.t(c.label)),
    rows: h.rows,
    rowHeader: h.t(h.rowHeader),
    editable: (d, ci) => h.editable(d, h.columns[ci]!),
    editableNew: (ci) => {
      const c = h.columns[ci]!;
      return !c.schema.disabled && !c.schema.calculateValue && c.editor !== 'popover';
    },
    maxAdd: h.maxAdd,
    format: h.format,
    parse: h.parse,
  };
}

/** Writes a reviewed plan: changed cells, new rows (locked cells skipped), and optionally deletes rows missing from the file. */
export function applyPlan(h: ImportHost, plan: ImportPlan, removeMissing: boolean): void {
  const { engine, gridPath, columns } = h;
  h.commit(() => {
    for (const c of plan.changes) engine.setValue(h.cellPath(c.row, columns[c.col]!), c.value, { userEdit: true });
    const base = (engine.getValue(gridPath) as unknown[] | undefined)?.length ?? 0;
    plan.added.forEach((r, k) => {
      engine.addRow(gridPath);
      for (const cell of r.cells) {
        const path = h.cellPath(base + k, columns[cell.col]!);
        if (!engine.getField(path)?.disabled) engine.setValue(path, cell.value, { userEdit: true });
      }
    });
    if (removeMissing && h.canRemove) {
      // Never below the sheet's minimum rows (Form.io validate.minLength).
      let left = base + plan.added.length;
      for (const d of [...plan.missing].sort((a, b) => b - a)) {
        if (left <= h.minRows) break;
        engine.removeRow(gridPath, d);
        left--;
      }
    }
  });
  const t = h.t;
  const removed = removeMissing && h.canRemove ? plan.missing.length : 0;
  h.notify(
    `${t('Imported')}: ${plan.changes.length} ${t(plan.changes.length === 1 ? 'cell changed' : 'cells changed')}, ${plan.added.length} ${t(plan.added.length === 1 ? 'row added' : 'rows added')}${removed ? `, ${removed} ${t(removed === 1 ? 'row deleted' : 'rows deleted')}` : ''}. ${t('Ctrl+Z undoes it.')}`,
  );
}

export function ImportDialog({ file, host, onClose }: ImportDialogProps) {
  const { t, canRemove } = host;
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removeMissing, setRemoveMissing] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  // The sheet as it was when the file was chosen.
  const [target] = useState(() => targetOf(host));

  useEffect(() => {
    let live = true;
    readTable(file.name, file.bytes).then(
      (table) => live && setPlan(planImport(table, target)),
      (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [file, target]);
  useEffect(() => closeRef.current?.focus(), []);

  const cols: SheetColumn[] = target.columns;
  const show = (v: unknown, ci: number) => target.format(v, cols[ci]!) || '—';
  const rowsChanged = plan ? new Set(plan.changes.map((c) => c.row)).size : 0;
  const nothing = plan && !plan.changes.length && !plan.added.length && !(removeMissing && plan.missing.length);

  return (
    <div className="vf-sheet-import-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <style>{CSS}</style>
      <div className="vf-sheet-import" role="dialog" aria-modal="true" aria-labelledby="vf-sheet-import-title" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <div className="vf-sheet-import-head" id="vf-sheet-import-title">
          {t('Import')} {file.name}
        </div>
        <div className="vf-sheet-import-body" aria-live="polite">
          {error && <p className="vf-sheet-import-problems">{error}</p>}
          {!error && !plan && <p>{t('Reading the file…')}</p>}
          {plan && (
            <>
              {!plan.matched.length ? (
                <p className="vf-sheet-import-problems">{t('No column in the file matches a column of this sheet. The first row must hold the column names.')}</p>
              ) : (
                <ul className="vf-sheet-import-sum">
                  <li>
                    {plan.changes.length} {t(plan.changes.length === 1 ? 'cell changes' : 'cells change')} {t('in')} {rowsChanged} {t(rowsChanged === 1 ? 'row' : 'rows')}
                  </li>
                  <li>
                    {plan.added.length} {t(plan.added.length === 1 ? 'new row' : 'new rows')}
                  </li>
                  <li>
                    {plan.unchanged} {t(plan.unchanged === 1 ? 'row unchanged' : 'rows unchanged')}
                  </li>
                  {!plan.rowIds && <li>{t('The file has no Row # column, so its lines are matched to the rows in order.')}</li>}
                  {plan.unknown.length > 0 && (
                    <li>
                      {t('Ignored columns (not in this sheet):')} {plan.unknown.join(', ')}
                    </li>
                  )}
                  {plan.missing.length > 0 && (
                    <li>
                      {plan.missing.length} {t(plan.missing.length === 1 ? 'row of the sheet is not in the file' : 'rows of the sheet are not in the file')}
                      {canRemove && (
                        <label style={{ display: 'block', marginTop: 4 }}>
                          <input type="checkbox" checked={removeMissing} onChange={(e) => setRemoveMissing(e.target.checked)} /> {t('Delete them')}
                        </label>
                      )}
                    </li>
                  )}
                </ul>
              )}
              {plan.changes.length > 0 && (
                <div>
                  <h4>{t('Changes')}</h4>
                  <table className="vf-sheet-import-table">
                    <thead>
                      <tr>
                        <th scope="col">{t('Row')}</th>
                        <th scope="col">{t('Column')}</th>
                        <th scope="col">{t('Current')}</th>
                        <th scope="col">{t('New')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.changes.slice(0, LIMIT).map((c) => (
                        <tr key={`${c.row}:${c.col}`}>
                          <td>{c.row + 1}</td>
                          <td>{target.headers[c.col]}</td>
                          <td className="vf-sheet-import-old">{show(c.before, c.col)}</td>
                          <td>{show(c.value, c.col)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {plan.changes.length > LIMIT && <p>{t(`…and ${plan.changes.length - LIMIT} more`)}</p>}
                </div>
              )}
              {plan.problems.length > 0 && (
                <div className="vf-sheet-import-problems">
                  <h4>
                    {plan.problems.length} {t(plan.problems.length === 1 ? 'value not imported' : 'values not imported')}
                  </h4>
                  <ul className="vf-sheet-import-sum">
                    {plan.problems.slice(0, LIMIT).map((p, i) => (
                      <li key={i}>
                        {t('Line')} {p.line}
                        {p.column ? ` · ${p.column}` : ''}: {p.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
        <div className="vf-sheet-import-foot">
          <button type="button" className="vf-sheet-btn" ref={closeRef} onClick={onClose}>
            {t('Cancel')}
          </button>
          <button type="button" className="vf-sheet-btn vf-sheet-primary" disabled={!plan || !!nothing} onClick={() => {
              if (!plan) return;
              applyPlan(host, plan, removeMissing);
              onClose();
            }}>
            {t('Apply')}
          </button>
        </div>
      </div>
    </div>
  );
}
