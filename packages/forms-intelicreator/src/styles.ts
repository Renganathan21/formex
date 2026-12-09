/** Styles for the IntelliCreator components; they use the form's theme tokens (--v-*). */
export const INTELICREATOR_CSS = /* css */ `
.vic-files { display: flex; flex-wrap: wrap; gap: 8px; }
.vic-file { display: inline-flex; align-items: center; gap: 8px; min-height: var(--v-control-h, 36px); padding: 0 14px; border: 1px solid var(--v-color-primary); border-radius: var(--v-radius); background: var(--v-color-primary); color: #fff; font: inherit; font-size: var(--v-font-size-sm); cursor: pointer; max-width: 100%; }
.vic-file:hover { background: var(--v-color-primary-hover); }
.vic-file:focus-visible, .vic-icon-btn:focus-visible { outline: none; box-shadow: var(--v-ring); }
.vic-file-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vic-empty { margin: 0; padding: 10px 14px; border-radius: var(--v-radius); background: var(--v-color-primary-soft); color: var(--v-color-text); font-size: var(--v-font-size-sm); }
.vic-error { margin: 6px 0 0; color: var(--v-color-danger); font-size: var(--v-font-size-sm); }
.vic-muted { color: var(--v-color-muted); font-size: var(--v-font-size-sm); flex: 1; }
.vic-spinner { display: inline-block; width: 14px; height: 14px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: vic-spin .7s linear infinite; }
@keyframes vic-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .vic-spinner { animation-duration: 2s; } }
.vic-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; flex: none; border: 1px solid var(--v-color-border); border-radius: var(--v-radius); background: var(--v-color-surface); color: var(--v-color-text); cursor: pointer; font: inherit; }
.vic-icon-btn:hover { border-color: var(--v-color-border-strong); background: var(--v-color-surface-alt); }
.vic-icon-btn:disabled { opacity: .6; cursor: default; }

.vic-table-wrap { max-height: 69vh; overflow: auto; border: 1px solid var(--v-color-border); border-radius: var(--v-radius-lg); }
.vic-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: var(--v-font-size-sm); font-variant-numeric: tabular-nums; }
.vic-table th { position: sticky; top: 0; z-index: 1; background: var(--v-color-surface-alt); color: var(--v-color-text); font-weight: 600; text-align: left; text-transform: capitalize; padding: 10px 12px; border-bottom: 1px solid var(--v-color-border); }
.vic-table td { padding: 8px 12px; border-bottom: 1px solid var(--v-color-border); vertical-align: middle; }
.vic-popup-field .vf-input { text-overflow: ellipsis; }
.vic-table tr:last-child td { border-bottom: 0; }
.vic-table-wrap .vic-empty { border-radius: 0; }

.vic-popup-field { position: relative; }
.vic-popup-field .vf-input { padding-right: calc(8px + var(--vic-actions, 0px)); }
.vic-popup-actions { position: absolute; top: 50%; right: 4px; transform: translateY(-50%); display: flex; gap: 4px; }
.vic-popup-actions .vic-icon-btn { width: 28px; height: 28px; }
.vic-dialog { display: flex; flex-direction: column; width: min(720px, 100%); }
.vic-dialog-title { margin: 0; font-size: 1rem; font-weight: 600; }
.vic-chat { display: flex; flex-direction: column; gap: 10px; padding: 16px; overflow: auto; }
.vic-bubble { max-width: 85%; padding: 10px 14px; border-radius: 14px 14px 14px 4px; background: var(--v-color-surface-alt); white-space: pre-wrap; overflow-wrap: anywhere; }
.vic-bubble-me { align-self: flex-end; border-radius: 14px 14px 4px 14px; background: var(--v-color-primary-soft); }
.vic-sentiment { font-size: 2rem; line-height: 1; }

.vic-link { padding: 12px 14px; border: 1px solid var(--v-color-border); border-radius: var(--v-radius-lg); background: var(--v-color-surface); }
.vic-link-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.vic-link-title { font-weight: 600; font-size: var(--v-font-size-sm); }
.vic-link-status { font-size: 12px; color: var(--v-color-muted); }
.vic-link-status.vic-ready { color: var(--v-color-success); }
.vic-link-body { display: flex; align-items: center; gap: 8px; margin-top: 8px; min-width: 0; }
.vic-link-url { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--v-color-primary); font-size: var(--v-font-size-sm); }
.vic-portal { position: fixed; inset: 0; z-index: 1000; background: transparent; padding: 0; margin: 0; }
.vic-filtergrid-dialog { width: min(1180px, 100%); max-height: min(860px, 100%); display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
.vic-filtergrid-body { overflow: auto; padding: 12px 16px; min-height: 0; }
.vic-filtergrid-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--v-color-border); }
`;
