import { useRef, type PointerEvent } from 'react';
import { useFormContext } from '../context.js';
import { useField, useFormMode } from '../hooks.js';
import type { ComponentRenderProps } from '../registry.js';
import { Field } from '../render.js';
import { IconClose } from '../icons.js';

/** File, Signature, Address and reCAPTCHA: loaded when a form uses them (builtins.ts). */
interface StoredFile {
  name: string;
  originalName: string;
  size: number;
  type: string;
  storage: string;
  url: string;
}

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

const parseSize = (s: unknown): number | null => {
  const m = /^(\d+(?:\.\d+)?)\s*(B|KB|MB|GB)?$/i.exec(String(s ?? ''));
  if (!m) return null;
  return Number(m[1]) * ({ B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 }[(m[2] ?? 'B').toUpperCase() as 'B'] ?? 1);
};

/**
 * File: value is an array of { name, originalName, size, type, storage, url }. base64 storage
 * is built in; url / s3 / azure / … go through a host storage provider (options.fileService).
 */
export function FileInput({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const ctx = useFormContext();
  const schema = state.schema;
  const readOnly = useFormMode() === 'view' || state.disabled;
  const files = (Array.isArray(state.value) ? state.value : []) as StoredFile[];
  const accept = String(schema.filePattern ?? '*') === '*' ? undefined : String(schema.filePattern);
  const service = ctx.options.fileService as { uploadFile?: (storage: string, file: File, name: string, dir: string) => Promise<Partial<StoredFile>> } | undefined;

  const onFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    const max = parseSize(schema.fileMaxSize);
    const min = parseSize(schema.fileMinSize);
    const added: StoredFile[] = [];
    ctx.emit('fileUploadingStart');
    for (const f of Array.from(list)) {
      if ((max && f.size > max) || (min && f.size < min)) continue;
      const storage = String(schema.storage ?? 'base64');
      const name = `${f.name.replace(/\.[^.]+$/, '')}-${Date.now().toString(36)}${/\.[^.]+$/.exec(f.name)?.[0] ?? ''}`;
      if (storage === 'base64' || !service?.uploadFile) {
        added.push({ name, originalName: f.name, size: f.size, type: f.type, storage: 'base64', url: await readAsDataUrl(f) });
      } else {
        const uploaded = await service.uploadFile(storage, f, name, String(schema.dir ?? ''));
        added.push({ name, originalName: f.name, size: f.size, type: f.type, storage, url: '', ...uploaded });
      }
    }
    ctx.emit('fileUploadingEnd');
    field.setValue(schema.multiple ? [...files, ...added] : added.slice(0, 1));
  };

  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy }) => (
        <div className="vf-file">
          <ul className="vf-file-list">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`}>
                <a href={f.url || undefined} download={f.originalName} target="_blank" rel="noreferrer">
                  {f.originalName || f.name}
                </a>{' '}
                <span className="vf-hint">({Math.ceil(f.size / 1024)} KB)</span>
                {!readOnly && (
                  <button type="button" aria-label={`Remove ${f.originalName}`} onClick={() => field.setValue(files.filter((_, j) => j !== i))}>
                    <IconClose />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!readOnly && (schema.multiple || files.length === 0) && (
            <input id={inputId} type="file" accept={accept} multiple={!!schema.multiple} aria-describedby={describedBy} onChange={(e) => void onFiles(e.target.files)} />
          )}
        </div>
      )}
    </Field>
  );
}

/** Signature: a data URL drawn on a canvas with pointer events. */
export function Signature({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const schema = state.schema;
  const readOnly = useFormMode() === 'view' || state.disabled;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const width = Number.parseInt(String(schema.width ?? '100%'), 10) || 600;
  const height = Number.parseInt(String(schema.height ?? '150px'), 10) || 150;
  const pos = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const value = typeof state.value === 'string' ? state.value : '';
  if (readOnly || value) {
    return (
      <Field node={node} state={state}>
        {({ inputId }) => (
          <div className="vf-signature" id={inputId}>
            {value ? <img src={value} alt="Signature" width={width} height={height} /> : <div className="vf-hint">No signature</div>}
            {!readOnly && value && (
              <button type="button" className="vf-btn btn btn-sm" onClick={() => field.setValue('')}>
                Clear
              </button>
            )}
          </div>
        )}
      </Field>
    );
  }
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy }) => (
        <canvas
          id={inputId}
          ref={canvasRef}
          className="vf-signature-pad"
          width={width}
          height={height}
          role="img"
          aria-label="Signature pad: draw with a pointer"
          aria-describedby={describedBy}
          style={{ background: String(schema.backgroundColor ?? 'rgb(245,245,235)'), touchAction: 'none' }}
          onPointerDown={(e) => {
            const g = e.currentTarget.getContext('2d');
            if (!g) return;
            drawing.current = true;
            g.strokeStyle = String(schema.penColor ?? 'black');
            g.lineWidth = Number(schema.maxWidth ?? 2.5);
            g.beginPath();
            g.moveTo(...pos(e));
          }}
          onPointerMove={(e) => {
            if (!drawing.current) return;
            const g = e.currentTarget.getContext('2d');
            g?.lineTo(...pos(e));
            g?.stroke();
          }}
          onPointerUp={(e) => {
            if (!drawing.current) return;
            drawing.current = false;
            field.setValue(e.currentTarget.toDataURL());
          }}
        />
      )}
    </Field>
  );
}

const ADDRESS_FIELDS = [
  ['address1', 'Address 1'],
  ['address2', 'Address 2'],
  ['city', 'City'],
  ['state', 'State'],
  ['country', 'Country'],
  ['zip', 'Zip Code'],
] as const;

/**
 * Address in manual mode: { mode: "manual", address: { address1, …, zip } }. Autocomplete
 * providers (nominatim, google, azure) plug in through registerProvider('address', …).
 */
export function Address({ node, state }: ComponentRenderProps) {
  const field = useField(node);
  const readOnly = useFormMode() === 'view' || state.disabled;
  const value = (state.value && typeof state.value === 'object' ? state.value : {}) as { mode?: string; address?: Record<string, string> };
  const address = value.address ?? {};
  return (
    <Field node={node} state={state}>
      {({ inputId }) => (
        <div className="vf-address" id={inputId}>
          {ADDRESS_FIELDS.map(([k, l]) => (
            <input
              key={k}
              aria-label={l}
              placeholder={l}
              className="vf-input form-control"
              value={address[k] ?? ''}
              disabled={readOnly}
              onChange={(e) => field.setValue({ mode: 'manual', address: { ...address, [k]: e.target.value } })}
              onBlur={() => field.touch()}
            />
          ))}
        </div>
      )}
    </Field>
  );
}

/** reCAPTCHA needs a site key from the host; without one it renders a notice. */
export function Recaptcha() {
  return <div className="vf-hint vf-recaptcha">reCAPTCHA is verified by the host application.</div>;
}

