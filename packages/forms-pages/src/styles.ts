/**
 * Styles for the page components. They take the form's tokens (--v-*), so a theme or a form's
 * Custom CSS restyles them with the rest of the form. Hoisted once via <style href precedence>.
 */
export const FORMX_PAGES_CSS = `
.vf-form {
  --vp-accent: var(--v-color-primary, #4f46e5);
  --vp-accent-ink: var(--v-color-primary-hover, #4338ca);
  --vp-accent-soft: var(--v-color-primary-soft, #eef2ff);
  --vp-highlight: #d97706; --vp-highlight-soft: #fffbeb; --vp-highlight-ink: #92400e;
  --vp-surface: var(--v-color-surface, #fff); --vp-surface-2: var(--v-color-surface-alt, #f8fafc);
  --vp-line: var(--v-color-border, #e2e8f0); --vp-line-strong: var(--v-color-border-strong, #cbd5e1);
  --vp-ink: var(--v-color-text, #0f172a); --vp-muted: var(--v-color-muted, #64748b);
  --vp-ease: cubic-bezier(.16, 1, .3, 1);
  --vp-shadow-1: 0 1px 2px rgba(15, 23, 42, .05), 0 2px 8px rgba(15, 23, 42, .04);
  --vp-shadow-2: 0 10px 30px rgba(15, 23, 42, .10), 0 2px 6px rgba(15, 23, 42, .06);
}
.vp-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.vp-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 40px; padding: 0 18px; border-radius: 999px; border: 1px solid transparent; font: inherit; font-weight: 700; font-size: 14px; cursor: pointer; white-space: nowrap; transition: background .15s, transform .15s var(--vp-ease); }
.vp-btn:active { transform: translateY(1px); }
.vp-btn svg { width: 16px; height: 16px; }
.vp-btn-primary { background: var(--vp-accent); color: #fff; box-shadow: 0 6px 16px color-mix(in srgb, var(--vp-accent) 25%, transparent); }
.vp-btn-primary:hover { background: var(--vp-accent-ink); }
.vp-btn-primary:disabled { opacity: .5; cursor: not-allowed; box-shadow: none; }
.vp-btn-ghost { background: var(--vp-surface); color: var(--vp-ink); border-color: var(--vp-line-strong); }
.vp-btn-ghost:hover { border-color: var(--vp-ink); }
.vp-btn-sm { min-height: 32px; padding: 0 13px; font-size: 13px; }
.vp-icon-btn { display: grid; place-items: center; width: 34px; height: 34px; padding: 0; border: 1px solid var(--vp-line-strong); border-radius: 50%; background: var(--vp-surface); color: var(--vp-ink); cursor: pointer; }
.vp-icon-btn svg { width: 16px; height: 16px; }
.vp-placeholder, .vp-empty { display: grid; justify-items: center; gap: 8px; padding: 28px 16px; text-align: center; color: var(--vp-muted); border: 1.5px dashed var(--vp-line-strong); border-radius: 14px; font-size: 13.5px; }
.vp-placeholder svg { width: 22px; height: 22px; color: var(--vp-accent); }
.vp-empty b { color: var(--vp-ink); }

/* ---------- choice cards ---------- */
.vp-cards { display: grid; gap: 10px; }
.vp-card { position: relative; display: grid; justify-items: start; align-content: start; gap: 6px; padding: 14px 12px 12px; border: 1.5px solid var(--vp-line); border-radius: 14px; background: var(--vp-surface-2); color: var(--vp-ink); font: inherit; text-align: left; cursor: pointer; transition: border-color .15s, background .15s, transform .2s var(--vp-ease), box-shadow .2s; }
.vp-card:hover:not(:disabled) { border-color: var(--vp-line-strong); transform: translateY(-1px); }
.vp-card[aria-checked="true"] { border-color: var(--vp-accent); background: var(--vp-accent-soft); box-shadow: 0 0 0 3px color-mix(in srgb, var(--vp-accent) 14%, transparent); }
.vp-card:disabled { cursor: default; }
.vp-card-icon { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; background: var(--vp-surface); color: var(--vp-accent); box-shadow: var(--vp-shadow-1); }
.vp-card-icon svg { width: 22px; height: 22px; }
.vp-card-label { font-weight: 700; font-size: 14.5px; }
.vp-card-text { font-size: 12px; color: var(--vp-muted); line-height: 1.35; }
.vp-card-tick { position: absolute; top: 10px; right: 10px; width: 18px; height: 18px; border-radius: 50%; background: var(--vp-accent); color: #fff; display: grid; place-items: center; transform: scale(0); transition: transform .25s var(--vp-ease); }
.vp-card-tick svg { width: 12px; height: 12px; }
.vp-card[aria-checked="true"] .vp-card-tick { transform: scale(1); }
@media (max-width: 560px) { .vp-cards { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } }

/* ---------- page blocks: tokens ---------- */
.vf-form { --vp-r: var(--v-radius-lg, 10px); --vp-r-sm: var(--v-radius, 6px); }
.vp-tone-neutral { --vp-t: var(--vp-muted); --vp-t-soft: var(--vp-surface-2); --vp-t-ink: var(--vp-ink); }
.vp-tone-primary { --vp-t: var(--vp-accent); --vp-t-soft: var(--vp-accent-soft); --vp-t-ink: var(--vp-accent-ink); }
.vp-tone-success { --vp-t: #15803d; --vp-t-soft: #e8f6ec; --vp-t-ink: #14532d; }
.vp-tone-warning { --vp-t: #c2700b; --vp-t-soft: #fdf3e2; --vp-t-ink: #7c4a03; }
.vp-tone-danger { --vp-t: #c62828; --vp-t-soft: #fdeceb; --vp-t-ink: #8a1c1c; }
.vp-tone-info { --vp-t: #2563eb; --vp-t-soft: #eaf1ff; --vp-t-ink: #1e3a8a; }
.vp-fg-muted { color: var(--vp-muted); }
.vp-fg-primary { color: var(--vp-accent); } .vp-fg-success { color: #15803d; } .vp-fg-warning { color: #b45309; } .vp-fg-danger { color: #c62828; } .vp-fg-info { color: #2563eb; } .vp-fg-neutral { color: var(--vp-ink); }
.vp-align-start { text-align: start; justify-items: start; } .vp-align-center { text-align: center; justify-items: center; } .vp-align-end { text-align: end; justify-items: end; }
.vp-gap-none { gap: 0; } .vp-gap-xs { gap: 4px; } .vp-gap-sm { gap: 8px; } .vp-gap-md { gap: 14px; } .vp-gap-lg { gap: 22px; } .vp-gap-xl { gap: 32px; }

/* ---------- layout ---------- */
.vp-stack { display: flex; flex-direction: column; min-width: 0; }
.vp-stack.vp-row { flex-direction: row; align-items: center; }
.vp-stack.vp-wrap { flex-wrap: wrap; }
.vp-stack > * { min-width: 0; }
/* In a row, big blocks share the width (tables twice as much); badges, stats and buttons keep their size. */
.vp-stack.vp-row > :is(.vp-surface, .vp-repeater, .vp-status2, .vp-stack) { flex: 1 1 280px; }
.vp-stack.vp-row > :is(.vp-tree, .vp-cmp) { flex: 2 1 480px; }
.vp-stack.vp-row > .vf-field, .vp-stack.vp-row > div { margin: 0; }
@container (max-width: 640px) { .vp-stack-responsive.vp-row { flex-direction: column; align-items: stretch; } }
@media (max-width: 640px) { .vp-stack-responsive.vp-row { flex-direction: column; align-items: stretch; } }
.vp-grid { display: grid; min-width: 0; }
@media (max-width: 560px) { .vp-grid-fixed { grid-template-columns: minmax(0, 1fr) !important; } }

.vp-surface { position: relative; display: grid; gap: 12px; align-content: start; min-width: 0; border-radius: var(--vp-r); color: var(--vp-ink); background: var(--vp-surface); transition: border-color .18s, box-shadow .25s var(--vp-ease), transform .25s var(--vp-ease), background .18s; }
.vp-surface-outline { border: 1px solid var(--vp-line); }
.vp-surface-raised { border: 1px solid color-mix(in srgb, var(--vp-line) 60%, transparent); box-shadow: var(--vp-shadow-1); }
.vp-surface-tinted { background: var(--vp-t-soft); border: 1px solid color-mix(in srgb, var(--vp-t) 18%, transparent); }
.vp-surface-plain { background: transparent; }
.vp-pad-none { padding: 0; } .vp-pad-sm { padding: 10px; } .vp-pad-md { padding: 16px; } .vp-pad-lg { padding: 24px; }
.vp-surface-click { cursor: pointer; }
.vp-surface-click:hover { border-color: var(--vp-line-strong); box-shadow: var(--vp-shadow-2); transform: translateY(-2px); }
.vp-surface-click:focus-visible { outline: none; box-shadow: var(--v-ring, 0 0 0 3px color-mix(in srgb, var(--vp-accent) 25%, transparent)); }
.vp-surface-selected { border-color: var(--vp-accent) !important; box-shadow: 0 0 0 3px color-mix(in srgb, var(--vp-accent) 16%, transparent), var(--vp-shadow-1); }
.vp-surface-disabled { opacity: .55; pointer-events: none; }
.vp-surface-image { width: calc(100% + 2px); margin: -1px -1px 0; aspect-ratio: 16 / 9; object-fit: cover; border-radius: var(--vp-r) var(--vp-r) 0 0; }
.vp-surface-badge { position: absolute; top: -10px; right: 14px; padding: 3px 10px; border-radius: 999px; background: var(--vp-highlight); color: #fff; font-size: 11.5px; font-weight: 700; letter-spacing: .01em; box-shadow: 0 4px 10px color-mix(in srgb, var(--vp-highlight) 35%, transparent); }
.vp-surface-head { display: flex; align-items: center; gap: 12px; }
.vp-surface-icon { display: grid; place-items: center; flex: none; width: 40px; height: 40px; border-radius: 12px; background: var(--vp-t-soft); color: var(--vp-t); }
.vp-surface-icon svg { width: 22px; height: 22px; }
.vp-surface-title { font-weight: 700; font-size: 15.5px; line-height: 1.3; }
.vp-surface-subtitle { color: var(--vp-muted); font-size: 13px; }
.vp-surface-body { display: grid; gap: 10px; min-width: 0; }
.vp-surface-body:empty { display: none; }

/* ---------- content ---------- */
.vp-text { margin: 0; color: var(--vp-ink); overflow-wrap: anywhere; }
.vp-text-display { font-size: clamp(28px, 4.2vw, 44px); line-height: 1.06; font-weight: 800; letter-spacing: -.025em; text-wrap: balance; }
.vp-text-title { font-size: clamp(21px, 2.6vw, 28px); line-height: 1.15; font-weight: 750; letter-spacing: -.015em; text-wrap: balance; }
.vp-text-heading { font-size: 18px; line-height: 1.3; font-weight: 700; }
.vp-text-subheading { font-size: 15.5px; line-height: 1.35; font-weight: 650; }
.vp-text-body { font-size: 15px; line-height: 1.6; text-wrap: pretty; }
.vp-text-small { font-size: 13.5px; line-height: 1.5; color: var(--vp-muted); }
.vp-text-caption { display: block; font-size: 12px; color: var(--vp-muted); }
.vp-text-overline { display: block; font-size: 11.5px; font-weight: 700; letter-spacing: .09em; text-transform: uppercase; color: var(--vp-muted); }
.vp-clamp { display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; }

.vp-stat { display: grid; gap: 2px; min-width: 0; }
.vp-stat-label { font-size: 12.5px; color: var(--vp-muted); font-weight: 600; }
.vp-stat-value { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px; font-weight: 800; letter-spacing: -.02em; font-variant-numeric: tabular-nums; color: var(--vp-ink); }
.vp-stat-sm .vp-stat-value { font-size: 17px; } .vp-stat-md .vp-stat-value { font-size: 24px; } .vp-stat-lg .vp-stat-value { font-size: 34px; }
.vp-stat-affix { font-size: .55em; font-weight: 600; color: var(--vp-muted); letter-spacing: 0; }
.vp-stat-delta { font-size: 12.5px; font-weight: 700; letter-spacing: 0; margin-left: 4px; }
.vp-stat-hint { font-size: 12px; color: var(--vp-muted); }

.vp-badge { display: inline-flex; align-items: center; gap: 5px; width: fit-content; padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 650; line-height: 1.35; white-space: nowrap; }
.vp-badge svg { width: 13px; height: 13px; }
.vp-badge-soft { background: var(--vp-t-soft); color: var(--vp-t-ink); }
.vp-badge-solid { background: var(--vp-t); color: #fff; }
.vp-badge-outline { border: 1px solid color-mix(in srgb, var(--vp-t) 45%, transparent); color: var(--vp-t-ink); }

.vp-image { display: block; max-width: 100%; height: auto; background: var(--vp-surface-2); }
.vp-round-none { border-radius: 0; } .vp-round-md { border-radius: var(--vp-r); } .vp-round-full { border-radius: 50%; }

/* ---------- status ---------- */
.vp-status2 { display: grid; justify-items: center; gap: 14px; padding: 28px 20px; text-align: center; animation: vp-rise .5s var(--vp-ease) both; }
.vp-status2-compact { grid-template-columns: auto 1fr; justify-items: start; text-align: start; padding: 14px 16px; gap: 6px 14px; border-radius: var(--vp-r); background: var(--vp-t-soft); }
.vp-status2-compact .vp-status2-mark { width: 40px; height: 40px; grid-row: span 2; }
.vp-status2-compact .vp-status2-details, .vp-status2-compact .vp-status2-actions { grid-column: 1 / -1; }
.vp-status2-mark { position: relative; display: grid; place-items: center; width: 92px; height: 92px; color: var(--vp-t); }
.vp-status2-mark svg.vp-mark-draw { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 5; stroke-linecap: round; stroke-linejoin: round; }
.vp-status2-mark svg.vp-mark-draw circle { fill: var(--vp-t-soft); stroke-width: 4; stroke-dasharray: 290; stroke-dashoffset: 290; animation: vp-draw .7s var(--vp-ease) forwards; }
.vp-status2-mark svg.vp-mark-draw path { stroke-dasharray: 80; stroke-dashoffset: 80; animation: vp-draw .45s .45s var(--vp-ease) forwards; }
.vp-mark-icon { display: grid; place-items: center; width: 100%; height: 100%; border-radius: 50%; background: var(--vp-t-soft); }
.vp-mark-icon svg { width: 44%; height: 44%; }
.vp-status2-busy .vp-status2-mark::after { content: ''; position: absolute; inset: -6px; border-radius: 50%; border: 3px solid color-mix(in srgb, var(--vp-t) 18%, transparent); border-top-color: var(--vp-t); animation: vp-spin 1s linear infinite; }
.vp-status2-title { margin: 0; font-size: clamp(20px, 2.6vw, 26px); font-weight: 780; letter-spacing: -.015em; color: var(--vp-ink); }
.vp-status2-compact .vp-status2-title { font-size: 16px; }
.vp-status2-message { margin: 4px 0 0; max-width: 46ch; color: var(--vp-muted); font-size: 14.5px; line-height: 1.55; }
.vp-status2-details { display: grid; width: min(420px, 100%); margin: 4px 0 0; border: 1px solid var(--vp-line); border-radius: var(--vp-r); background: var(--vp-surface); text-align: start; }
.vp-status2-detail { display: flex; justify-content: space-between; gap: 16px; padding: 10px 14px; border-top: 1px solid var(--vp-line); font-size: 13.5px; }
.vp-status2-detail:first-child { border-top: 0; }
.vp-status2-detail dt { color: var(--vp-muted); }
.vp-status2-detail dd { margin: 0; font-weight: 650; font-variant-numeric: tabular-nums; text-align: end; }
.vp-status2-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.vp-status2-actions:empty { display: none; }
.vp-status2-actions .vf-field { margin: 0; }

.vp-steps { display: flex; list-style: none; margin: 0; padding: 0; counter-reset: none; }
.vp-steps-horizontal { align-items: flex-start; }
.vp-steps-vertical { flex-direction: column; gap: 0; }
.vp-step { position: relative; flex: 1; display: flex; gap: 10px; min-width: 0; }
.vp-steps-horizontal .vp-step { flex-direction: column; align-items: center; text-align: center; }
.vp-steps-horizontal .vp-step:not(:last-child)::after { content: ''; position: absolute; top: 14px; left: calc(50% + 20px); right: calc(-50% + 20px); height: 2px; border-radius: 2px; background: var(--vp-line); }
.vp-steps-vertical .vp-step { padding-bottom: 18px; }
.vp-steps-vertical .vp-step:not(:last-child)::after { content: ''; position: absolute; left: 14px; top: 34px; bottom: 4px; width: 2px; background: var(--vp-line); }
.vp-step-done::after { background: var(--vp-accent) !important; }
.vp-step-dot { display: grid; place-items: center; flex: none; width: 30px; height: 30px; border-radius: 50%; border: 2px solid var(--vp-line-strong); background: var(--vp-surface); color: var(--vp-muted); font-size: 12.5px; font-weight: 700; transition: all .3s var(--vp-ease); }
.vp-step-dot svg { width: 15px; height: 15px; }
.vp-step-done .vp-step-dot { background: var(--vp-accent); border-color: var(--vp-accent); color: #fff; }
.vp-step-current .vp-step-dot { border-color: var(--vp-accent); color: var(--vp-accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--vp-accent) 16%, transparent); }
.vp-step-failed .vp-step-dot { background: #c62828; border-color: #c62828; color: #fff; }
.vp-step-text { display: grid; gap: 2px; padding-top: 5px; }
.vp-step-label { font-size: 13.5px; font-weight: 650; color: var(--vp-ink); }
.vp-step-todo .vp-step-label { color: var(--vp-muted); font-weight: 550; }
.vp-step-hint { font-size: 12px; color: var(--vp-muted); }

/* ---------- repeater ---------- */
.vp-repeater { display: grid; gap: 14px; min-width: 0; }
.vp-rep-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.vp-rep-search { flex: 1 1 220px; max-width: 360px; }
.vp-rep-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.vp-chip { padding: 6px 12px; border: 1px solid var(--vp-line-strong); border-radius: 999px; background: var(--vp-surface); color: var(--vp-ink); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; transition: all .15s; }
.vp-chip:hover { border-color: var(--vp-ink); }
.vp-chip-on { background: var(--vp-ink); border-color: var(--vp-ink); color: var(--vp-surface); }
.vp-rep-sort { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--vp-muted); margin-left: auto; }
.vp-rep-sort select { width: auto; }
.vp-rep-count { font-size: 12.5px; color: var(--vp-muted); }
.vp-rep-items { min-width: 0; }
.vp-rep-list { display: grid; }
.vp-rep-grid { display: grid; }
.vp-rep-carousel { display: grid; grid-auto-flow: column; overflow-x: auto; scroll-snap-type: x mandatory; padding: 6px 2px 14px; scrollbar-width: thin; }
.vp-rep-carousel > * { scroll-snap-align: start; }
.vp-rep-item { display: grid; min-width: 0; animation: vp-rise .45s var(--vp-ease) both; animation-delay: calc(var(--i, 0) * 40ms); }
.vp-rep-item > .vf-field, .vp-rep-item > div { margin: 0; }
.vp-rep-empty { margin: 0; padding: 28px 16px; text-align: center; color: var(--vp-muted); border: 1.5px dashed var(--vp-line-strong); border-radius: var(--vp-r); font-size: 14px; }
.vp-rep-more { justify-self: center; }
.vp-skeleton { display: grid; gap: 10px; padding: 16px; border: 1px solid var(--vp-line); border-radius: var(--vp-r); background: var(--vp-surface); animation: vp-rise .4s var(--vp-ease) both; animation-delay: calc(var(--i, 0) * 60ms); }
.vp-skeleton span { display: block; height: 12px; border-radius: 6px; background: linear-gradient(90deg, var(--vp-surface-2) 0%, color-mix(in srgb, var(--vp-line) 70%, var(--vp-surface)) 50%, var(--vp-surface-2) 100%); background-size: 200% 100%; animation: vp-shimmer 1.2s linear infinite; }
.vp-skeleton span:nth-child(1) { width: 55%; height: 16px; } .vp-skeleton span:nth-child(2) { width: 85%; } .vp-skeleton span:nth-child(3) { width: 35%; height: 22px; margin-top: 6px; }

/* ---------- compare ---------- */
.vp-cmp { display: grid; gap: 10px; min-width: 0; }
.vp-cmp-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.vp-switch { display: inline-flex; align-items: center; gap: 8px; font-size: 13.5px; font-weight: 600; cursor: pointer; }
.vp-switch input { appearance: none; width: 34px; height: 20px; border-radius: 999px; background: var(--vp-line-strong); position: relative; cursor: pointer; transition: background .2s; margin: 0; }
.vp-switch input::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.2); transition: transform .2s var(--vp-ease); }
.vp-switch input:checked { background: var(--vp-accent); }
.vp-switch input:checked::after { transform: translateX(14px); }
.vp-switch input:focus-visible { outline: none; box-shadow: var(--v-ring); }
.vp-cmp-scroll { overflow-x: auto; border: 1px solid var(--vp-line); border-radius: var(--vp-r); background: var(--vp-surface); }
.vp-cmp-table { width: 100%; min-width: calc(180px + var(--cols, 2) * 170px); border-collapse: separate; border-spacing: 0; font-size: 13.5px; }
.vp-cmp-table th, .vp-cmp-table td { padding: 11px 14px; border-bottom: 1px solid var(--vp-line); text-align: start; vertical-align: middle; }
.vp-cmp-table thead th { position: sticky; top: 0; z-index: 2; background: var(--vp-surface); vertical-align: bottom; border-bottom: 1px solid var(--vp-line-strong); }
.vp-cmp-table tbody th[scope="row"], .vp-cmp-corner { position: sticky; left: 0; z-index: 1; background: var(--vp-surface); font-weight: 600; color: var(--vp-muted); width: 180px; box-shadow: 1px 0 0 var(--vp-line); }
.vp-cmp-corner { z-index: 3 !important; }
.vp-cmp-head { display: grid; gap: 3px; justify-items: start; }
.vp-cmp-name { font-weight: 750; font-size: 14.5px; color: var(--vp-ink); }
.vp-cmp-sub { font-size: 12.5px; font-weight: 500; color: var(--vp-muted); }
.vp-cmp-pick { margin-top: 8px; }
.vp-cmp-group th { background: var(--vp-surface-2) !important; color: var(--vp-ink) !important; font-size: 11.5px; font-weight: 750; letter-spacing: .07em; text-transform: uppercase; position: sticky; left: 0; }
.vp-cmp-table td { color: var(--vp-ink); font-variant-numeric: tabular-nums; }
.vp-cmp-table td svg { width: 15px; height: 15px; vertical-align: -3px; margin-inline-end: 6px; }
.vp-cmp-yes svg { color: #15803d; }
.vp-cmp-no { color: var(--vp-muted) !important; }
.vp-cmp-no svg { color: var(--vp-line-strong); }
.vp-cmp-differs th[scope="row"] { color: var(--vp-ink); }
.vp-cmp-differs td { background: color-mix(in srgb, var(--vp-accent-soft) 35%, transparent); }
.vp-cmp-best { font-weight: 750; }
.vp-cmp-best-tag { display: inline-block; margin-inline-start: 8px; padding: 1px 7px; border-radius: 999px; background: #e8f6ec; color: #14532d; font-size: 11px; font-weight: 700; }
.vp-cmp-table tbody tr:last-child > * { border-bottom: 0; }
.vp-cmp-table tbody tr { animation: vp-rise .35s var(--vp-ease) both; }

/* ---------- tree grid ---------- */
.vp-tree { display: grid; gap: 10px; min-width: 0; }
.vp-tree-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.vp-tree-scroll { overflow: auto; border: 1px solid var(--vp-line); border-radius: var(--vp-r); background: var(--vp-surface); }
.vp-tree-grid { min-width: max-content; width: 100%; font-size: 13.5px; }
.vp-tree-row { display: grid; grid-template-columns: var(--vp-tree-cols); align-items: center; min-height: 38px; border-bottom: 1px solid var(--vp-line); outline: none; }
.vp-tree-row:last-child { border-bottom: 0; }
.vp-tree-head { position: sticky; top: 0; z-index: 2; background: var(--vp-surface-2); font-size: 12px; font-weight: 700; letter-spacing: .02em; color: var(--vp-muted); }
.vp-tree-cell { display: flex; align-items: center; gap: 6px; min-width: 0; padding: 0 12px; overflow: hidden; white-space: nowrap; }
.vp-tree-cell.vp-align-end { justify-content: flex-end; } .vp-tree-cell.vp-align-center { justify-content: center; }
.vp-tree-text { overflow: hidden; text-overflow: ellipsis; }
.vp-tree-num { font-variant-numeric: tabular-nums; }
.vp-tree-parent { font-weight: 650; }
.vp-tree-parent .vp-tree-cell:not(:first-child) { color: var(--vp-ink); }
.vp-tree-click { cursor: pointer; }
.vp-tree-row:not(.vp-tree-head):hover { background: color-mix(in srgb, var(--vp-accent-soft) 40%, transparent); }
.vp-tree-row:focus-visible { box-shadow: inset 0 0 0 2px var(--vp-accent); }
.vp-tree-selected { background: var(--vp-accent-soft) !important; }
.vp-tree-selected .vp-tree-cell:first-child svg { width: 15px; height: 15px; color: var(--vp-accent); flex: none; }
.vp-tree-twisty { display: inline-grid; place-items: center; flex: none; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--vp-muted); cursor: pointer; }
.vp-tree-twisty:hover { background: var(--vp-surface-2); color: var(--vp-ink); }
.vp-tree-twisty svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; transition: transform .18s var(--vp-ease); }
.vp-tree-row[aria-expanded="true"] .vp-tree-twisty svg { transform: rotate(90deg); }
.vp-tree-leaf { flex: none; width: 22px; }
.vp-tree-leaf::before { content: ''; display: block; width: 5px; height: 5px; margin: auto; border-radius: 50%; background: var(--vp-line-strong); }
@media (prefers-reduced-motion: reduce) { .vp-tree-twisty svg { transition: none; } }

/* ---------- selection bar ---------- */
.vp-selbar { position: sticky; bottom: 12px; z-index: 30; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; width: min(720px, 100%); margin: 8px auto 0; padding: 10px 12px 10px 18px; border-radius: 999px; background: var(--vp-ink); color: var(--vp-surface); box-shadow: 0 16px 40px rgba(0,0,0,.22); animation: vp-pop .35s var(--vp-ease) both; }
.vp-selbar-text { font-weight: 700; font-size: 14px; }
.vp-selbar-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.vp-selbar-actions .vf-field { margin: 0; }
.vp-selbar-clear.vf-btn { min-height: 0; padding: 6px 10px; background: transparent !important; border: 0 !important; box-shadow: none !important; color: inherit !important; opacity: .8; text-decoration: underline; text-underline-offset: 3px; }
.vp-selbar-clear.vf-btn:hover { opacity: 1; }
.vp-selbar .vf-btn:not(.vp-selbar-clear) { border-radius: 999px; }
@media (max-width: 560px) { .vp-selbar { border-radius: var(--vp-r); } }

/* ---------- motion ---------- */
@keyframes vp-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@keyframes vp-pop { from { opacity: 0; transform: translateY(16px) scale(.97); } to { opacity: 1; transform: none; } }
@keyframes vp-draw { to { stroke-dashoffset: 0; } }
@keyframes vp-spin { to { transform: rotate(360deg); } }
@keyframes vp-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) {
  .vp-status2, .vp-rep-item, .vp-skeleton, .vp-selbar, .vp-cmp-table tbody tr { animation: none; }
  .vp-status2-mark svg.vp-mark-draw circle, .vp-status2-mark svg.vp-mark-draw path { animation: none; stroke-dashoffset: 0; }
  .vp-status2-busy .vp-status2-mark::after, .vp-skeleton span { animation-duration: 3s; }
  .vp-surface-click:hover { transform: none; }
}
.vp-anim { position: relative; display: grid; justify-items: center; gap: 8px; }
.vp-anim-label { color: var(--v-color-muted); font-size: 14px; text-align: center; }
.vp-anim-count { font-size: 28px; font-weight: 700; font-variant-numeric: tabular-nums; }
.vp-anim-confetti { position: absolute; inset: 0 0 auto 0; height: 0; overflow: visible; pointer-events: none; }
.vp-anim-confetti i { position: absolute; top: 0; width: 7px; height: 11px; border-radius: 2px; }
.vp-anim-spin { animation: vp-spin 1s linear infinite; }
@keyframes vp-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .vp-anim-spin { animation-duration: 3s; } }
.vf-code { position: relative; min-width: 0; }
.vf-code-frame { display: block; width: 100%; border: 0; background: transparent; }
.vf-code-host { display: block; }
.vf-code-off { padding: 12px 14px; border: 1px dashed var(--v-color-border-strong); border-radius: var(--v-radius); color: var(--v-color-muted); font-size: 13px; }
.vf-code-preview { outline: 1px dashed #b26a00; outline-offset: 2px; }
.vf-code-badge { position: absolute; top: -10px; right: 8px; z-index: 1; font-size: 11px; padding: 1px 8px; border-radius: 999px; background: #fff4d6; color: #8a5a00; }
`;
