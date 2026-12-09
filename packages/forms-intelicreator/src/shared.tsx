import { useFormContext } from '@formx/forms-react';

/** A stored attachment, as IntelliCreator's file APIs return it. */
export interface Attachment {
  attachmentId?: string;
  id?: string;
  originalName?: string;
  type?: string;
  /** A direct link; used when the host has no download provider. */
  url?: string;
}

/**
 * What the host app plugs in through `<Form options={{ providers: { intelicreator } }}>`. Each one
 * replaces a call the Form.io class versions made into the app's stores (RenderAction).
 */
export interface InteliCreatorProviders {
  /** Downloads (or opens) one attachment: RenderAction.getFileDownloads. */
  download?: (attachmentId: string, file: Attachment) => Promise<void> | void;
  /** Runs an AI task on a text and resolves with the answer: RenderAction.getAIResult. */
  ai?: (task: string, text: string) => Promise<unknown>;
  /** Opens a URL in a new tab (default: window.open with noopener, http and https only). */
  openUrl?: (url: string) => void;
}

export function useProviders(): InteliCreatorProviders {
  const providers = useFormContext().options.providers as { intelicreator?: InteliCreatorProviders } | undefined;
  return providers?.intelicreator ?? {};
}

/** Only http(s) links open; anything else (javascript:, data:) is refused. */
export function safeOpen(url: string, providers: InteliCreatorProviders): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url, typeof location !== 'undefined' ? location.href : 'http://localhost/');
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (providers.openUrl) providers.openUrl(parsed.href);
  else window.open(parsed.href, '_blank', 'noopener,noreferrer');
  return true;
}

/** The id the download API takes. */
export const attachmentIdOf = (f: Attachment) => String(f.attachmentId ?? f.id ?? '');

/** Arrays of attachments are recognised by shape: objects with an attachmentId and a name. */
export const isAttachmentList = (v: unknown): v is Attachment[] =>
  Array.isArray(v) && v.length > 0 && v.every((x) => x !== null && typeof x === 'object' && ('attachmentId' in x || 'originalName' in x));

/** Same rule as the class versions: only a non-empty array replaces the value. */
export const keepArray = (v: unknown) => (Array.isArray(v) ? v : []);

export function IconDownload() {
  return (
    <svg className="vf-icon" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}

export function Spinner() {
  return <span className="vic-spinner" aria-hidden="true" />;
}
