import { defineComponent, Field, HoistedStyle, type ComponentRenderProps } from '@formx/forms-react';
import { AttachmentButtons } from './download-file.js';
import { isAttachmentList, keepArray, type Attachment } from './shared.js';
import { INTELICREATOR_CSS } from './styles.js';

type Row = Record<string, unknown>;

/** A cell's text: lookups show their display name, as in the class version's material table. */
function text(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    const o = v as { relateDisplay?: unknown; name?: unknown };
    return String(o.relateDisplay ?? o.name ?? JSON.stringify(v));
  }
  return String(v);
}

function TableCustom({ node, state }: ComponentRenderProps) {
  const rows = keepArray(state.value).filter((r): r is Row => r !== null && typeof r === 'object');
  // Columns are the first row's keys, in order (as the class version did).
  const columns = rows.length ? Object.keys(rows[0]!) : [];
  return (
    <Field node={node} state={state}>
      {({ inputId }) => (
        <div id={inputId} className="vic-table-wrap" role="region" aria-label={String(state.schema.label ?? 'Table')} tabIndex={0}>
          <HoistedStyle id="formx-intelicreator" css={INTELICREATOR_CSS} />
          {rows.length ? (
            <table className="vic-table">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th key={c} scope="col">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={String(row.id ?? i)}>
                    {columns.map((c) => (
                      <td key={c}>{isAttachmentList(row[c]) ? <AttachmentButtons files={row[c] as Attachment[]} short /> : text(row[c])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="vic-empty" role="status">
              No rows
            </p>
          )}
        </div>
      )}
    </Field>
  );
}

/** "TableCustom": a read-only table of an array of records; attachment lists in a cell become download buttons. */
export const tableCustomComponent = defineComponent({
  type: 'TableCustom',
  kind: 'input',
  schema: { input: true, label: 'TableCustom', key: 'TableCustom', multiple: true, tableView: false, redrawOn: 'data' },
  emptyValue: () => [],
  normalize: (v) => keepArray(v),
  toString: (v) => `${keepArray(v).length} rows`,
  render: TableCustom,
  builder: { title: 'Read-only table', group: 'custom', icon: '▦', weight: 21, description: 'Shows a list of records as a table' },
  editForm: { hide: ['validation'] },
});
