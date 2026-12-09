import { useState } from 'react';
import { defineComponent, Field, HoistedStyle, type ComponentRenderProps } from '@formx/forms-react';
import { attachmentIdOf, IconDownload, keepArray, safeOpen, Spinner, useProviders, type Attachment } from './shared.js';
import { INTELICREATOR_CSS } from './styles.js';

/**
 * One button per attachment; a click downloads it through the host. Shared with TableCustom,
 * whose cells hold attachment lists too. `short` truncates long names (TableCustom: 20 chars).
 */
export function AttachmentButtons({ files, short }: { files: Attachment[]; short?: boolean }) {
  const providers = useProviders();
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState<string | null>(null);

  const download = async (file: Attachment) => {
    const id = attachmentIdOf(file);
    setFailed(null);
    if (!providers.download) {
      if (!file.url || !safeOpen(file.url, providers)) setFailed(file.originalName ?? id);
      return;
    }
    setBusy((b) => ({ ...b, [id]: true }));
    try {
      await providers.download(id, file);
    } catch {
      setFailed(file.originalName ?? id);
    } finally {
      setBusy((b) => ({ ...b, [id]: false }));
    }
  };

  return (
    <>
      <div className="vic-files">
        {files.map((file, i) => {
          const id = attachmentIdOf(file);
          const name = file.originalName ?? '';
          const label = short && name.length > 20 ? `${name.slice(0, 20)}…` : name;
          return (
            <button key={id || `file-${i}`} type="button" className="vic-file" title={name || 'Download'} aria-label={`Download ${name}`} aria-busy={busy[id] || undefined} onClick={() => void download(file)}>
              {busy[id] ? <Spinner /> : <IconDownload />}
              <span className="vic-file-name">{label}</span>
            </button>
          );
        })}
      </div>
      {failed !== null && (
        <p className="vic-error" role="alert">
          Couldn't download {failed}.
        </p>
      )}
    </>
  );
}

function DownloadFile({ node, state }: ComponentRenderProps) {
  const files = keepArray(state.value) as Attachment[];
  return (
    <Field node={node} state={state}>
      {({ inputId }) => (
        <div id={inputId} className="vic-download">
          <HoistedStyle id="formx-intelicreator" css={INTELICREATOR_CSS} />
          {files.length ? (
            <AttachmentButtons files={files} />
          ) : (
            <p className="vic-empty" role="status">
              No file found
            </p>
          )}
        </div>
      )}
    </Field>
  );
}

/** "DownloadFile": a read-only list of attachments ({ attachmentId, originalName }[]), each a download button. */
export const downloadFileComponent = defineComponent({
  type: 'DownloadFile',
  kind: 'input',
  schema: { input: true, label: 'DownloadFile', key: 'DownloadFile', multiple: true, tableView: false, redrawOn: 'data' },
  emptyValue: () => [],
  // The class version ignored anything but a non-empty array, so a stored list is never cleared by a stray value.
  normalize: (v) => keepArray(v),
  toString: (v) => keepArray(v).map((f) => (f as Attachment)?.originalName ?? '').filter(Boolean).join(', '),
  render: DownloadFile,
  cell: {
    render: ({ value }) => <AttachmentButtons files={keepArray(value) as Attachment[]} short />,
    exportValue: (v) => keepArray(v).map((f) => (f as Attachment)?.originalName ?? '').join(', '),
  },
  builder: { title: 'Download files', group: 'custom', icon: '⬇', weight: 20, description: 'Attachments the user can download' },
  editForm: { hide: ['validation'] },
});
