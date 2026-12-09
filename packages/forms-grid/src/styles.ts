/**
 * Data Sheet styles. Uses the same design tokens as the form (--v-*), with fallbacks so a
 * sheet rendered outside <Form> still looks right. Hoisted once via <style href precedence>.
 */
export const FORMX_SHEET_CSS = `
.vf-sheet {
  --s-border: var(--v-color-border, #e2e8f0);
  --s-grid: #e2e8f0;
  --s-surface: var(--v-color-surface, #fff);
  --s-alt: #f8fafc;
  --s-head: #f1f5f9;
  --s-text: var(--v-color-text, #0f172a);
  --s-muted: var(--v-color-muted, #64748b);
  --s-primary: var(--v-color-primary, #4f46e5);
  --s-sel: rgba(79, 70, 229, 0.08);
  --s-danger: var(--v-color-danger, #dc2626);
  --s-locked: #f1f5f9;
  --s-radius: var(--v-radius-lg, 10px);
}
.vf-sheet {
  font: 13px/1.3 var(--v-font-body, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif);
  color: var(--s-text);
  border: 1px solid var(--s-border);
  border-radius: var(--s-radius);
  background: var(--s-surface);
  overflow: hidden;
  position: relative;
  min-width: 0;
}
.vf-sheet-toolbar {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px;
  padding: 10px 12px; border-bottom: 1px solid var(--s-border); background: var(--s-surface);
}
.vf-sheet-title { font-weight: 650; font-size: 14px; margin-right: auto; }
.vf-sheet-search {
  font: inherit; padding: 6px 10px; min-width: 180px; border: 1px solid var(--s-border);
  border-radius: 8px; background: var(--s-alt);
}
.vf-sheet-search:focus-visible { outline: 2px solid var(--s-primary); outline-offset: 0; background: var(--s-surface); }
.vf-sheet-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.vf-sheet-btn {
  font: inherit; padding: 5px 10px; border: 1px solid var(--s-border); border-radius: 8px;
  background: var(--s-surface); color: var(--s-text); cursor: pointer;
}
.vf-sheet-btn:hover:not(:disabled) { background: var(--s-head); }
.vf-sheet-btn:disabled { opacity: 0.45; cursor: default; }
.vf-sheet-btn:focus-visible { outline: 2px solid var(--s-primary); outline-offset: 1px; }
.vf-sheet-primary { background: var(--s-primary); border-color: var(--s-primary); color: #fff; }
.vf-sheet-primary:hover:not(:disabled) { background: var(--s-primary); filter: brightness(1.08); }
.vf-sheet-danger { color: var(--s-danger); }
.vf-sheet-status { color: var(--s-muted); font-size: 12px; font-variant-numeric: tabular-nums; min-width: 90px; text-align: right; }
.vf-sheet-errcount { color: var(--s-danger); font-weight: 600; }
.vf-sheet-busy { display: inline-flex; align-items: center; gap: 6px; color: var(--s-primary); font-weight: 600; }
.vf-sheet-spinner {
  width: 12px; height: 12px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent;
  animation: vf-sheet-spin 0.7s linear infinite;
}
@keyframes vf-sheet-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .vf-sheet-spinner { animation-duration: 2s; } }
.vf-sheet-info { background: #eef4ff !important; color: #1e3a8a !important; border-bottom-color: #c7d7fe !important; }
.vf-sheet-notice { padding: 6px 12px; background: #fff8e1; color: #6d4c00; border-bottom: 1px solid #f2e2a8; font-size: 12px; }

.vf-sheet-scroll { position: relative; overflow: auto; outline: none; overscroll-behavior: contain; contain: strict; }
.vf-sheet-scroll:focus-visible { box-shadow: inset 0 0 0 2px var(--s-primary); }
.vf-sheet-canvas { position: relative; }
.vf-sheet-head {
  position: sticky; top: 0; z-index: 4; display: flex; background: var(--s-head);
  border-bottom: 1px solid var(--s-border);
}
.vf-sheet-th {
  position: relative; flex: none; display: flex; align-items: center; box-sizing: border-box;
  border-right: 1px solid var(--s-grid); background: var(--s-head);
}
.vf-sheet-sort {
  all: unset; box-sizing: border-box; width: 100%; height: 100%; padding: 0 10px; cursor: pointer;
  display: flex; align-items: center; font-weight: 600; font-size: 12px; color: var(--s-muted);
  white-space: nowrap; overflow: hidden;
}
.vf-sheet-right .vf-sheet-sort { justify-content: flex-end; }
.vf-sheet-thlabel { overflow: hidden; text-overflow: ellipsis; }
.vf-sheet-sort:focus-visible { outline: 2px solid var(--s-primary); outline-offset: -2px; }
.vf-sheet-sort:disabled { cursor: default; }
.vf-sheet-sortmark { margin-left: 4px; color: var(--s-primary); font-size: 10px; }
.vf-sheet-sortmark sub { font-size: 9px; }
.vf-sheet-filtermark { width: 6px; height: 6px; margin-left: 5px; border-radius: 50%; background: var(--s-primary); flex: none; }
.vf-sheet-colmenu {
  all: unset; box-sizing: border-box; flex: none; width: 22px; height: 24px; margin-right: 4px; border-radius: 4px;
  display: grid; place-items: center; color: var(--s-muted); cursor: pointer; opacity: 0; font-size: 14px;
}
.vf-sheet-th:hover .vf-sheet-colmenu, .vf-sheet-colmenu:focus-visible, .vf-sheet-colmenu[aria-expanded="true"] { opacity: 1; }
.vf-sheet-colmenu:hover, .vf-sheet-colmenu[aria-expanded="true"] { background: var(--s-grid); }
.vf-sheet-colmenu:focus-visible { outline: 2px solid var(--s-primary); outline-offset: -2px; }
@media (hover: none) { .vf-sheet-colmenu { opacity: 1; } }
.vf-sheet-resize { position: absolute; right: -3px; top: 0; bottom: 0; width: 6px; cursor: col-resize; z-index: 1; }
.vf-sheet-resize:hover { background: var(--s-primary); opacity: 0.4; }

.vf-sheet-tr { position: absolute; left: 0; top: 0; display: flex; width: max-content; background: var(--s-surface); will-change: transform; }
.vf-sheet-odd { background: var(--s-alt); }
.vf-sheet-gutter {
  position: sticky; left: 0; z-index: 2; flex: none; box-sizing: border-box; display: flex; align-items: center;
  justify-content: flex-end; padding-right: 8px; color: var(--s-muted); font-size: 11px; font-variant-numeric: tabular-nums;
  background: var(--s-head); border-right: 1px solid var(--s-border); border-bottom: 1px solid var(--s-grid); width: 52px; user-select: none;
}
.vf-sheet-corner { border-bottom: 0; z-index: 5; }
.vf-sheet-gutter-sel { color: var(--s-primary); font-weight: 700; }
.vf-sheet-gutter-invalid { box-shadow: inset 3px 0 0 var(--s-danger); }
.vf-sheet-td {
  position: relative; flex: none; box-sizing: border-box; display: flex; align-items: center; padding: 0 10px;
  border-right: 1px solid var(--s-grid); border-bottom: 1px solid var(--s-grid);
  white-space: nowrap; overflow: hidden; cursor: cell; user-select: none; background: inherit;
}
.vf-sheet-text { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.vf-sheet-right { justify-content: flex-end; text-align: right; font-variant-numeric: tabular-nums; }
.vf-sheet-center { justify-content: center; }
.vf-sheet-pinned { position: sticky; z-index: 1; background: var(--s-surface); }
.vf-sheet-odd .vf-sheet-pinned { background: var(--s-alt); }
.vf-sheet-th.vf-sheet-pinned { z-index: 5; background: var(--s-head); }
.vf-sheet-locked { color: var(--s-muted); background-image: linear-gradient(var(--s-locked), var(--s-locked)); }
.vf-sheet-sel { background-image: linear-gradient(var(--s-sel), var(--s-sel)); }
.vf-sheet-active { box-shadow: inset 0 0 0 2px var(--s-primary); z-index: 2; }
.vf-sheet-invalid::after {
  content: ""; position: absolute; top: 0; right: 0; border-style: solid; border-width: 0 7px 7px 0;
  border-color: transparent var(--s-danger) transparent transparent;
}
.vf-sheet-invalid { box-shadow: inset 0 -2px 0 rgba(198, 40, 40, 0.35); }
.vf-sheet-active.vf-sheet-invalid { box-shadow: inset 0 0 0 2px var(--s-danger); }
.vf-sheet-filling { box-shadow: inset 0 0 0 1px var(--s-primary); background-image: linear-gradient(rgba(11,95,255,.05), rgba(11,95,255,.05)); }
.vf-sheet-fill {
  position: absolute; right: 1px; bottom: 1px; width: 7px; height: 7px; background: var(--s-primary);
  border: 1px solid #fff; cursor: crosshair; z-index: 3;
}
.vf-sheet-td input[type="checkbox"] { margin: 0; width: 15px; height: 15px; accent-color: var(--s-primary); cursor: pointer; }

/* In flow after the header, pushed below the rows; sticky keeps it at the bottom of the scrollport. */
.vf-sheet-totals {
  position: sticky; bottom: 0; display: flex; z-index: 3; font-weight: 650; background: var(--s-head);
  border-top: 1px solid var(--s-border);
}
.vf-sheet-totals .vf-sheet-td { cursor: default; background: var(--s-head); }

.vf-sheet-editor {
  position: absolute; z-index: 6; box-sizing: border-box; font: inherit; padding: 0 9px; margin: 0;
  border: 2px solid var(--s-primary); border-radius: 0; background: var(--s-surface); color: var(--s-text);
  outline: none; box-shadow: 0 6px 18px rgba(15, 23, 42, 0.16);
}
.vf-sheet-editor-area { min-height: 96px !important; padding: 6px 9px; resize: vertical; }
.vf-sheet-empty { position: absolute; left: 0; right: 0; top: 64px; text-align: center; color: var(--s-muted); }

.vf-sheet-popover {
  position: absolute; z-index: 10; left: 50%; top: 56px; transform: translateX(-50%);
  width: min(520px, calc(100% - 24px)); max-height: calc(100% - 72px); overflow: auto;
  padding: 16px; background: var(--s-surface); border: 1px solid var(--s-border); border-radius: var(--s-radius);
  box-shadow: 0 18px 48px rgba(15, 23, 42, 0.22); display: grid; gap: 12px;
}
.vf-sheet-popover-actions { display: flex; justify-content: flex-end; }


/* ---- row checkboxes, details, bulk bar, pager, column groups (Phase 2) ---- */
.vf-sheet-gutter { gap: 4px; }
.vf-sheet-rownum { margin-left: auto; }
.vf-sheet-check { margin: 0; flex: none; width: 14px; height: 14px; cursor: pointer; accent-color: var(--s-primary); }
.vf-sheet-corner { justify-content: flex-start; padding-left: 8px; }
.vf-sheet-detailsbtn { all: unset; box-sizing: border-box; flex: none; width: 20px; height: 20px; border-radius: 4px; display: grid; place-items: center; cursor: pointer; color: var(--s-muted); font-size: 12px; }
.vf-sheet-detailsbtn:hover, .vf-sheet-detailsbtn:focus-visible { background: var(--s-grid); color: var(--s-primary); }
.vf-sheet-detailsbtn:focus-visible { outline: 2px solid var(--s-primary); outline-offset: -2px; }
.vf-sheet-bulk { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; padding: 8px 12px; border-bottom: 1px solid var(--s-border); background: var(--s-sel); }
.vf-sheet-bulk-count { font-weight: 600; margin-right: 4px; }
.vf-sheet-pager { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px; padding: 8px 12px; border-top: 1px solid var(--s-border); }
.vf-sheet-groupband { position: sticky; top: 0; z-index: 4; display: flex; background: var(--s-head); border-bottom: 1px solid var(--s-grid); }
.vf-sheet-group { position: relative; flex: none; box-sizing: border-box; display: flex; align-items: center; justify-content: center; padding: 0 8px; font-size: 11px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.04em; color: var(--s-muted); border-right: 1px solid var(--s-grid); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; background: var(--s-head); }
.vf-sheet-group-none { border-right-color: transparent; }
.vf-sheet-groupband .vf-sheet-pinned { position: sticky; z-index: 3; }
.vf-sheet-empty .vf-sheet-linkbtn { margin-left: 8px; }
.vf-sheet-details { position: fixed; top: 0; right: 0; bottom: 0; width: min(440px, 100vw); max-height: none; border-radius: 0; display: flex; flex-direction: column; padding: 0; }
.vf-sheet-details-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 14px; border-bottom: 1px solid var(--s-border); }
.vf-sheet-details-nav { display: flex; gap: 6px; }
.vf-sheet-details-body { flex: 1; overflow: auto; padding: 12px 14px; display: grid; gap: 4px; }

.vf-sheet-grouprow { background: var(--s-head); font-weight: 500; }
.vf-sheet-grouprow .vf-sheet-td { background: var(--s-head); }
.vf-sheet-grouprow-sel .vf-sheet-td { background: var(--s-sel); }
.vf-sheet-grouplabel { overflow: visible; white-space: nowrap; z-index: 1; }
.vf-sheet-groupcount { color: var(--s-muted); font-weight: 400; margin-left: 6px; }
`;
