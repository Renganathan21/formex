/**
 * Default styles. Every colour, radius and space is a CSS variable (spec 15.4 design
 * tokens), so a theme or brand kit overrides tokens instead of selectors. Rendered once
 * through React 19 <style href precedence> hoisting, so many forms share one sheet.
 */
export const FORMX_FORMS_CSS = `
.vf-form {
  /* Colour */
  --v-color-primary: #4f46e5;
  --v-color-primary-hover: #4338ca;
  --v-color-primary-soft: #eef2ff;
  --v-color-danger: #dc2626;
  --v-color-danger-soft: #fef2f2;
  --v-color-success: #059669;
  --v-color-text: #0f172a;
  --v-color-muted: #64748b;
  --v-color-placeholder: #94a3b8;
  --v-color-border: #cbd5e1;
  --v-color-border-strong: #94a3b8;
  --v-color-surface: #ffffff;
  --v-color-surface-alt: #f8fafc;
  --v-color-readonly: #f1f5f9;
  /* Shape and density */
  --v-radius: 6px;
  --v-radius-lg: 8px;
  --v-control-h: 36px;
  --v-space: 16px;
  --v-space-col: 18px;
  --v-font-size: 14px;
  --v-font-size-sm: 12.5px;
  --v-font-body: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
  --v-ring: 0 0 0 3px color-mix(in srgb, var(--v-color-primary) 18%, transparent);
  --v-ring-danger: 0 0 0 3px color-mix(in srgb, var(--v-color-danger) 18%, transparent);
  --v-shadow-pop: 0 10px 25px -5px rgba(15, 23, 42, 0.12), 0 4px 10px -2px rgba(15, 23, 42, 0.06);
  --v-ease: cubic-bezier(0.2, 0.8, 0.2, 1);
  font-family: var(--v-font-body);
  font-size: var(--v-font-size);
  line-height: 1.43;
  color: var(--v-color-text);
  display: grid;
  gap: var(--v-space);
  -webkit-font-smoothing: antialiased;
}
.vf-form ::selection { background: color-mix(in srgb, var(--v-color-primary) 22%, transparent); }
.vf-icon { display: block; flex: none; }
/* A before hook stopped an action (grid add / remove …). */
.vf-feature-blocked { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; margin: 8px 0; padding: 8px 10px; border: 1px solid color-mix(in srgb, var(--v-color-danger) 35%, transparent); border-radius: 6px; background: color-mix(in srgb, var(--v-color-danger) 8%, var(--v-color-surface)); color: var(--v-color-danger); font-size: 13px; overflow-wrap: anywhere; }
.vf-feature-dismiss { flex: none; border: 0; background: transparent; color: inherit; font: inherit; line-height: 1; padding: 2px 6px; border-radius: 4px; cursor: pointer; }
.vf-feature-dismiss:hover, .vf-feature-dismiss:focus-visible { background: color-mix(in srgb, var(--v-color-danger) 15%, transparent); }
/* A section of a long form not built yet (it builds when idle or scrolled near). */
.vf-deferred { min-height: 160px; }
.vf-field { display: grid; gap: 5px; min-width: 0; align-content: start; }
.vf-label-left-left, .vf-label-left-right { grid-template-columns: minmax(120px, 30%) 1fr; align-items: center; }
/* Form.io class names on labels (col-form-label, form-check-label) for existing custom CSS; Bootstrap's padding on them is undone. */
.vf-form .vf-label.col-form-label { padding-top: 0; padding-bottom: 0; font-size: 13px; line-height: 1.35; }
/* An HTML element with tag "style", as the builder canvas shows it. */
.vf-css-chip { display: flex; align-items: center; gap: 6px; min-width: 0; padding: 4px 10px; border: 1px dashed var(--v-color-border-strong); border-radius: var(--v-radius); color: var(--v-color-muted); font-size: 12px; }
.vf-css-chip b { color: var(--v-color-text); font-weight: 600; }
.vf-css-chip svg { width: 14px; height: 14px; flex: none; }
.vf-css-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* A button running an API request. */
.vf-btn-spinner { display: inline-block; width: 14px; height: 14px; margin-right: 8px; vertical-align: -2px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: vf-spin .7s linear infinite; }
@keyframes vf-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .vf-btn-spinner { animation-duration: 2s; } }
.vf-label { font-weight: 500; font-size: 13px; line-height: 1.35; color: #334155; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vf-required-mark { color: var(--v-color-danger); font-weight: 600; }
/* Controls: one height, one border, one focus ring. */
.vf-input, .vf-select, .vf-textarea, .vf-pick-box {
  width: 100%; box-sizing: border-box; min-height: var(--v-control-h); padding: 0 10px; margin: 0;
  font: inherit; font-size: var(--v-font-size); line-height: 1.4; font-variant-numeric: tabular-nums;
  border: 1px solid var(--v-color-border); border-radius: var(--v-radius);
  background: var(--v-color-surface); color: var(--v-color-text);
  transition: border-color 0.15s var(--v-ease), box-shadow 0.15s var(--v-ease), background-color 0.15s var(--v-ease);
}
.vf-textarea { padding: 7px 10px; min-height: calc(var(--v-control-h) * 2); resize: vertical; }
select.vf-input, .vf-select {
  appearance: none; padding-right: 32px; cursor: pointer;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: right 10px center; background-size: 14px;
}
select.vf-input[multiple], select.vf-select[multiple] { background-image: none; padding: 4px; }
.vf-input::placeholder, .vf-textarea::placeholder { color: var(--v-color-placeholder); opacity: 1; }
.vf-input:hover:not(:disabled):not(:focus), .vf-select:hover:not(:disabled):not(:focus), .vf-textarea:hover:not(:disabled):not(:focus), .vf-pick-box:hover:not(:focus-within) { border-color: var(--v-color-border-strong); }
.vf-input:focus, .vf-select:focus, .vf-textarea:focus, .vf-pick-box:focus-within { outline: 2px solid transparent; border-color: var(--v-color-primary); box-shadow: var(--v-ring); }
.vf-btn:focus-visible, .vf-tab:focus-visible { outline: 2px solid var(--v-color-primary); outline-offset: 2px; }
.vf-input:disabled, .vf-select:disabled, .vf-textarea:disabled, .vf-input[readonly] { background: var(--v-color-readonly); color: var(--v-color-text); border-color: var(--v-color-border); cursor: default; }
.vf-pick-box:has(.vf-pick-input:disabled) { background: var(--v-color-readonly); }
.vf-invalid .vf-input, .vf-invalid .vf-select, .vf-invalid .vf-textarea, .vf-invalid .vf-pick-box { border-color: var(--v-color-danger); }
.vf-invalid .vf-input:focus, .vf-invalid .vf-select:focus, .vf-invalid .vf-textarea:focus, .vf-invalid .vf-pick-box:focus-within { box-shadow: var(--v-ring-danger); }
input[type="checkbox"], input[type="radio"] { accent-color: var(--v-color-primary); width: 16px; height: 16px; margin: 0; flex: none; cursor: pointer; }
/* Rich text content (the editor and view mode). */
.vf-rt-content { line-height: 1.55; }
.vf-rt-content > :first-child { margin-top: 0; }
.vf-rt-content > :last-child { margin-bottom: 0; }
.vf-rt-content p { margin: 0 0 0.6em; }
.vf-rt-content h1, .vf-rt-content h2, .vf-rt-content h3, .vf-rt-content h4 { margin: 1em 0 0.4em; line-height: 1.25; font-weight: 650; }
.vf-rt-content h1 { font-size: 1.6em; } .vf-rt-content h2 { font-size: 1.35em; } .vf-rt-content h3 { font-size: 1.15em; } .vf-rt-content h4 { font-size: 1em; }
.vf-rt-content ul, .vf-rt-content ol { margin: 0 0 0.6em; padding-left: 1.5em; }
.vf-rt-content li > p { margin: 0.1em 0; }
.vf-rt-content blockquote { margin: 0.6em 0; padding: 0.2em 0 0.2em 1em; border-left: 3px solid var(--v-color-border); color: var(--v-color-muted); }
.vf-rt-content code { padding: 0.1em 0.35em; border-radius: 4px; background: var(--v-color-surface-alt); font-size: 0.9em; font-family: ui-monospace, Consolas, monospace; }
.vf-rt-content pre { margin: 0.6em 0; padding: 10px 12px; border-radius: 6px; background: #0f172a; color: #e2e8f0; overflow-x: auto; }
.vf-rt-content pre code { padding: 0; background: none; color: inherit; }
.vf-rt-content a { color: var(--v-color-primary); text-underline-offset: 2px; }
.vf-rt-content img { max-width: 100%; height: auto; border-radius: 4px; }
.vf-rt-content hr { border: 0; border-top: 1px solid var(--v-color-border); margin: 1em 0; }
.vf-rt-content table { border-collapse: collapse; width: 100%; margin: 0.6em 0; table-layout: fixed; overflow: hidden; }
.vf-rt-content th, .vf-rt-content td { position: relative; border: 1px solid var(--v-color-border); padding: 6px 8px; vertical-align: top; min-width: 3em; }
.vf-rt-content th { background: var(--v-color-surface-alt); font-weight: 600; text-align: left; }
.vf-rt-content mark { border-radius: 2px; padding: 0 1px; }
.vf-rt-view { padding: 8px 0; }
/* Date range: one control; the calendar opens below it. */
.vf-dr { position: relative; min-width: 0; }
.vf-dr-box { flex-wrap: nowrap; }
.vf-dr-box[data-open] { border-color: var(--v-color-primary); box-shadow: var(--v-ring); }
.vf-dr-days { flex: none; padding: 0 6px; color: var(--v-color-muted); font-size: var(--v-font-size-sm); white-space: nowrap; font-variant-numeric: tabular-nums; }
@media (max-width: 480px) { .vf-dr-days { display: none; } }
.vf-masks { display: flex; gap: 6px; }
.vf-masks > .vf-mask-pick { flex: 0 0 auto; width: auto; }
.vf-masks > .vf-input:not(.vf-mask-pick) { flex: 1 1 auto; min-width: 0; }
.vf-pick-tick { display: inline-flex; width: 16px; color: var(--v-color-primary); }
.vf-label-row { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.vf-label-row .vf-label { margin-bottom: 0; }
.vf-tooltip { display: inline-flex; color: var(--v-color-muted); font-size: 15px; cursor: help; border-radius: 50%; }
.vf-tooltip:hover { color: var(--v-color-text); }
.vf-with-tools { position: relative; display: block; }
.vf-with-tools:has(.vf-input-tools > :only-child) > .vf-input { padding-right: 36px; }
.vf-with-tools:has(.vf-input-tools > :nth-child(2)) > .vf-input { padding-right: 64px; }
.vf-with-tools:has(textarea) .vf-input-tools { top: 5px; transform: none; }
.vf-with-tools > :first-child { width: 100%; }
.vf-input-tools { position: absolute; top: 50%; right: 5px; transform: translateY(-50%); display: inline-flex; gap: 2px; }
.vf-tool-btn { display: inline-grid; place-items: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--v-color-muted); font-size: 15px; cursor: pointer; transition: background-color 0.15s var(--v-ease), color 0.15s var(--v-ease); }
.vf-tool-btn:hover { color: var(--v-color-text); background: var(--v-color-surface-alt); }
.vf-tool-btn:focus-visible { outline: 2px solid var(--v-color-primary); outline-offset: 0; color: var(--v-color-text); }
.vf-draft-offer { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 10px 14px; border-radius: var(--v-radius-lg); border: 1px solid color-mix(in srgb, var(--v-color-primary) 30%, transparent); background: var(--v-color-primary-soft); }
.vf-toasts { position: fixed; right: 16px; bottom: 16px; z-index: 1000; display: grid; gap: 8px; max-width: min(360px, calc(100vw - 32px)); }
.vf-toast { padding: 10px 14px; border-radius: var(--v-radius-lg); color: #fff; background: #1f2328; box-shadow: var(--v-shadow-pop); font-size: 13.5px; animation: vf-toast-in 0.2s var(--v-ease); }
@keyframes vf-toast-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.vf-toast-success { background: #1a7f37; }
.vf-toast-error { background: #cf222e; }
.vf-component-error { padding: 8px 12px; border: 1px dashed var(--v-color-danger); border-radius: var(--v-radius); background: var(--v-color-danger-soft); color: var(--v-color-danger); font-size: 13px; }
.vf-loading { min-height: var(--v-control-h); border-radius: var(--v-radius); background: linear-gradient(90deg, var(--v-color-surface-alt), #eef1f4, var(--v-color-surface-alt)); background-size: 200% 100%; animation: vf-shimmer 1.2s linear infinite; }
@keyframes vf-shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
/* ---------- Field errors and counts: a field never changes height (form feature "fieldErrors": compact) ---------- */
.vf-control { position: relative; }
.vf-label-line { display: flex; align-items: center; gap: 8px; min-width: 0; min-height: 18px; }
.vf-label-line > .vf-label, .vf-label-line > .vf-label-row { min-width: 0; flex: 0 1 auto; margin-bottom: 0; }
.vf-err-hint { margin-left: auto; display: inline-flex; align-items: center; gap: 4px; min-width: 0; max-width: 60%; color: var(--v-color-danger); font-size: 12px; font-weight: 500; line-height: 1.3; }
.vf-err-hint svg { width: 14px; height: 14px; flex: none; }
.vf-err-hint-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vf-label-left-left .vf-err-hint-text, .vf-label-left-right .vf-err-hint-text { display: none; }
.vf-char-count { flex: none; padding: 0 6px; border-radius: 999px; font-size: 11.5px; line-height: 18px; color: var(--v-color-muted); font-variant-numeric: tabular-nums; }
.vf-label-line > .vf-char-count { margin-left: auto; opacity: 0; transition: opacity .15s var(--v-ease); }
.vf-label-line > .vf-err-hint + .vf-char-count { margin-left: 0; }
.vf-field:focus-within > .vf-label-line > .vf-char-count, .vf-label-line > .vf-char-count:is(.vf-count-near, .vf-count-full, .vf-count-over) { opacity: 1; }
.vf-count-near { background: #fff4e5; color: #9a5b00; }
.vf-count-full, .vf-count-over { background: var(--v-color-danger-soft); color: var(--v-color-danger); font-weight: 600; }
/* The full messages: a callout under the input while the field is hovered or focused. */
.vf-err-callout {
  position: absolute; left: 0; top: calc(100% + 6px); z-index: 25; display: flex; gap: 6px; align-items: flex-start;
  width: max-content; max-width: min(100%, 420px); box-sizing: border-box; padding: 6px 10px;
  border: 1px solid color-mix(in srgb, var(--v-color-danger) 35%, transparent); border-radius: var(--v-radius);
  background: var(--v-color-surface); color: var(--v-color-danger); box-shadow: var(--v-shadow-pop);
  font-size: 12.5px; line-height: 1.4; opacity: 0; transform: translateY(-3px); pointer-events: none;
  transition: opacity .12s var(--v-ease), transform .12s var(--v-ease);
}
.vf-err-callout::before { content: ""; position: absolute; top: -5px; left: 14px; width: 8px; height: 8px; background: inherit; border-left: inherit; border-top: inherit; transform: rotate(45deg); }
.vf-err-callout > svg { width: 14px; height: 14px; flex: none; margin-top: 2px; }
.vf-err-list { display: grid; gap: 2px; }
.vf-field:hover > .vf-control > .vf-err-callout, .vf-field:focus-within > .vf-control > .vf-err-callout { opacity: 1; transform: none; }
@media (prefers-reduced-motion: reduce) { .vf-err-callout, .vf-label-line > .vf-char-count { transition: none; } }
/* After a failed submit: how many fields need attention, Previous / Next through them. */
.vf-issues { position: sticky; top: 8px; z-index: 30; padding: 8px 10px 8px 12px; box-shadow: 0 4px 14px rgba(16, 24, 40, .08); }
.vf-issues-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.vf-issues-icon svg { display: block; width: 18px; height: 18px; }
.vf-issues-text { flex: 1 1 220px; min-width: 0; display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 8px; }
.vf-issues-hint { font-size: 12.5px; opacity: .85; }
.vf-issues-nav { display: inline-flex; align-items: center; gap: 2px; }
.vf-issues-btn { display: inline-grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: inherit; cursor: pointer; }
.vf-issues-btn:hover { background: color-mix(in srgb, var(--v-color-danger) 10%, transparent); }
.vf-issues-btn svg { width: 16px; height: 16px; }
.vf-issues-pos { min-width: 44px; text-align: center; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.vf-issues-toggle { border: 0; background: none; padding: 4px 6px; border-radius: 4px; color: inherit; font: inherit; font-size: 12.5px; font-weight: 600; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.vf-issues-btn:focus-visible, .vf-issues-toggle:focus-visible { outline: 2px solid var(--v-color-danger); outline-offset: 1px; }
.vf-issues ul { margin: 8px 0 2px; }
.vf-panel-title .vf-err-badge, .vf-panel-toggle .vf-err-badge { margin-left: 8px; }
@media (max-width: 480px) { .vf-issues-hint { display: none; } }
.vf-errors, .vf-error { color: var(--v-color-danger); font-size: var(--v-font-size-sm); line-height: 1.4; }
.vf-description, .vf-hint { color: var(--v-color-muted); font-size: var(--v-font-size-sm); line-height: 1.4; }
.vf-input-group { display: flex; align-items: stretch; }
.vf-input-group > .vf-input { flex: 1; border-radius: 0; }
.vf-prefix, .vf-suffix { display: flex; align-items: center; padding: 0 10px; background: var(--v-color-surface-alt); border: 1px solid var(--v-color-border); color: var(--v-color-muted); font-size: 13px; white-space: nowrap; }
.vf-prefix { border-radius: var(--v-radius) 0 0 var(--v-radius); border-right: 0; }
.vf-suffix { border-radius: 0 var(--v-radius) var(--v-radius) 0; border-left: 0; }
.vf-options { display: grid; gap: 6px; padding-top: 2px; }
.vf-options.vf-inline { display: flex; flex-wrap: wrap; gap: 6px 18px; min-height: var(--v-control-h); align-items: center; padding-top: 0; }
.vf-option { display: inline-flex; gap: 8px; align-items: center; cursor: pointer; }
.vf-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: var(--v-control-h); padding: 0 14px; border-radius: var(--v-radius); border: 1px solid var(--v-color-border); background: var(--v-color-surface); color: var(--v-color-text); font: inherit; font-weight: 500; cursor: pointer; transition: background-color 0.15s var(--v-ease), border-color 0.15s var(--v-ease); }
.vf-btn:hover:not(:disabled) { background: var(--v-color-surface-alt); border-color: var(--v-color-border-strong); }
.vf-btn:active:not(:disabled) { transform: translateY(0.5px); }
.vf-btn.btn-primary { background: var(--v-color-primary); border-color: var(--v-color-primary); color: #fff; }
.vf-btn.btn-primary:hover:not(:disabled) { background: var(--v-color-primary-hover); border-color: var(--v-color-primary-hover); }
.vf-btn.btn-danger { background: var(--v-color-danger); border-color: var(--v-color-danger); color: #fff; }
.vf-btn-remove { min-height: 28px; width: 28px; padding: 0; color: var(--v-color-muted); }
.vf-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.vf-panel { border: 1px solid #e2e8f0; border-radius: var(--v-radius-lg); background: var(--v-color-surface); box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04); }
.vf-panel-header { border-radius: var(--v-radius-lg) var(--v-radius-lg) 0 0; padding: 11px 16px; background: var(--v-color-surface-alt); border-bottom: 1px solid #e2e8f0; }
.vf-panel-title { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.4; letter-spacing: 0.005em; }
.vf-panel-toggle { all: unset; cursor: pointer; font-weight: 600; display: inline-flex; align-items: center; gap: 6px; }
.vf-panel-toggle:focus-visible { outline: 2px solid var(--v-color-primary); outline-offset: 2px; border-radius: 3px; }
.vf-panel-body { padding: 16px; display: grid; gap: var(--v-space); }
/* hidden always hides, even on elements this sheet lays out as grid or flex (inactive tabs, collapsed panels). */
.vf-form [hidden] { display: none !important; }
.vf-columns { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: var(--v-space) var(--v-space-col); }
/* Columns stack below their size's breakpoint, like Bootstrap col-{size}-{n}: sm 576, md 768, lg 992, xl 1200. */
@media (max-width: 575.98px) { .vf-columns > .vf-stack-sm { grid-column: 1 / -1 !important; } }
@media (max-width: 767.98px) { .vf-columns > .vf-stack-md { grid-column: 1 / -1 !important; } }
@media (max-width: 991.98px) { .vf-columns > .vf-stack-lg { grid-column: 1 / -1 !important; } }
@media (max-width: 1199.98px) { .vf-columns > .vf-stack-xl { grid-column: 1 / -1 !important; } }
.vf-column { display: grid; gap: var(--v-space); align-content: start; min-width: 0; }
/* formx.layout: containers as flex rows / columns, and per-component placement. */
.vf-flow { display: flex; flex-direction: column; gap: var(--v-space); min-width: 0; }
.vf-flow-row { flex-direction: row; flex-wrap: wrap; align-items: flex-start; }
.vf-flow-row > * { flex: 1 1 220px; min-width: 0; }
.vf-flow-row > .vf-place-w { flex: 0 1 var(--vf-w); }
.vf-flow-row > .vf-place-fill, .vf-place-fill { flex: 1 1 0; }
.vf-flow-col > .vf-place-w, :not(.vf-flow-row) > .vf-place-w { width: 100%; max-width: var(--vf-w); }
.vf-nowrap { flex-wrap: nowrap; }
.vf-justify-start { justify-content: flex-start; } .vf-justify-center { justify-content: center; } .vf-justify-end { justify-content: flex-end; }
.vf-justify-between { justify-content: space-between; } .vf-justify-around { justify-content: space-around; }
.vf-items-start { align-items: flex-start; } .vf-items-center { align-items: center; } .vf-items-end { align-items: flex-end; }
.vf-items-stretch { align-items: stretch; } .vf-items-baseline { align-items: baseline; }
.vf-place { min-width: 0; }
.vf-align-start { justify-self: start; margin-right: auto; } .vf-align-center { justify-self: center; margin-inline: auto; }
.vf-align-end { justify-self: end; margin-left: auto; } .vf-align-stretch { justify-self: stretch; }
.vf-flow-row > .vf-align-start { align-self: flex-start; margin: 0; } .vf-flow-row > .vf-align-center { align-self: center; margin: 0; }
.vf-flow-row > .vf-align-end { align-self: flex-end; margin: 0; } .vf-flow-row > .vf-align-stretch { align-self: stretch; }
@media (max-width: 640px) { .vf-hide-mobile { display: none !important; } .vf-flow-row:not(.vf-nowrap) > * { flex-basis: 100%; } }
@media (min-width: 641px) and (max-width: 1024px) { .vf-hide-tablet { display: none !important; } }
@media (min-width: 1025px) { .vf-hide-desktop { display: none !important; } }
.vf-well { padding: 14px 16px; background: var(--v-color-surface-alt); border: 1px solid var(--v-color-border); border-radius: var(--v-radius-lg); display: grid; gap: var(--v-space); }
.vf-fieldset { margin: 0; padding: 12px 16px 16px; border: 1px solid var(--v-color-border); border-radius: var(--v-radius-lg); display: grid; gap: var(--v-space); }
.vf-fieldset > legend { padding: 0 6px; font-size: 13px; font-weight: 600; }
.vf-tablist { display: flex; gap: 2px; box-shadow: inset 0 -1px 0 var(--v-color-border); overflow-x: auto; overflow-y: hidden; scrollbar-width: thin; }
.vf-tab { all: unset; padding: 8px 12px; cursor: pointer; border-bottom: 2px solid transparent; color: var(--v-color-muted); font-weight: 500; white-space: nowrap; }
.vf-tab:hover { color: var(--v-color-text); }
.vf-tab[aria-selected="true"] { border-color: var(--v-color-primary); color: var(--v-color-text); font-weight: 600; }
.vf-tabpanel { padding-top: var(--v-space); display: grid; gap: var(--v-space); }
/* Wide content (a table in an HTML element, a data grid) scrolls inside its column; it never stretches the page. */
.vf-tabpanel, .vf-panel-body, .vf-well, .vf-fieldset { grid-template-columns: minmax(0, 1fr); }
.vf-tabs, .vf-html, .vf-content, .vf-panel, .vf-column { min-width: 0; max-width: 100%; }
.vf-tab { display: inline-flex; align-items: center; gap: 6px; }
.vf-tab-invalid { color: var(--v-color-danger); }
.vf-err-badge, .vf-tab-badge { display: inline-block; vertical-align: middle; min-width: 18px; height: 18px; padding: 0 5px; box-sizing: border-box; border-radius: 999px; background: var(--v-color-danger); color: #fff; font-size: 11px; font-weight: 600; line-height: 18px; text-align: center; font-variant-numeric: tabular-nums; }
.vf-tabs-vertical { display: grid; grid-template-columns: minmax(140px, max-content) 1fr; gap: var(--v-space); align-items: start; }
.vf-tabs-vertical > .vf-tablist { flex-direction: column; box-shadow: inset -1px 0 0 var(--v-color-border); overflow: visible; }
.vf-tabs-vertical .vf-tab { border-bottom: 0; border-right: 2px solid transparent; }
.vf-tabs-vertical .vf-tab[aria-selected="true"] { border-right-color: var(--v-color-primary); background: var(--v-color-primary-soft); }
.vf-tabs-vertical > .vf-tabpanel { padding-top: 0; }
@media (max-width: 640px) { .vf-tabs-vertical { grid-template-columns: 1fr; } .vf-tabs-vertical > .vf-tablist { flex-direction: row; overflow-x: auto; box-shadow: inset 0 -1px 0 var(--v-color-border); } .vf-tabs-vertical .vf-tab { border-right: 0; border-bottom: 2px solid transparent; } .vf-tabs-vertical .vf-tab[aria-selected="true"] { border-bottom-color: var(--v-color-primary); background: none; } }
.vf-tabs-nav { display: flex; justify-content: flex-end; gap: 8px; padding-top: var(--v-space); border-top: 1px solid var(--v-color-border); }
.vf-grid, .vf-table, .vf-survey { width: 100%; border-collapse: separate; border-spacing: 0; font-variant-numeric: tabular-nums; }
.vf-grid th, .vf-grid td, .vf-table td, .vf-survey th, .vf-survey td { border-bottom: 1px solid var(--v-color-border); padding: 6px 8px; text-align: left; vertical-align: top; }
.vf-grid th, .vf-survey th { background: var(--v-color-surface-alt); font-size: 12.5px; font-weight: 600; color: var(--v-color-muted); white-space: nowrap; }
.vf-grid { display: block; overflow-x: auto; }
.vf-editgrid-rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.vf-editgrid-row { border: 1px solid var(--v-color-border); border-radius: var(--v-radius); padding: 10px 12px; background: var(--v-color-surface); }
.vf-editgrid-summary { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.vf-editgrid-editor { display: grid; gap: var(--v-space); }
.vf-editgrid-actions { display: flex; gap: 6px; margin-left: auto; }
.vf-day { display: flex; gap: 6px; }
.vf-day-part { max-width: 6em; }
.vf-tags { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.vf-tag { display: inline-flex; align-items: center; gap: 4px; background: var(--v-color-primary-soft); border-radius: 4px; padding: 1px 4px 1px 8px; font-size: 12.5px; }
.vf-alert { border: 1px solid color-mix(in srgb, var(--v-color-danger) 35%, transparent); border-radius: var(--v-radius-lg); padding: 12px 16px; background: var(--v-color-danger-soft); color: var(--v-color-danger); font-size: 13.5px; }
.vf-alert ul { margin: 6px 0 0; padding-left: 18px; }
.vf-alert a { color: inherit; text-underline-offset: 2px; }
.vf-wizard-steps ol { display: flex; gap: 6px; list-style: none; padding: 0; margin: 0; flex-wrap: wrap; counter-reset: vf-step; }
.vf-wizard-steps li { counter-increment: vf-step; display: inline-flex; align-items: center; gap: 8px; padding: 4px 12px 4px 4px; border-radius: 999px; color: var(--v-color-muted); font-size: 13px; }
.vf-wizard-steps li::before { content: counter(vf-step); display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: var(--v-color-surface-alt); border: 1px solid var(--v-color-border); font-size: 12px; font-weight: 600; }
.vf-wizard-steps li.active { color: var(--v-color-text); font-weight: 600; background: var(--v-color-primary-soft); }
.vf-wizard-steps li.active::before { background: var(--v-color-primary); border-color: var(--v-color-primary); color: #fff; }
.vf-wizard-nav { display: flex; gap: 8px; justify-content: flex-end; padding-top: 4px; }
.vf-sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.vf-signature-pad { border: 1px dashed var(--v-color-border); border-radius: var(--v-radius); max-width: 100%; }
.vf-address { display: grid; gap: 6px; }
/* Pick List: combobox, suggestions, search dialog. */
.vf-pick { position: relative; min-width: 0; }
.vf-pick-box { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; padding: 2px 4px 2px 10px; cursor: text; }
.vf-pick-box > .vf-pick-input { flex: 1 1 80px; min-width: 0; min-height: calc(var(--v-control-h) - 6px); width: auto; padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; }
.vf-pick-box > .vf-pick-input:focus { box-shadow: none; }
.vf-pick-btn { flex: none; display: inline-grid; place-items: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--v-color-muted); font-size: 15px; cursor: pointer; transition: background-color 0.15s var(--v-ease), color 0.15s var(--v-ease); }
.vf-pick-caret { flex: none; display: inline-grid; place-items: center; width: 22px; color: var(--v-color-muted); font-size: 15px; pointer-events: none; }
.vf-pick-btn:hover { color: var(--v-color-text); background: var(--v-color-surface-alt); }
.vf-pick-btn:focus-visible { outline: 2px solid var(--v-color-primary); outline-offset: 0; color: var(--v-color-text); }
.vf-pick-list { position: absolute; z-index: 20; left: 0; right: 0; top: calc(100% + 4px); margin: 0; padding: 4px; list-style: none; max-height: 280px; overflow: auto; background: var(--v-color-surface); border: 1px solid var(--v-color-border); border-radius: var(--v-radius-lg); box-shadow: var(--v-shadow-pop); overscroll-behavior: contain; }
.vf-pick-option { display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 4px; cursor: pointer; line-height: 1.35; }
.vf-pick-option:hover, .vf-pick-active { background: var(--v-color-primary-soft); }
.vf-pick-option[aria-selected="true"] { font-weight: 600; }
.vf-pick-note { padding: 6px 8px; color: var(--v-color-muted); font-size: var(--v-font-size-sm); }
.vf-search-select .vf-pick-box { padding-right: 2px; }
.vf-search-select .vf-pick-input { flex: 1 1 80px; }
.vf-chip { display: inline-flex; align-items: center; gap: 2px; max-width: 100%; height: 24px; box-sizing: border-box; padding: 0 2px 0 8px; border-radius: 4px; background: var(--v-color-primary-soft); color: var(--v-color-text); font-size: 12.5px; font-weight: 500; overflow-wrap: anywhere; }
.vf-chip-x { display: inline-grid; place-items: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 3px; background: transparent; color: var(--v-color-muted); font-size: 13px; cursor: pointer; }
.vf-chip-x:hover, .vf-chip-x:focus-visible { background: color-mix(in srgb, var(--v-color-primary) 14%, transparent); color: var(--v-color-text); outline: none; }
.vf-modal-backdrop { position: fixed; inset: 0; z-index: 60; background: rgba(15, 23, 42, .45); display: grid; place-items: center; padding: 16px; }
.vf-modal { width: min(860px, 100%); max-height: min(720px, 100%); background: var(--v-color-surface); border-radius: var(--v-radius-lg); box-shadow: 0 24px 64px rgba(15, 23, 42, .35); display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto; overflow: hidden; }
.vf-modal-head { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid var(--v-color-border); }
@media (prefers-reduced-motion: reduce) { .vf-form * { transition: none !important; animation: none !important; } }

/* ---- grid tools: popovers, filters, chips (shared by the Data Sheet and the classic grids) ---- */
.vf-sheet-pop, .vf-gridtools {
  --s-border: var(--v-color-border, #e2e8f0);
  --s-grid: #e2e8f0;
  --s-surface: var(--v-color-surface, #fff);
  --s-alt: #f8fafc;
  --s-head: #f1f5f9;
  --s-text: var(--v-color-text, #0f172a);
  --s-muted: var(--v-color-muted, #64748b);
  --s-primary: var(--v-color-primary, #4f46e5);
  --s-sel: rgba(79, 70, 229, 0.08);
}
.vf-gridtools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 8px; }
.vf-gridtools .vf-sheet-search { font: inherit; padding: 6px 10px; min-width: 180px; border: 1px solid var(--s-border); border-radius: 8px; background: var(--s-alt); }
.vf-gridtools .vf-sheet-btn, .vf-sheet-pop .vf-sheet-btn {
  font: inherit; padding: 5px 10px; border: 1px solid var(--s-border); border-radius: 8px;
  background: var(--s-surface); color: var(--s-text); cursor: pointer; white-space: nowrap;
}
.vf-gridtools .vf-sheet-btn:hover, .vf-sheet-pop .vf-sheet-btn:hover { background: var(--s-head); }
.vf-gridtools .vf-sheet-chips { padding: 0; border: 0; background: none; width: 100%; }
.vf-grid-sort { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
.vf-grid-sort:focus-visible { outline: 2px solid var(--v-color-primary); outline-offset: 2px; border-radius: 3px; }
.vf-grid-empty { padding: 12px; text-align: center; color: var(--v-color-muted); }
/* ---- view tools (Phase 2) ---- */
.vf-sheet-viewtools { gap: 6px; }
.vf-sheet-btn-on { border-color: var(--s-primary); color: var(--s-primary); }
.vf-sheet-badge { display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: 999px; background: var(--s-sel); color: var(--s-primary); font-size: 11px; font-weight: 600; }
.vf-sheet-density { padding-right: 6px; }
.vf-sheet-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 8px 12px; border-bottom: 1px solid var(--s-border); background: var(--s-surface); }
.vf-sheet-chip { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 2px 4px 2px 10px; border-radius: 999px; background: var(--s-sel); color: var(--s-text); font-size: 12px; overflow-wrap: anywhere; }
.vf-sheet-chip-logic { color: var(--s-muted); font-style: italic; }
.vf-sheet-chip-x, .vf-sheet-iconbtn { border: 0; background: transparent; color: inherit; font: inherit; line-height: 1; padding: 3px 6px; border-radius: 999px; cursor: pointer; }
.vf-sheet-chip-x:hover, .vf-sheet-iconbtn:hover, .vf-sheet-chip-x:focus-visible, .vf-sheet-iconbtn:focus-visible { background: rgba(0, 0, 0, 0.08); }
.vf-sheet-linkbtn { border: 0; background: none; color: var(--s-primary); font: inherit; font-size: 12px; cursor: pointer; padding: 2px 4px; }
.vf-sheet-linkbtn:hover { text-decoration: underline; }

.vf-sheet-pop {
  z-index: 1000; box-sizing: border-box; max-height: min(70vh, 520px); overflow: auto; padding: 8px;
  background: var(--s-surface); color: var(--s-text); border: 1px solid var(--s-border); border-radius: 10px;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.18); font: 13px/1.35 var(--v-font-body, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
}
.vf-sheet-pop[role="menu"] { padding: 4px; }
.vf-sheet-menuitem {
  display: block; width: 100%; box-sizing: border-box; text-align: left; border: 0; background: none; color: inherit;
  font: inherit; padding: 7px 10px; border-radius: 6px; cursor: pointer;
}
.vf-sheet-menuitem:hover:not(:disabled), .vf-sheet-menuitem:focus-visible { background: var(--s-head); outline: none; }
.vf-sheet-menuitem:disabled { color: var(--s-muted); opacity: 0.6; cursor: default; }
.vf-sheet-menuitem[aria-checked="true"]::before { content: "✓ "; color: var(--s-primary); }
.vf-sheet-menusep { height: 1px; margin: 4px 6px; background: var(--s-border); }
.vf-sheet-menulabel { padding: 4px 10px 2px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--s-muted); }
.vf-sheet-filters, .vf-sheet-colpanel { display: grid; gap: 8px; }
.vf-sheet-filter-row { display: grid; grid-template-columns: 60px minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.4fr) auto; gap: 6px; align-items: center; }
@media (max-width: 640px) { .vf-sheet-filter-row { grid-template-columns: 1fr 1fr; } .vf-sheet-filter-value { grid-column: 1 / -1; } }
.vf-sheet-logic { color: var(--s-muted); font-size: 12px; }
.vf-sheet-input { box-sizing: border-box; min-width: 0; width: 100%; font: inherit; padding: 5px 8px; border: 1px solid var(--s-border); border-radius: 6px; background: var(--s-surface); color: inherit; }
.vf-sheet-input:focus-visible { outline: 2px solid var(--s-primary); outline-offset: 0; }
.vf-sheet-filter-value { display: flex; gap: 6px; min-width: 0; }
.vf-sheet-choices { flex-wrap: wrap; gap: 4px 10px; }
.vf-sheet-choice { display: inline-flex; align-items: center; gap: 6px; padding: 2px 0; }
.vf-sheet-filter-actions { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 4px; }
.vf-sheet-muted { margin: 4px 2px; color: var(--s-muted); }

`;
