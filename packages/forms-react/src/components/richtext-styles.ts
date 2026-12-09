/** The editor chrome (loaded with the editor). Content styles are in styles.ts (view mode shows them too). */
export const RICH_TEXT_CSS = `
.vf-rt { position: relative; border: 1px solid var(--v-color-border); border-radius: var(--v-radius); background: var(--v-color-surface); transition: border-color .15s var(--v-ease), box-shadow .15s var(--v-ease); }
.vf-rt:hover:not(:focus-within) { border-color: var(--v-color-border-strong); }
.vf-rt:focus-within { border-color: var(--v-color-primary); box-shadow: var(--v-ring); }
.vf-rt-invalid { border-color: var(--v-color-danger); }
.vf-rt-invalid:focus-within { box-shadow: var(--v-ring-danger); }
.vf-rt-readonly { background: var(--v-color-readonly); }
.vf-rt-toolbar { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 2px; padding: 4px 6px; border-bottom: 1px solid var(--v-color-border); background: var(--v-color-surface-alt); border-radius: var(--v-radius) var(--v-radius) 0 0; }
.vf-rt-btn { position: relative; display: inline-grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--v-color-muted); font-size: 16px; cursor: pointer; transition: background-color .12s, color .12s; }
.vf-rt-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--v-color-text) 7%, transparent); color: var(--v-color-text); }
.vf-rt-btn:focus-visible, .vf-rt-select:focus-visible { outline: 2px solid var(--v-color-primary); outline-offset: 0; }
.vf-rt-btn:disabled { opacity: .35; cursor: default; }
.vf-rt-on, .vf-rt-on:hover:not(:disabled) { background: var(--v-color-primary-soft); color: var(--v-color-primary); }
.vf-rt-sep { width: 1px; height: 18px; margin: 0 4px; background: var(--v-color-border); }
.vf-rt-select { height: 28px; padding: 0 24px 0 8px; border: 1px solid transparent; border-radius: 4px; background: transparent url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2359636e' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 6px center / 12px; appearance: none; color: var(--v-color-text); font: inherit; font-size: 13px; cursor: pointer; max-width: 140px; }
.vf-rt-select:hover { background-color: color-mix(in srgb, var(--v-color-text) 7%, transparent); }
.vf-rt-narrow { max-width: 64px; }
.vf-rt-color { overflow: hidden; }
.vf-rt-color input[type="color"] { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.vf-rt-swatch { position: absolute; left: 7px; right: 7px; bottom: 4px; height: 3px; border-radius: 1px; }
.vf-rt-tablebar { display: flex; flex-wrap: wrap; gap: 2px; width: 100%; padding-top: 4px; margin-top: 2px; border-top: 1px dashed var(--v-color-border); }
.vf-rt-pop { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px; width: 100%; padding: 8px 2px 4px; }
.vf-rt-pop label { display: grid; gap: 4px; font-size: 12.5px; font-weight: 600; color: var(--v-color-muted); }
.vf-rt-pop .vf-input { width: 120px; }
.vf-rt-url { flex: 1 1 240px; }
.vf-rt-url .vf-input { width: 100%; }
.vf-rt-upload { position: relative; overflow: hidden; }
.vf-rt-upload input[type="file"] { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
.vf-rt .ProseMirror { min-height: var(--vf-rt-min, 160px); padding: 10px 12px; outline: none; overflow-wrap: anywhere; }
.vf-rt .ProseMirror p.is-editor-empty:first-child::before { content: attr(data-placeholder); float: left; height: 0; color: var(--v-color-placeholder); pointer-events: none; }
.vf-rt .ProseMirror .selectedCell::after { content: ""; position: absolute; inset: 0; background: color-mix(in srgb, var(--v-color-primary) 14%, transparent); pointer-events: none; }
.vf-rt .ProseMirror .column-resize-handle { position: absolute; right: -2px; top: 0; bottom: -2px; width: 4px; background: var(--v-color-primary); pointer-events: none; }
.vf-rt .ProseMirror.resize-cursor { cursor: col-resize; }
.vf-rt .ProseMirror img.ProseMirror-selectednode { outline: 2px solid var(--v-color-primary); }
.vf-rt-count { padding: 4px 12px 6px; border-top: 1px solid var(--v-color-border); color: var(--v-color-muted); font-size: 12px; text-align: right; font-variant-numeric: tabular-nums; }
`;
