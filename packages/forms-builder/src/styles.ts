/** Builder chrome. Builder tokens are --b-*; the canvas form itself uses the form view's --v-* tokens. */
export const FORMX_BUILDER_CSS = `
.vb-root {
  --b-bg: #f1f5f9;
  --b-surface-alt: #f8fafc;
  --b-panel: #ffffff;
  --b-border: #e2e8f0;
  --b-border-strong: #cbd5e1;
  --b-text: #0f172a;
  --b-text-secondary: #334155;
  --b-muted: #64748b;
  --b-primary: #4f46e5;
  --b-primary-hover: #4338ca;
  --b-primary-soft: #eef2ff;
  --b-danger: #dc2626;
  --b-warn: #b45309;
  --b-warn-soft: #fffbeb;
  --b-calc: #7c3aed;
  --b-cond: #059669;
  --b-logic: #d97706;
  --b-sync: #0284c7;
  --b-shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.05);
  --b-shadow-card: 0 1px 3px rgba(15, 23, 42, 0.06), 0 8px 24px -4px rgba(15, 23, 42, 0.05);
  --b-shadow-pop: 0 10px 25px -5px rgba(15, 23, 42, 0.12), 0 4px 10px -2px rgba(15, 23, 42, 0.06);
  --b-font: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --b-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font: 13px/1.45 var(--b-font);
  color: var(--b-text);
  background: var(--b-bg);
  height: 100vh;
  height: 100dvh;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  grid-template-columns: minmax(0, 1fr);
  overflow: hidden;
  -webkit-font-smoothing: antialiased;
}
.vb-root *, .vb-root *::before, .vb-root *::after { box-sizing: border-box; }

/* ---------- top header ---------- */
.vb-top {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 54px;
  padding: 8px 16px;
  background: var(--b-panel);
  border-bottom: 1px solid var(--b-border);
  box-shadow: var(--b-shadow-sm);
  z-index: 10;
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: thin;
}
.vb-brand {
  font-weight: 700;
  font-size: 15px;
  letter-spacing: -0.02em;
  display: flex;
  align-items: center;
  gap: 9px;
  white-space: nowrap;
  flex: none;
  color: var(--b-text);
}
.vb-logo {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: linear-gradient(135deg, #4f46e5 0%, #6366f1 100%);
  color: #fff;
  display: grid;
  place-items: center;
  font-weight: 800;
  box-shadow: 0 2px 6px rgba(79, 70, 229, 0.28);
  flex: none;
}
.vb-logo svg { width: 16px; height: 16px; display: block; }
.vb-brand-badge {
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--b-primary-soft);
  color: var(--b-primary);
}
.vb-views {
  display: flex;
  gap: 2px;
  background: var(--b-bg);
  padding: 3px;
  border-radius: 8px;
  border: 1px solid var(--b-border);
  margin: 0 auto;
  flex: none;
}
.vb-view {
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  border: 0;
  background: transparent;
  padding: 5px 10px;
  border-radius: 6px;
  cursor: pointer;
  color: var(--b-muted);
  white-space: nowrap;
  transition: color .15s, background-color .15s, box-shadow .15s;
}
.vb-view:hover:not(.vb-view-on) { color: var(--b-text); }
.vb-view-on {
  background: var(--b-panel);
  color: var(--b-text);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, .08);
}
.vb-top-actions { display: flex; gap: 6px; align-items: center; flex: none; }
.vb-top-setting { display: flex; gap: 6px; align-items: center; font-size: 12px; color: var(--b-muted); white-space: nowrap; }
.vb-btn {
  font: inherit;
  font-size: 12.5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 11px;
  border: 1px solid var(--b-border);
  border-radius: 6px;
  background: var(--b-panel);
  cursor: pointer;
  color: var(--b-text-secondary);
  font-weight: 500;
  white-space: nowrap;
  box-shadow: 0 1px 1px rgba(15, 23, 42, 0.03);
  transition: background-color .15s, border-color .15s, color .15s;
}
.vb-btn .vf-icon, .vb-icon-btn .vf-icon, .vb-f-btn .vf-icon, .vb-f-gear .vf-icon { width: 15px; height: 15px; }
.vb-btn:hover:not(:disabled) { background: var(--b-surface-alt); border-color: var(--b-border-strong); color: var(--b-text); }
.vb-btn:disabled { opacity: .45; cursor: default; }
.vb-primary { background: var(--b-primary); border-color: var(--b-primary); color: #fff; box-shadow: 0 1px 2px rgba(79, 70, 229, 0.25); }
.vb-primary:hover:not(:disabled) { background: var(--b-primary-hover); border-color: var(--b-primary-hover); color: #fff; filter: none; }
.vb-danger-btn { color: var(--b-danger); }
.vb-small { min-height: 28px; padding: 0 8px; font-size: 12px; width: auto; }
.vb-muted { color: var(--b-muted); font-size: 12px; }
.vb-grow { flex: 1 1 auto; min-width: 0; }
.vb-link { font: inherit; border: 0; background: none; color: var(--b-primary); cursor: pointer; padding: 4px 0; text-align: left; font-weight: 500; }
.vb-link:hover { text-decoration: underline; }
.vb-icon-btn { font: inherit; display: inline-grid; place-items: center; border: 1px solid transparent; background: none; border-radius: 6px; width: 30px; height: 30px; padding: 0; cursor: pointer; color: var(--b-muted); flex: none; }
.vb-icon-btn:hover:not(:disabled) { background: var(--b-bg); border-color: var(--b-border); color: var(--b-text); }
.vb-icon-btn:disabled { opacity: .3; cursor: default; }
:is(.vb-btn, .vb-view, .vb-icon-btn, .vb-pal-item, .vb-tab, .vb-mode, .vb-link, .vb-f-btn, .vb-f-gear):focus-visible { outline: 2px solid var(--b-primary); outline-offset: 1px; }

/* ---------- main layout: palette | canvas | preview ---------- */
.vb-main { display: grid; min-height: 0; min-width: 0; }
.vb-main-builder { grid-template-columns: 244px minmax(0, 1fr); }
.vb-main-split { grid-template-columns: 244px minmax(0, 1fr) minmax(0, 1fr); }
.vb-main-preview, .vb-main-json, .vb-main-data, .vb-main-rules { grid-template-columns: minmax(0, 1fr); }
.vb-main > * { min-height: 0; min-width: 0; overflow: auto; }

.vb-palette {
  background: var(--b-panel);
  border-right: 1px solid var(--b-border);
  padding: 12px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 10px;
}
.vb-group-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--b-muted); margin: 4px 0 6px; }
.vb-group-items { display: grid; gap: 2px; }
.vb-pal-item {
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 9px;
  text-align: left;
  min-height: 34px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--b-text-secondary);
  cursor: grab;
  min-width: 0;
  transition: background-color .12s, border-color .12s, color .12s;
}
.vb-pal-item:hover { border-color: var(--b-border); background: var(--b-surface-alt); color: var(--b-text); }
.vb-pal-item:active { cursor: grabbing; }
.vb-pal-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vb-type-icon {
  width: 24px;
  height: 24px;
  flex: none;
  border-radius: 6px;
  display: grid;
  place-items: center;
  background: var(--b-primary-soft);
  color: var(--b-primary);
  font-size: 14px;
}
.vb-type-glyph { font-size: 12.5px; line-height: 1; }

.vb-canvas {
  padding: 24px;
  background-color: var(--b-bg);
  background-image: radial-gradient(var(--b-border-strong) 1px, transparent 1px);
  background-size: 20px 20px;
}
.vb-canvas-page {
  max-width: 1040px;
  margin: 0 auto;
  background: var(--b-panel);
  border: 1px solid var(--b-border);
  border-radius: 12px;
  padding: 24px 28px;
  min-height: calc(100% - 4px);
  box-shadow: var(--b-shadow-card);
}

/* ---------- builder frames around the real components ---------- */
.vb-f { position: relative; border: 1.5px dashed transparent; border-radius: 8px; padding: 6px; margin: -6px; min-width: 0; outline: none; transition: border-color .12s, background .12s; }
.vb-f:hover { border-color: #a5b4fc; }
.vb-f:focus-visible { border-color: var(--b-primary); }
.vb-f-sel { border: 1.5px solid var(--b-primary) !important; background: rgba(79, 70, 229, .025); box-shadow: 0 0 0 3px var(--b-primary-soft); }
.vb-f-leaf > .vb-f-body { pointer-events: none; }
.vb-f-hidden > .vb-f-body { opacity: .45; }
.vb-f-gear { position: absolute; top: 3px; right: 3px; z-index: 4; display: grid; place-items: center; width: 22px; height: 22px; padding: 0; border: 1px solid var(--b-border); border-radius: 6px; background: var(--b-panel); color: var(--b-muted); opacity: 0; cursor: pointer; transition: opacity .12s, color .12s, border-color .12s; box-shadow: var(--b-shadow-sm); }
.vb-f:hover > .vb-f-gear, .vb-f:focus-within > .vb-f-gear { opacity: 1; }
.vb-f-gear:hover, .vb-f-sel > .vb-f-gear { opacity: 1; color: var(--b-primary); border-color: var(--b-primary); }
.vb-f-bar { position: fixed; top: -999px; left: -999px; z-index: 40; display: none; align-items: center; gap: 2px; padding: 3px 6px; background: #0f172a; color: #f8fafc; border-radius: 8px; font-size: 11px; white-space: nowrap; box-shadow: 0 8px 20px rgba(15, 23, 42, .25); }
.vb-f:hover:not(:has(.vb-f:hover)) > .vb-f-bar, .vb-f-sel > .vb-f-bar { display: flex; }
.vb-f-handle { cursor: grab; display: inline-grid; place-items: center; padding: 0 2px; opacity: .75; }
.vb-f-type { font-weight: 600; padding: 0 4px; }
.vb-f-key { font-family: var(--b-mono); opacity: .75; padding: 0 4px; }
.vb-f-flag { display: inline-flex; align-items: center; gap: 2px; padding: 1px 5px; border-radius: 4px; background: rgba(255,255,255,.15); }
.vb-f-flag .vf-icon { width: 12px; height: 12px; }
.vb-ff-hidden { background: #fde68a; color: #78350f; }
.vb-f-btn { font: inherit; display: inline-grid; place-items: center; width: 24px; height: 22px; color: #f8fafc; background: none; border: 0; border-radius: 5px; padding: 0; cursor: pointer; }
.vb-f-btn:hover { background: rgba(255,255,255,.16); }
.vb-f-del:hover { background: #dc2626; }
/* drop position indicators */
.vb-f-drop-before::before, .vb-f-drop-after::after, .vb-f-drop-before-x::before, .vb-f-drop-after-x::after { content: ""; position: absolute; z-index: 6; background: var(--b-primary); border-radius: 2px; box-shadow: 0 0 0 2px rgba(79,70,229,.22); }
.vb-f-drop-before::before { left: 0; right: 0; top: -4px; height: 3px; }
.vb-f-drop-after::after { left: 0; right: 0; bottom: -4px; height: 3px; }
.vb-f-drop-before-x::before { top: 0; bottom: 0; left: -4px; width: 3px; }
.vb-f-drop-after-x::after { top: 0; bottom: 0; right: -4px; width: 3px; }
.vb-f-drop-inside { border: 2px dashed var(--b-primary) !important; background: var(--b-primary-soft); }
.vb-empty-slot { min-height: 54px; display: grid; place-items: center; border: 1.5px dashed var(--b-border-strong); border-radius: 8px; color: var(--b-muted); font-size: 12px; padding: 12px; text-align: center; background: var(--b-surface-alt); }
.vb-empty-slot.vb-over { border-color: var(--b-primary); color: var(--b-primary); background: var(--b-primary-soft); }
.vb-gridc { border: 1px solid var(--v-color-border, #e2e8f0); border-radius: 10px; overflow: hidden; background: var(--b-panel); }
.vb-gridc-label { font-weight: 600; padding: 8px 12px; background: var(--v-color-surface-alt, #f8fafc); border-bottom: 1px solid var(--v-color-border, #e2e8f0); }
.vb-gridc-row { display: flex; gap: 12px; padding: 12px; overflow-x: auto; align-items: flex-start; }
.vb-gridc-row > * { flex: 1 0 170px; min-width: 170px; }
.vb-gridc-row > .vb-empty-slot { flex: 1 1 auto; }
/* The canvas shows a collapsed panel's fields so they can be edited; tabs work as tabs (drag over a tab title to open it). */
.vb-canvas-form .vf-panel-body[hidden] { display: grid !important; }

/* ---------- component editor: dialog or side panel ---------- */
.vb-backdrop { position: fixed; inset: 0; z-index: 50; background: rgba(15, 23, 42, .48); backdrop-filter: blur(2px); display: grid; place-items: center; padding: 24px; }
.vb-modal { width: min(1160px, 100%); height: min(840px, 100%); grid-template-columns: minmax(0, 1fr); background: var(--b-panel); border: 1px solid var(--b-border); border-radius: 12px; box-shadow: 0 25px 50px -12px rgba(15, 23, 42, .3); display: grid; grid-template-rows: auto minmax(0, 1fr) auto; overflow: hidden; }
.vb-drawer { position: fixed; top: 0; right: 0; bottom: 0; z-index: 40; width: min(640px, 100vw); grid-template-columns: minmax(0, 1fr); max-height: 100dvh; background: var(--b-panel); border-left: 1px solid var(--b-border); box-shadow: -20px 0 40px rgba(15, 23, 42, .15); display: grid; grid-template-rows: auto minmax(0, 1fr) auto; }
.vb-ed-head > div:first-child { min-width: 0; overflow: hidden; }
.vb-ed-head > div:first-child .vb-muted { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vb-ed-head { min-width: 0; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 14px 18px; border-bottom: 1px solid var(--b-border); background: var(--b-surface-alt); }
.vb-ed-title { font-size: 15px; font-weight: 650; letter-spacing: -0.01em; }
.vb-ed-head code { background: var(--b-panel); border: 1px solid var(--b-border); border-radius: 5px; padding: 1px 6px; font-size: 11.5px; }
.vb-ed-head-actions { display: flex; gap: 6px; align-items: center; }
.vb-ed-main > * { min-width: 0; }
.vb-ed-main { min-width: 0; display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(280px, 1fr); min-height: 0; }
.vb-drawer .vb-ed-main { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto; }
.vb-ed-settings { display: grid; grid-template-rows: auto minmax(0, 1fr); min-height: 0; border-right: 1px solid var(--b-border); }
.vb-drawer .vb-ed-settings { border-right: 0; }
.vb-ed-body { overflow: auto; padding: 16px 18px 28px; display: grid; gap: 12px; align-content: start; }
.vb-ed-preview { padding: 16px 18px; overflow: auto; background: var(--b-surface-alt); display: grid; gap: 10px; align-content: start; }
.vb-drawer .vb-ed-preview { max-height: 40vh; border-top: 1px solid var(--b-border); }
.vb-ed-preview > summary { cursor: pointer; list-style: none; display: flex; align-items: center; gap: 6px; font-weight: 600; font-size: 12.5px; color: var(--b-text-secondary); }
.vb-ed-preview > summary::-webkit-details-marker { display: none; }
.vb-ed-preview > summary::before { content: ""; width: 6px; height: 6px; border-right: 1.75px solid currentColor; border-bottom: 1.75px solid currentColor; transform: rotate(-45deg); transition: transform .15s; }
.vb-ed-preview[open] > summary::before { transform: rotate(45deg); }
.vb-ed-preview:not([open]) { padding-block: 10px; }
.vb-ed-preview-box { background: #fff; border: 1px solid var(--b-border); border-radius: 8px; padding: 14px; box-shadow: var(--b-shadow-sm); }
.vb-ed-foot { display: flex; gap: 8px; align-items: center; padding: 12px 18px; border-top: 1px solid var(--b-border); background: var(--b-surface-alt); }
.vb-tabs { display: flex; flex-wrap: wrap; gap: 2px; padding: 8px 14px; border-bottom: 1px solid var(--b-border); background: var(--b-panel); }
.vb-tab { font: inherit; font-size: 12.5px; border: 0; background: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; color: var(--b-muted); display: inline-flex; align-items: center; gap: 5px; font-weight: 500; transition: color .12s, background-color .12s; }
.vb-tab:hover { color: var(--b-text); background: var(--b-bg); }
.vb-tab-on { background: var(--b-primary-soft); color: var(--b-primary); font-weight: 600; }
.vb-tab-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--b-calc); }

/* ---------- form controls inside the editor ---------- */
.vb-json-edit { width: 100%; min-height: 60vh; resize: vertical; box-sizing: border-box; }
.vb-mask { display: grid; gap: 10px; }
.vb-modal-medium { width: min(760px, 100%); height: min(760px, 100%); }
.vb-modal-small { width: min(460px, 100%); height: auto; }
.vb-modal-small .vb-ed-body { display: grid; gap: 12px; padding: 18px; }
.vb-pal-block { display: flex; align-items: center; gap: 2px; }
.vb-pal-block .vb-pal-item { flex: 1; min-width: 0; }
.vb-settings-added { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--b-border); }
.vb-settings-form .vf-form { margin: 0; }
.vb-row { display: grid; gap: 5px; min-width: 0; }
.vb-row-label { font-size: 12px; font-weight: 600; color: var(--b-text-secondary); }
.vb-input { font: inherit; width: 100%; min-height: 32px; padding: 4px 10px; border: 1px solid var(--b-border); border-radius: 6px; background: #fff; color: var(--b-text); min-width: 0; transition: border-color .15s, box-shadow .15s; }
.vb-input:hover:not(:focus):not(:disabled) { border-color: var(--b-border-strong); }
textarea.vb-input { padding: 7px 10px; }
select.vb-input { appearance: none; padding-right: 28px; cursor: pointer; background: #fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 8px center / 14px; }
@media (max-width: 640px) { .vb-top-setting { display: none; } }
.vb-input:focus { outline: 2px solid transparent; border-color: var(--b-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--b-primary) 18%, transparent); }
.vb-mono, .vb-code { font-family: var(--b-mono); font-size: 12px; }
.vb-code { resize: vertical; }
.vb-tall { min-height: 420px; }
.vb-check { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--b-text-secondary); }
.vb-inline { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; }
.vb-grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px 14px; align-items: start; }
.vb-hint { font-size: 12px; color: var(--b-muted); margin: 0; }
.vb-err-text { color: var(--b-danger); font-size: 12px; }
.vb-nav-tabs { display: flex; gap: 3px; background: var(--b-bg); padding: 3px; border-radius: 8px; border: 1px solid var(--b-border); }
.vb-nav-tab { flex: 1; font: inherit; font-size: 12.5px; font-weight: 500; padding: 5px 8px; border: 0; background: transparent; color: var(--b-muted); border-radius: 6px; cursor: pointer; transition: color .12s, background-color .12s, box-shadow .12s; }
.vb-nav-tab-on { background: #fff; color: var(--b-text); font-weight: 600; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08); }
.vb-device { margin: 0 auto; max-width: 100%; }
.vb-device-framed { border: 1px solid var(--b-border); border-radius: 12px; padding: 16px; background: #fff; box-shadow: var(--b-shadow-sm); }
.vb-code-editor { display: grid; gap: 10px; }
.vb-approval { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; padding: 8px 12px; border-radius: 6px; background: var(--b-warn-soft); color: var(--b-warn); font-size: 13px; border: 1px solid #fde68a; }
.vb-approval-ok { background: #ecfdf5; color: #065f46; border-color: #a7f3d0; }
.vb-hint code, .vb-row code { background: var(--b-bg); border-radius: 4px; padding: 0 4px; }
.vb-error { color: var(--b-danger); font-size: 12px; }
.vb-fs { border: 1px solid var(--b-border); border-radius: 8px; padding: 12px 14px 14px; margin: 0; display: grid; gap: 10px; min-width: 0; background: var(--b-panel); }
.vb-fs > legend { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--b-muted); padding: 0 6px; }
.vb-section-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--b-muted); margin-top: 4px; }
.vb-modes { display: flex; flex-wrap: wrap; gap: 2px; background: var(--b-bg); padding: 3px; border-radius: 8px; border: 1px solid var(--b-border); width: fit-content; max-width: 100%; }
.vb-mode { font: inherit; font-size: 12px; border: 0; background: none; padding: 4px 10px; border-radius: 6px; cursor: pointer; color: var(--b-muted); }
.vb-mode-on { background: var(--b-panel); color: var(--b-text); font-weight: 600; box-shadow: 0 1px 2px rgba(15, 23, 42, .08); }
.vb-table-edit { display: grid; gap: 4px; }
.vb-te-head, .vb-te-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 28px; gap: 6px; align-items: center; }
.vb-te-head { font-size: 11px; color: var(--b-muted); font-weight: 600; }
.vb-modes-table { border-collapse: collapse; font-size: 12px; }
.vb-modes-table th, .vb-modes-table td { padding: 4px 6px; text-align: left; }
.vb-modes-table thead th { text-transform: capitalize; color: var(--b-muted); }
.vb-presets { display: flex; flex-wrap: wrap; gap: 6px; }
.vb-preset { width: 64px; height: 30px; display: flex; gap: 3px; padding: 4px; border: 1px solid var(--b-border); border-radius: 7px; background: #fff; cursor: pointer; }
.vb-preset span { background: #cbd5e1; border-radius: 3px; }
.vb-preset-on { border-color: var(--b-primary); } .vb-preset-on span { background: var(--b-primary); }
.vb-colbar { display: flex; gap: 4px; }
.vb-colbar span { background: var(--b-primary-soft); color: var(--b-primary); border-radius: 5px; text-align: center; font-size: 11px; font-weight: 700; padding: 3px 0; }
.vb-colrow { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; font-size: 12px; }
.vb-num { font-variant-numeric: tabular-nums; min-width: 38px; }
.vb-cond { display: grid; gap: 6px; }
.vb-cond-rule { display: grid; grid-template-columns: 54px minmax(0, 1.5fr) minmax(0, .9fr) minmax(0, 1fr) 26px; gap: 4px; align-items: center; }
.vb-cond-join { font-size: 12px; font-weight: 600; color: var(--b-cond); }
.vb-join { padding: 3px; }
.vb-formula { display: grid; gap: 6px; padding: 8px; border: 1px solid color-mix(in srgb, var(--b-calc) 28%, var(--b-border)); border-radius: 8px; background: #faf5ff; min-width: 0; }
.vb-depth-1 { background: #f5f3ff; } .vb-depth-2 { background: #ede9fe; } .vb-depth-3 { background: #ddd6fe; }
.vb-kind { font-size: 12px; font-weight: 600; color: var(--b-calc); }
.vb-formula-args { display: grid; gap: 6px; }
.vb-formula-arg { display: flex; gap: 4px; align-items: flex-start; min-width: 0; }
.vb-formula-arg > .vb-formula { flex: 1; }
.vb-kw { font-size: 12px; font-weight: 700; color: var(--b-calc); padding-top: 8px; min-width: 32px; }
.vb-tiny { width: 60px; }
.vb-inline-label { font-size: 12px; display: inline-flex; gap: 6px; align-items: center; }
.vb-explain { border: 1px solid var(--b-border); border-radius: 8px; padding: 8px 10px; background: var(--b-surface-alt); display: grid; gap: 4px; }
.vb-explain-row { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; font-size: 12px; }
.vb-explain-k { color: var(--b-muted); min-width: 120px; }
.vb-explain code { background: var(--b-bg); border-radius: 4px; padding: 0 5px; margin-right: 4px; }
.vb-result { font-family: var(--b-mono); color: var(--b-cond); }
.vb-json-details summary { font-size: 12px; color: var(--b-muted); cursor: pointer; }
.vb-pre { max-width: 100%; margin: 6px 0 0; padding: 10px 12px; background: #0f172a; color: #e2e8f0; border-radius: 8px; font: 12px/1.5 var(--b-mono); overflow: auto; max-height: 260px; }
.vb-pre-big { max-height: none; margin: 0; border-radius: 0; min-height: 100%; }
.vb-card { border: 1px solid color-mix(in srgb, var(--b-logic) 28%, var(--b-border)); border-radius: 8px; background: #fffbeb; padding: 10px; display: grid; gap: 8px; }
.vb-action { border: 1px dashed var(--b-border); border-radius: 7px; padding: 6px; display: grid; gap: 6px; }
.vb-badge { font-size: 11px; padding: 2px 8px; border-radius: 999px; font-weight: 600; }
.vb-badge-warn { background: var(--b-warn-soft); color: var(--b-warn); }

.vb-note { padding: 10px 12px; background: var(--b-bg); border-radius: 8px; }
.vb-ed-body > * { min-width: 0; }
/* toasts */
.vb-toasts { position: fixed; z-index: 80; left: 50%; bottom: 20px; transform: translateX(-50%); display: grid; gap: 8px; width: min(560px, calc(100vw - 32px)); pointer-events: none; }
.vb-toast { pointer-events: auto; display: flex; gap: 10px; align-items: flex-start; padding: 10px 14px; border-radius: 10px; background: #0f172a; color: #f8fafc; box-shadow: var(--b-shadow-pop); font-size: 13px; animation: vb-in .18s ease-out; }
.vb-toast-warn { background: #78350f; color: #fef3c7; } .vb-toast-error { background: #7f1d1d; color: #fee2e2; }
.vb-toast-x { margin-left: auto; font: inherit; background: none; border: 0; color: inherit; opacity: .7; cursor: pointer; }
@keyframes vb-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .vb-toast { animation: none; } }
/* request editor */
.vb-req { display: grid; gap: 8px; min-width: 0; }
.vb-req-line { display: grid; grid-template-columns: 110px minmax(0, 1fr); gap: 6px; }
.vb-req-method { font-weight: 700; color: var(--b-primary); }
.vb-req-tabs { display: flex; gap: 2px; border-bottom: 1px solid var(--b-border); flex-wrap: wrap; }
.vb-req-tab { font: inherit; font-size: 12px; border: 0; background: none; padding: 6px 10px; cursor: pointer; color: var(--b-muted); border-bottom: 2px solid transparent; margin-bottom: -1px; }
.vb-req-tab-on { color: var(--b-primary); border-bottom-color: var(--b-primary); font-weight: 600; }
.vb-kv { display: grid; gap: 4px; }
.vb-kv-head, .vb-kv-row { display: grid; grid-template-columns: 28px minmax(0, 1fr) minmax(0, 1.3fr) 28px; gap: 6px; align-items: center; }
.vb-kv-head { font-size: 11px; color: var(--b-muted); font-weight: 600; }
.vb-kv-row input[type="checkbox"] { justify-self: center; }
.vb-req-vars { display: flex; flex-wrap: wrap; gap: 4px 6px; align-items: center; font-size: 12px; }
.vb-req-vars code { background: #f5f3ff; color: var(--b-calc); border-radius: 4px; padding: 1px 6px; cursor: help; }
.vb-req-test { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; }
.vb-req-result { border: 1px solid #a7f3d0; background: #ecfdf5; border-radius: 8px; padding: 8px 10px; font-size: 12px; display: grid; gap: 4px; min-width: 0; }
.vb-req-bad { border-color: #fecaca; background: #fef2f2; }
.vb-req-url { overflow-wrap: anywhere; color: var(--b-muted); }
/* field chips (redraw / refresh) */
.vb-keys { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.vb-chip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 5px 3px 10px; background: var(--b-primary-soft); color: var(--b-primary); border-radius: 999px; font-size: 12px; font-weight: 600; }
.vb-chip code { font-weight: 400; opacity: .75; }
.vb-chip button { font: inherit; border: 0; background: rgba(79,70,229,.12); color: inherit; border-radius: 50%; width: 18px; height: 18px; line-height: 1; cursor: pointer; }
.vb-keys-add { width: auto; min-width: 160px; }

/* ---------- preview, JSON, rules ---------- */
.vb-preview, .vb-jsonview, .vb-rules { background: var(--b-panel); border-left: 1px solid var(--b-border); display: grid; grid-template-rows: auto minmax(0, 1fr); }
.vb-preview-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 8px 14px; border-bottom: 1px solid var(--b-border); position: sticky; top: 0; background: var(--b-surface-alt); z-index: 3; }
.vb-preview-bar .vb-input { width: auto; }
.vb-preview-body { padding: 20px; overflow: auto; }
.vb-main-preview .vb-preview-body { max-width: 1040px; margin: 0 auto; width: 100%; }
.vb-main-split .vb-preview-body [data-path] { cursor: pointer; }
.vb-rules-list { padding: 16px; display: grid; gap: 8px; align-content: start; overflow: auto; max-width: 1040px; width: 100%; margin: 0 auto; }
.vb-rule-item { font: inherit; text-align: left; display: grid; grid-template-columns: 130px 180px minmax(0, 1fr); gap: 4px 12px; padding: 10px 14px; border: 1px solid var(--b-border); border-radius: 8px; background: #fff; cursor: pointer; color: var(--b-text); box-shadow: var(--b-shadow-sm); }
.vb-rule-item:hover { border-color: var(--b-primary); }
.vb-rule-item > .vb-muted { grid-column: 3; }
.vb-rule-kind { font-weight: 600; } .vb-rule-who { font-weight: 600; color: var(--b-primary); }

/* ---------- palette: search, placement, groups, recent ---------- */
.vb-pal-search { display: grid; gap: 4px; }
.vb-pal-count { font-size: 11.5px; }
.vb-pal-where { margin: -2px 0 0; padding: 6px 8px; border-radius: 6px; background: var(--b-primary-soft); color: var(--b-text); font-size: 12px; line-height: 1.4; }
.vb-pal-where b { color: var(--b-primary); font-weight: 600; }
.vb-pal-where .vb-link { margin-left: 6px; font-size: 12px; }
.vb-pal-empty { margin: 0; font-size: 12.5px; }
.vb-group-toggle { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 6px; width: 100%; cursor: pointer; border-radius: 4px; }
.vb-group-toggle:hover:not(:disabled) { color: var(--b-text); }
.vb-group-toggle:focus-visible { outline: 2px solid var(--b-primary); outline-offset: 2px; }
.vb-group-toggle:disabled { cursor: default; }
.vb-group-toggle > span:first-child { flex: 1; }
.vb-group-toggle svg { width: 14px; height: 14px; transition: transform .15s ease; }
.vb-group-toggle[aria-expanded="false"] svg { transform: rotate(-90deg); }
.vb-group-n { font-weight: 500; letter-spacing: 0; font-variant-numeric: tabular-nums; }
.vb-drag-chip { position: fixed; top: -100px; left: -100px; padding: 6px 12px; border-radius: 6px; background: var(--b-primary, #4f46e5); color: #fff; font: 600 12.5px/1.2 var(--b-font); box-shadow: 0 4px 12px rgba(15,23,42,.2); white-space: nowrap; }
/* Where palette clicks add: an empty area that was clicked, a tab title a drag is over. */
.vb-empty-slot { cursor: pointer; }
.vb-empty-slot.vb-targeted { border-color: var(--b-primary); border-style: solid; color: var(--b-primary); background: var(--b-primary-soft); }
.vb-f .vf-tab.vb-tab-over { background: var(--b-primary-soft); color: var(--b-primary); box-shadow: inset 0 0 0 1.5px var(--b-primary); border-radius: 4px 4px 0 0; }
/* ---------- tab editor ---------- */
.vb-te-row.vb-te-tab { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto 28px 28px 28px; }
.vb-te-count { font-size: 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
/* ---------- custom CSS ---------- */
.vb-modal:has(> .vb-settings-tabs) { grid-template-rows: auto auto minmax(0, 1fr) auto; }
.vb-css-editor { display: grid; gap: 10px; }
.vb-css-info { padding: 8px 10px; border: 1px solid var(--b-border); border-radius: 6px; background: var(--b-surface-alt); font-size: 12.5px; line-height: 1.5; }
.vb-css-info p { margin: 0; }
.vb-css-info code { font-size: 12px; }
.vb-css-text { min-height: 200px; }
.vb-css-notes { margin: 0; padding: 6px 10px 6px 26px; border-radius: 6px; background: var(--b-warn-soft); color: var(--b-warn); font-size: 12px; }
.vb-css-classes { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; }
.vb-css-classes .vb-chip { border: 0; cursor: pointer; padding: 3px 10px; font-family: var(--b-mono); }
.vb-css-out summary { cursor: pointer; font-size: 12.5px; color: var(--b-muted); }
.vb-css-out pre { max-height: 220px; overflow: auto; }

/* ---------- button: API request ---------- */
.vb-btnreq { display: grid; gap: 12px; margin-top: 8px; }
.vb-btnreq-keys { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 4px 12px; max-height: 180px; overflow: auto; padding: 4px 0; }
.vb-btnreq-try { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.vb-btnreq-result { display: grid; gap: 8px; justify-items: start; padding: 10px 12px; border: 1px solid var(--b-border); border-radius: 8px; background: var(--b-panel); font-size: 12.5px; }
.vb-btnreq-result ul { margin: 0; padding-left: 18px; }
.vb-btnreq-keys code { font-size: 11.5px; color: var(--b-muted); }
/* Form theme */
.vb-theme { display: grid; grid-template-columns: minmax(0, 1fr) minmax(220px, 300px); gap: 20px; align-items: start; }
@media (max-width: 720px) { .vb-theme { grid-template-columns: 1fr; } }
.vb-theme-fields { display: grid; gap: 14px; }
.vb-theme-swatches { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.vb-theme-swatch { width: 26px; height: 26px; border-radius: 50%; border: 2px solid var(--b-panel); box-shadow: 0 0 0 1px var(--b-border); cursor: pointer; padding: 0; }
.vb-theme-swatch.vb-on { box-shadow: 0 0 0 2px var(--b-text); }
.vb-theme-swatches input[type="color"] { width: 30px; height: 30px; padding: 0; border: 1px solid var(--b-border); border-radius: 8px; background: none; cursor: pointer; }
.vb-theme-preview { position: sticky; top: 0; padding: 16px; border-radius: 10px; background: var(--b-bg); border: 1px solid var(--b-border); }
.vb-theme-card { display: grid; gap: 8px; padding: 16px; border-radius: var(--v-radius-lg); background: var(--v-color-surface); border: 1px solid var(--v-color-border); }
.vb-theme-actions { display: flex; gap: 8px; margin-top: 6px; }
/* Action steps */
.vb-actions { display: grid; gap: 8px; justify-items: start; }
.vb-actions-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; width: 100%; counter-reset: step; }
.vb-action { display: grid; gap: 8px; padding: 10px 12px; border: 1px solid var(--b-border); border-radius: 8px; background: var(--b-panel); }
.vb-action-head { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.vb-action-n { display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: var(--b-primary-soft); color: var(--b-primary); font-size: 11px; font-weight: 700; }
.vb-action-tools { margin-left: auto; display: flex; gap: 2px; }
.vb-action-kinds { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 6px; width: 100%; }
.vb-action-kind { display: grid; gap: 2px; text-align: left; padding: 8px 10px; border: 1px solid var(--b-border); border-radius: 8px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.vb-action-kind:hover, .vb-action-kind:focus-visible { border-color: var(--b-primary); background: var(--b-primary-soft); }
.vb-action-kind b { font-size: 12.5px; }
.vb-action-kind span { font-size: 11.5px; color: var(--b-muted); }
.vb-action-when { display: grid; gap: 8px; }
.vb-action-branch { display: grid; gap: 6px; padding-left: 12px; border-left: 2px solid var(--b-border); }
.vb-action-branch-label { font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: var(--b-muted); }

/* ---------- responsive ---------- */
@media (max-width: 1280px) {
  .vb-main-split { grid-template-columns: 220px minmax(0, 1fr); grid-template-rows: minmax(0, 1.2fr) minmax(0, 1fr); }
  .vb-main-split .vb-preview { grid-column: 1 / -1; border-left: 0; border-top: 1px solid var(--b-border); }
}
@media (max-width: 900px) {
  .vb-top { flex-wrap: wrap; }
  .vb-main-builder, .vb-main-split { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .vb-main-split { grid-template-rows: auto minmax(0, 1fr) minmax(0, 1fr); }
  .vb-palette { border-right: 0; border-bottom: 1px solid var(--b-border); display: flex; gap: 8px; overflow-x: auto; padding: 8px; }
  .vb-palette > .vb-input, .vb-pal-search { flex: 0 0 180px; }
  .vb-pal-where, .vb-pal-empty { display: none; }
  .vb-group { display: contents; }
  .vb-group-title { display: none; }
  .vb-group-items { display: contents; }
  .vb-pal-item { flex: none; }
  .vb-canvas { padding: 12px; }
  .vb-canvas-page { padding: 14px; }
  .vb-brand-text, .vb-brand-badge { display: none; }
  .vb-ed-main { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto; }
  .vb-ed-preview { max-height: 30vh; border-top: 1px solid var(--b-border); }
  .vb-backdrop { padding: 0; }
  .vb-modal { width: 100%; height: 100%; border-radius: 0; }
  .vb-cond-rule { grid-template-columns: 1fr 1fr; }
  .vb-rule-item { grid-template-columns: 1fr; }
  .vb-rule-item > .vb-muted { grid-column: 1; }
}

.vb-script-help { margin-top: 6px; font-size: 12px; color: var(--b-muted); }
.vb-script-help > summary { cursor: pointer; list-style: revert; }
.vb-script-help-more { color: var(--b-primary); margin-left: 6px; }
.vb-script-help table { width: 100%; border-collapse: collapse; margin-top: 6px; table-layout: fixed; }
.vb-script-help th, .vb-script-help td { text-align: left; vertical-align: top; padding: 3px 6px; border-top: 1px solid var(--b-border); overflow-wrap: anywhere; }
.vb-script-help th { width: 38%; font-weight: 500; }
.vb-script-help-head { margin: 10px 0 0; font-weight: 600; }
.vb-features { display: grid; gap: 12px; min-width: 0; }
.vb-feature > legend { display: inline-flex; align-items: center; gap: 8px; text-transform: none; letter-spacing: 0; font-size: 13px; color: var(--b-text); }
.vb-feature-now { font-size: 11px; font-weight: 600; padding: 1px 8px; border-radius: 999px; background: var(--b-bg); color: var(--b-muted); }
.vb-feature-now.vb-feature-on { background: color-mix(in srgb, var(--b-cond) 14%, var(--b-panel)); color: var(--b-cond); }
.vb-feature-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap: 8px 12px; }
.vb-feature-code { grid-column: 1 / -1; }

.vb-rows { display: grid; gap: 4px; margin-bottom: 8px; }
.vb-rows-row { display: grid; gap: 6px; align-items: center; }
.vb-rows-head { font-size: 11px; color: var(--b-muted); font-weight: 600; }
.vb-rows-row input[type="checkbox"] { justify-self: center; }
.vb-sub { margin: 12px 0 2px; font-size: 12px; font-weight: 600; }
`;
