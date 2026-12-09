/** Status view: the states a new Status block starts with (kept apart so definitions stay light). */
import type { Tone } from './options.js';
export interface StatusState {
  /** Values that select this state, comma separated (case does not matter). Empty: the fallback. */
  match?: string;
  tone?: Tone;
  /** success, pending, failed, cancelled, warning, info, or any icon name. Default from the tone. */
  icon?: string;
  title?: string;
  message?: string;
  /** Shows a moving ring (still working). */
  busy?: boolean;
}

export const DEFAULT_STATES: StatusState[] = [
  { match: 'success, succeeded, paid, approved, verified, done, completed', tone: 'success', title: 'Done', message: 'Everything went through.' },
  { match: 'pending, waiting, processing, in_progress, submitted, review', tone: 'info', busy: true, title: 'In progress', message: 'This can take a moment. The page updates by itself.' },
  { match: 'failed, failure, error, declined, rejected', tone: 'danger', title: 'It did not go through', message: 'Nothing was charged. Please try again.' },
  { match: 'cancelled, canceled, expired, aborted', tone: 'neutral', icon: 'cancelled', title: 'Cancelled', message: 'You can start again at any time.' },
  { match: '', tone: 'neutral', icon: 'pending', title: 'Waiting', message: '' },
];
