/** Grid extras (column menus, pages, row details, list fields): loaded with the Data Grid (it renders its own <style>, hoisted and shared by React). */
export const TABLE_CSS = `
/* Row details (nested tables) and list fields */
.vf-row-toggle { width: 34px; padding-left: 4px !important; padding-right: 0 !important; }
.vf-expander { display: inline-grid; place-items: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: var(--v-radius); background: transparent; color: var(--v-color-muted); cursor: pointer; }
.vf-expander:hover { background: var(--v-color-surface-alt); color: var(--v-color-text); }
.vf-expander:focus-visible { outline: none; box-shadow: var(--v-ring); }
.vf-expander svg { width: 15px; height: 15px; transition: transform .18s ease; }
.vf-expander[aria-expanded="true"] svg { transform: rotate(90deg); }
.vf-row-open > td { border-bottom-color: transparent; }
.vf-row-detail > td { padding: 0 8px 10px 34px !important; background: var(--v-color-surface); }
.vf-row-detail-body { display: grid; gap: 10px; padding: 12px 14px; border-left: 2px solid var(--v-color-primary-soft); border-radius: 0 var(--v-radius) var(--v-radius) 0; background: color-mix(in srgb, var(--v-color-surface-alt) 60%, transparent); }
.vf-listfield { display: grid; gap: 4px; min-width: 0; }
.vf-listfield-summary { display: inline-flex; align-items: center; gap: 8px; width: 100%; min-height: var(--v-control-h); padding: 0 10px; border: 1px solid var(--v-color-border); border-radius: var(--v-radius); background: var(--v-color-surface); color: var(--v-color-text); font: inherit; text-align: left; cursor: pointer; }
.vf-listfield-summary > span:first-child { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vf-listfield-summary:hover { border-color: var(--v-color-border-strong); }
.vf-listfield-summary:focus-visible { outline: none; border-color: var(--v-color-primary); box-shadow: var(--v-ring); }
.vf-listfield-summary svg { width: 14px; height: 14px; color: var(--v-color-muted); flex: none; }
.vf-listfield-summary[aria-expanded="true"] svg { transform: rotate(90deg); }
.vf-listfield-invalid { border-color: var(--v-color-danger); }
.vf-listfield-issues { padding: 1px 7px; border-radius: 999px; background: var(--v-color-danger-soft); color: var(--v-color-danger); font-size: 11.5px; font-weight: 650; white-space: nowrap; }
.vf-listfield-pop { display: grid; gap: 10px; max-height: min(70vh, 560px); overflow: auto; padding: 4px; }
.vf-listfield-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
/* Column headers: sort button, filtered mark, column menu (shown on hover / focus, always on touch) */
.vf-grid-head { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; }
.vf-grid-colmenu { display: inline-grid; place-items: center; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--v-color-muted); cursor: pointer; opacity: 0; transition: opacity .12s ease; }
.vf-grid-colmenu svg { width: 13px; height: 13px; }
th:hover .vf-grid-colmenu, .vf-grid-colmenu:focus-visible, .vf-grid-colmenu-open { opacity: 1; }
.vf-grid-colmenu:hover, .vf-grid-colmenu-open { background: var(--v-color-surface-alt); color: var(--v-color-text); }
.vf-grid-colmenu:focus-visible { outline: none; box-shadow: var(--v-ring); }
@media (hover: none) { .vf-grid-colmenu { opacity: 1; } }
.vf-grid-filtered { width: 6px; height: 6px; border-radius: 50%; background: var(--v-color-primary); flex: none; }
.vf-pager { justify-content: flex-end; margin: 8px 0 0; }
.vf-pager .vf-sheet-btn { min-width: 32px; }
.vf-pager .vf-sheet-btn:disabled { opacity: .45; cursor: default; }
.vf-pager .vf-sheet-input { font: inherit; padding: 3px 6px; border: 1px solid var(--s-border); border-radius: 6px; background: var(--s-surface); }
`;
