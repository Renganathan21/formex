/** Pick List CSS: loaded with the Pick List (it renders its own <style>, hoisted and shared by React). */
export const PICKLIST_CSS = `
/* "Create new" opened as a dialog: the app's create page in a frame over the form. */
.vf-pl-frame-backdrop { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 24px; background: rgba(15, 23, 42, .45); }
.vf-pl-frame { display: grid; grid-template-rows: auto minmax(0, 1fr); width: min(960px, 100%); height: min(760px, 100%); background: var(--v-color-surface, #fff); border-radius: var(--v-radius-lg, 10px); box-shadow: 0 24px 64px rgba(15, 23, 42, .35); overflow: hidden; }
.vf-pl-frame-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px 10px 16px; border-bottom: 1px solid var(--v-color-border, #e3e8ef); font-size: 14px; }
.vf-pl-frame-close { display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--v-color-muted, #667085); cursor: pointer; }
.vf-pl-frame-close:hover { background: var(--v-color-surface-alt, #f4f6f9); color: var(--v-color-text, #101828); }
.vf-pl-frame-close:focus-visible { outline: 2px solid var(--v-color-primary, #4f46e5); }
.vf-pl-frame-body { width: 100%; height: 100%; border: 0; }
@media (max-width: 640px) { .vf-pl-frame-backdrop { padding: 0; } .vf-pl-frame { width: 100%; height: 100%; border-radius: 0; } }
.vf-pick-search { display: flex; gap: 8px; padding: 12px 16px; }
.vf-pick-tablewrap { overflow: auto; padding: 0 16px; min-height: 120px; }
.vf-pick-table { width: 100%; border-collapse: collapse; font-size: .92rem; }
.vf-pick-table th { position: sticky; top: 0; background: var(--v-color-surface-alt); text-align: left; padding: 8px; border-bottom: 1px solid var(--v-color-border); white-space: nowrap; }
.vf-pick-table td { padding: 8px; border-bottom: 1px solid var(--v-color-border); }
.vf-pick-row { cursor: pointer; }
.vf-pick-row:hover, .vf-pick-row:focus-visible { background: rgba(79, 70, 229, .06); outline: none; }
.vf-pick-top { display: grid; gap: 8px; padding-bottom: 8px; }
.vf-pick-top .vf-pick-search { padding-bottom: 0; flex-wrap: wrap; }
.vf-pick-search > .vf-input { flex: 1 1 200px; min-width: 0; }
.vf-pick-saved { flex: 0 1 200px; }
.vf-pick-filters { padding: 0 16px; }
.vf-pick-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 16px; align-items: center; }
.vf-pick-chips .vf-sheet-chips { display: contents; }
.vf-pick-fixed { padding-right: 10px; opacity: .85; }
.vf-pick-sort { all: unset; cursor: pointer; font-weight: 600; }
.vf-pick-sort:focus-visible { outline: 2px solid var(--v-color-primary); outline-offset: 2px; }
.vf-pick-colfilters th { top: 37px; padding: 4px 8px; }
.vf-pick-colfilters .vf-input { padding: 4px 6px; font-size: .85rem; font-weight: 400; }
.vf-pick-check { width: 32px; }
.vf-pick-picked { background: rgba(79, 70, 229, .08); }
.vf-pick-create { color: var(--v-color-primary); border-top: 1px solid var(--v-color-border); }
.vf-pick-actions { display: flex; gap: 8px; }
.vf-chip-open { all: unset; cursor: pointer; text-decoration: underline; }
.vf-chip-open:focus-visible { outline: 2px solid var(--v-color-primary); }
.vf-pick-pager { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 10px 16px; border-top: 1px solid var(--v-color-border); color: var(--v-color-muted); font-size: .9rem; }
`;
