/** The date range calendar (loaded with it). */
export const DATE_RANGE_CSS = `
.vf-dr-pop { position: absolute; z-index: 30; top: calc(100% + 4px); left: 0; display: flex; max-width: min(720px, calc(100vw - 24px)); background: var(--v-color-surface); border: 1px solid var(--v-color-border); border-radius: var(--v-radius-lg); box-shadow: var(--v-shadow-pop); animation: vf-dr-in .16s var(--v-ease); }
.vf-dr-pop-right { left: auto; right: 0; }
@keyframes vf-dr-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
.vf-dr-presets { list-style: none; margin: 0; padding: 8px; display: grid; align-content: start; gap: 2px; border-right: 1px solid var(--v-color-border); background: var(--v-color-surface-alt); border-radius: var(--v-radius-lg) 0 0 var(--v-radius-lg); min-width: 128px; }
.vf-dr-preset { all: unset; box-sizing: border-box; display: block; width: 100%; padding: 6px 10px; border-radius: 4px; font-size: 13px; cursor: pointer; white-space: nowrap; color: var(--v-color-text); }
.vf-dr-preset:hover:not(:disabled) { background: color-mix(in srgb, var(--v-color-text) 6%, transparent); }
.vf-dr-preset:focus-visible { outline: 2px solid var(--v-color-primary); }
.vf-dr-preset-on { background: var(--v-color-primary-soft); color: var(--v-color-primary); font-weight: 600; }
.vf-dr-preset:disabled { opacity: .4; cursor: default; }
.vf-dr-main { position: relative; padding: 10px 12px 12px; min-width: 0; }
.vf-dr-nav { position: absolute; top: 8px; left: 8px; right: 8px; display: flex; justify-content: space-between; pointer-events: none; }
.vf-dr-navbtn { pointer-events: auto; display: inline-grid; place-items: center; width: 28px; height: 28px; border: 0; border-radius: 4px; background: transparent; color: var(--v-color-muted); font-size: 16px; cursor: pointer; }
.vf-dr-navbtn:hover { background: color-mix(in srgb, var(--v-color-text) 6%, transparent); color: var(--v-color-text); }
.vf-dr-navbtn:focus-visible { outline: 2px solid var(--v-color-primary); }
.vf-dr-months { display: flex; gap: 20px; }
.vf-dr-title { height: 28px; display: grid; place-items: center; font-weight: 600; font-size: 13.5px; margin-bottom: 4px; }
.vf-dr-grid { border-collapse: collapse; }
.vf-dr-grid th { width: 36px; height: 26px; padding: 0; font-size: 11.5px; font-weight: 600; color: var(--v-color-muted); text-align: center; }
.vf-dr-grid td { padding: 1px 0; text-align: center; }
.vf-dr-band { background: var(--v-color-primary-soft); }
.vf-dr-band-start { border-radius: 999px 0 0 999px; }
.vf-dr-band-end { border-radius: 0 999px 999px 0; }
.vf-dr-day { width: 34px; height: 34px; margin: 0 1px; border: 0; border-radius: 999px; background: transparent; color: var(--v-color-text); font: inherit; font-size: 13px; font-variant-numeric: tabular-nums; cursor: pointer; }
.vf-dr-day:hover:not(:disabled) { background: color-mix(in srgb, var(--v-color-text) 8%, transparent); }
.vf-dr-day:focus-visible { outline: 2px solid var(--v-color-primary); outline-offset: 0; }
.vf-dr-today { box-shadow: inset 0 0 0 1px var(--v-color-border-strong); font-weight: 600; }
.vf-dr-start, .vf-dr-end, .vf-dr-start:hover:not(:disabled), .vf-dr-end:hover:not(:disabled) { background: var(--v-color-primary); color: #fff; font-weight: 600; }
.vf-dr-preview.vf-dr-end { background: color-mix(in srgb, var(--v-color-primary) 70%, transparent); }
.vf-dr-day:disabled { color: var(--v-color-placeholder); opacity: .45; cursor: not-allowed; text-decoration: line-through; }
.vf-dr-times { display: flex; gap: 12px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--v-color-border); }
.vf-dr-times label { display: grid; gap: 4px; flex: 1; font-size: 12.5px; font-weight: 600; color: var(--v-color-muted); }
.vf-dr-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--v-color-border); }
.vf-dr-summary { flex: 1 1 200px; font-size: 13px; color: var(--v-color-muted); font-variant-numeric: tabular-nums; }
.vf-dr-foot .vf-btn { min-height: 30px; padding: 0 12px; }
@media (max-width: 640px) {
  .vf-dr-pop { flex-direction: column; left: 0; right: 0; max-width: none; }
  .vf-dr-presets { display: flex; overflow-x: auto; border-right: 0; border-bottom: 1px solid var(--v-color-border); border-radius: var(--v-radius-lg) var(--v-radius-lg) 0 0; }
  .vf-dr-preset { width: auto; }
  .vf-dr-months > .vf-dr-month + .vf-dr-month { display: none; }
  .vf-dr-grid th, .vf-dr-day { width: 40px; }
}
`;
