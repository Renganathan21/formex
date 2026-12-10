# FormX

A schema-compatible replacement for the Form.io builder and form view. The project aims to load, render, calculate and validate Form.io schemas the same way, with a faster grid and one expression engine for JSON Logic and JavaScript. Packages are currently marked `UNLICENSED`.

The build follows the *FormX — Form.io Replica Build Spec* (Nov 11, 2026). Section numbers below refer to that spec.

## Quick start

With Node 22.12+ and Corepack installed, run:

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Open Studio at `http://127.0.0.1:3000/`. Visit `/playground` to try individual components and `/grid` for the 5,000-row Data Sheet demo. Run `corepack pnpm lint`, `corepack pnpm typecheck`, `corepack pnpm test`, and `corepack pnpm harness` to check your changes.

## Status

| Phase | Scope | State |
|---|---|---|
| 0. Harness | Monorepo, compatibility harness, perf baseline | **Done** — gate passes on synthetic seeds |
| 1. Headless core | Loader, data model, evaluator, change engine, `process()` | **Done** — open items below |
| 2. Form view | React 18.3 / 19 components, wizard, i18n, the six customs | **Done**: gate passes (see below) |
| 3. Grid | Virtualised grid, batch API, filter / sort / export | **Import and order gate done**; the 4× throttle budgets are not met yet (see below) |
| 4a. Builder | Palette, canvas, editors, live preview and test lab | **Done**: checks (lint), dependency inspector, save review with schema diff, test lab, both Form.io gate tests pass (see below) |
| 4b. Pages | `formx*` page components, code sandbox, motion | **Done**: code blocks in an iframe sandbox, compile at save, hash approval, motion and the animation block; both gate checks pass in Chromium (see below) |
| 5. Migration | host application behind a per-form flag | **Started**: drop-in form and builder, the app's JSON Logic operations, inlineEditFilterGrid on the Data Sheet (this repo). Not yet wired into the app and creator repos. The phase 3 speed targets are deferred (the user's choice, 21 Nov 2026) |

**Phase 0 gate** (section 18): *harness runs green against Form.io alone; perf baseline numbers recorded.*
- `pnpm test` runs every fixture through stock `@formio/js` 5.2.5 and requires it to reproduce its recorded golden.
- `tools/perf-bench/results/formio-5.2.5.baseline.json` holds the section 13 baseline.
- Real schemas: two host application forms (claims, receivable allocation) run in `fixtures/private/` (git-ignored) with synthetic submissions; both match Form.io. More are needed for the 50-schema target (see *Adding real schemas*).
- The harness blocks all network access (`tools/compat-harness/src/network.ts`): real forms call `fetch()` from custom JS and must never reach a live API.

**Phase 1 gate**: *100% of seed schemas produce identical data and errors headlessly; cycle detection test; sandbox escape tests fail to escape.*
- `pnpm harness`: FormX matches Form.io on all 20 seed cases (data, errors, visible set).
- `packages/forms-core/test`: 121 tests — JSON Logic parity with json-logic-js 2.0.5, modes, triggers, grids, nesting, the same rule as JS / JSON Logic / `$expr` in every slot, incremental vs full recalculation, cycle detection, loader round-trip.
- Sandbox: the "sandboxed" evaluator hides page globals, but the constructor escape still works (a `todo` test). A real boundary needs the QuickJS isolate — see Q4.

**Phase 2 gate**: *customs match the class versions; green on React 19 / next / canary; zero React Compiler and hooks lint errors; no classes; visual snapshots; axe; seed schemas diff clean in the browser.*
- Done: zero React Compiler / hooks lint errors with no disable comments; no classes; all 20 seed schemas render in `<Form>` (jsdom) with Form.io's data and exactly its visible inputs on screen; 13 interaction tests (calculation, conditionals, submit and error summary, `validateOn: blur`, view mode, datagrid, editgrid, wizard, custom component, per-field re-render isolation, StrictMode).
- Customs: `PickListComponent` (forms-react) and `DownloadFile`, `TableCustom`, `InputPopup`, `UrlOpenerComponent` (`@formx/forms-adapter`, with host providers for downloads and AI). A saved record loads and submits unchanged in edit and view mode. `inlineEditFilterGrid` is replaced by the Data Sheet (spec phase 5); its Excel import with review becomes the grid's import (phase 3).
- React versions: every React package's tests pass on React 18.3, 19.3.1, `next` (19.3.0-canary-d5736f09-20260507) and `canary` (19.3.0-canary-6ff25743-20261117), checked 19 Nov 2026. CI runs all four.
- In Chromium (`pnpm test:browser`, `tools/browser-tests`):
  - all 20 seed schemas match the Form.io goldens;
  - axe finds no WCAG 2.1 A / AA violation in any of the 59 registered components, in create or view mode (a guard test proves axe sees the form);
  - each component has a visual snapshot (58; the Data Source has no UI).

## Decisions taken while building

The open questions in spec section 19 that the build could not wait for. Each is easy to revisit.

| Question | Decision | Why |
|---|---|---|
| Q9 view mode | Show/hide and disable rules run (conditionals, logic *property* actions); calculations, defaults, value actions, `clearOnHide` and validation do not. Data out = data in. | Team instruction. |
| Q1 where `$expr` lives | Both: `formx.<slot>` wins over the Form.io string; inline `$expr` also works. | Two-way compatible now; inline after Form.io is gone. |
| Q4 evaluator | `trusted` (Form.io-compatible) is the default; `sandboxed` hides globals but is not a security boundary. | Only admins edit forms today; QuickJS is a separate decision. |
| Q5 dates | Native `Date`, Moment semantics (month-end clamping, truncating `diff`), no dependency. | Smallest; swap in date-fns or Temporal behind the same op names later. |
| Q10 `redrawOn` | String, array and `"data"` all accepted; they gate calculation like the patched Form.io. | Stock 5.2.5 `checkRefreshOn` and the patch's calculate guard both accept arrays; the app only writes `"data"` today. |
| Loops (redrawOn / calculateValue / logic) | Never recursive: at most 4 settle passes per change, a field is written at most 3 times per change, change handlers that call `setValue` are queued (max 16). Each stopped loop is reported once through `onLoop` (default `console.warn`). | A loop between forms fields must not hang the page; converging `redrawOn: "data"` chains settle quietly. |
| `allowCalculateOverride` on load | A value loaded from a submission is kept and locked (Form.io `fromSubmission`). | Found with the real claims form. |
| Same-value columns (`formx.sync`) | A grid column with `"formx": { "sync": { "matchOn": ["currencyName", "status"] } }` copies a user edit to every other row whose matchOn values are equal (objects by `id`, text ignoring case and spaces). Locked or hidden target cells are skipped; blank match values never sync. Copies join the same change: one recalculation, one undo. | Replaces the receivable-allocation ROE blur script, which used `instance.root.getComponent` and `setTimeout` and cannot run outside Form.io. |
| Logic `event: "blur"` | Fires on `touch()` (field blur), not on every change. | Found with the real receivable-allocation form. |
| Edit mode logic | Logic value / custom actions do not write on load; property actions do. | Same reasoning as patch item 2 for calculations. |
| Q12 code-block approval | Only admins approve a code block's hash. Anyone can preview unapproved code; outside preview it is refused. | Team decision, 19 Nov 2026. |
| Submission | `persistent: false` (buttons by default) and `client-only` keys are stripped from the submitted payload, kept in in-memory data. | Spec section 4. |

**Phase 3 gate**: *section 13 budgets met under 4× throttle; filter / sort never changes submission.data order; export round-trips through import with no diff.*
- Done: export → import is a no-op for CSV and Excel from a sorted view (jsdom and Chromium); sort, search, filter and grouping leave `submission.data` in stored order in the Data Grid, Edit Grid and Data Sheet; a bulk update is one change event.
- Not met: the 4× throttle budgets. `pnpm perf:formx` (Chromium, React production build, median of 3, 20 Nov 2026, i7-1185G7). Stock Form.io from the phase 0 baseline:

  | Scenario | Budget | Data Sheet | Data Grid | Stock Form.io |
  |---|---|---|---|---|
  | Initial render, 1,000 rows × 12 cols | < 800 ms | 1,285 ms | 1,857 ms | > 120 s |
  | Edit one cell, footer total updates | < 50 ms | 78 ms | 572 ms | 17.6 s |
  | Bulk update 600 rows (ROE) | < 150 ms | 200–317 ms | 2,319 ms | freezes |
  | Filter 5,000 rows by text | < 100 ms | 326 ms | 3,623 ms | n/a |
  | Memory, 5,000 rows | < 150 MB | **28 MB** | **51 MB** | n/a |
  | Initial render, 5,000 × 20, 10 calculated | < 1 s | 6.4 s | 8.8 s | n/a |
  | Edit one cell, 5,000 × 20 | < 50 ms | 207 ms | 570 ms | n/a |

  What is left is mostly structural: the engine builds a node and a state for every cell (14,000 at 1,000 rows, 100,000 at 5,000 × 20), and a cold start pays for all of them. Meeting the budgets needs the grid rows evaluated per column template instead of per cell node, or the engine in a worker; see *Open decisions*.

**Phase 4 gate, builder half**: *a schema built in FormX loads in stock Form.io with the same data; a schema built in Form.io round-trips through the FormX builder byte-identical except intended edits.* (The other half, the payment page in the iframe sandbox and code-hash approval, is phase 4b.)
- Done: `tools/compat-harness/test/builder-to-formio.test.ts` builds a form with the builder's own operations (palette components, panel, columns, container, datagrid, a formula-builder calculation, a condition-builder rule, a settings edit) and runs it through stock Form.io 5.2.5 and FormX with one submission, then with edits that hide a field and raise an error: data, errors and visible fields are identical.
- Done: `packages/forms-builder/test/roundtrip.test.tsx` opens all 20 seed schemas in `<FormBuilder>`: a label edit changes only that label (same JSON text, key order included); opening every field's settings, visiting every tab and saving changes nothing; a move then undo, and the Form JSON applied, give back the original. Fixed for it: ids the builder adds to components that have none are never handed back (`onChange`, `onSave`, the Form JSON view), and the Form JSON view keeps the schema's own ids.

**Phase 4 gate, pages half**: *the payment-done page in 15.8 runs end to end in the iframe sandbox; an unapproved code hash is refused outside preview.* Both pass in Chromium (`tools/browser-tests/tests/code.spec.ts`):
- The payment-done page, built only from blocks plus one React block: a data source polls the payment API (pending, pending, success) and stops at its `until`; the page moves from "Confirming your payment…" (progress ring) to success (check mark, confetti, the amount counting up, an approved React receipt card in a `sandbox="allow-scripts"` frame); the card's Download button reaches the app as an event; a failure shows the API's reason and Retry runs the source again. No axe violations.
- A block whose compiled code no longer matches its approved hash, and a draft block, are refused outside preview (the rest of the page works) and run, marked "Preview · not approved", in preview.
- Section 18 checks: a block cannot read `document.cookie`, the parent DOM, `localStorage`, the network or `top.location`, and sees only the data in its `reads` (not `ssn`); a write outside its `writes` is refused and logged; a block that throws shows its fallback; with reduced motion, entrances are instant and confetti does not fall.

## Open items

- **Need from the team:** the 50 real schemas; the source of the six custom components and of the ~40 custom JSON Logic ops (each Moment op needs a parity test); the patched `DataGrid.js` for the remaining patch behaviours.
- **Core:** nested forms render inline `components`; loading by `src` / `path` needs the schema provider. `formula` expressions are phase 3. Async expressions are P2.
- **Form view:** input masks, rich-text editors (Quill / CKEditor), address autocomplete and `dataSrc: "resource"` need provider adapters. The library is linted for React Compiler but not yet built with it. Template overrides are a registry only.
- **Pages:** not built yet: Lottie / Rive files, exit animations and View Transitions for state changes, the `shadow` sandbox mode, a block-to-palette publish ("block as component"), Monaco editors (the code editor is a plain text area). Page states use `page.state` with panel conditions instead of a separate `formxState` component.
- **Performance:** headless, unthrottled, 1,000 rows × 12 columns: load ~120 ms, one cell edit ~3 ms, ROE bulk update ~45 ms (stock Form.io: minutes). The 4× throttle budgets are not met yet (see the phase 3 gate).

## Data Sheet (`@formx/forms-grid`)

A spreadsheet-style alternative to `datagrid`, registered as `type: "formxDataSheet"`. The datagrid is unchanged. The sheet has the same data shape, row calculations, logic and validation, so a form switches by changing `type` only (tested: the real receivable-allocation form gives Form.io's data either way).

- Virtualised rows (only the visible window is in the DOM), sticky header, pinned columns, Σ totals row, column resize, view-only sort and search (order frozen while editing, like Excel).
- Excel keyboard: arrows, Tab, Enter / F2 / type-to-edit, Escape, Delete, Shift-select, Ctrl+A, Ctrl+D fill down, fill handle drag, Ctrl+Z / Ctrl+Y, Excel / Sheets TSV copy, cut and paste (appends rows).
- Typing stays in one editor overlay; each committed cell, paste, fill or delete is one engine batch with one undo step. Sheets over 150 rows commit after a paint and show "Calculating…".
- Inline editors for text, textarea, number, checkbox, select (values / json / custom), date and datetime. Every other type (PickList, url selects, files, customs) opens its real component in a popover. Registry `cell.render` / `cell.edit` hooks override per type.
- Measured in Chromium (5,000 rows × 11 columns, row and header calculations): ready in ~1.4 s; wheel scroll ~60 fps; editor opens in ~6 ms; a commit recalculates everything in 160–270 ms; pasting 2,000 cells takes ~220 ms.
- Settings in `formx.sheet`: `height`, `rowHeight`, `pinColumns`, `totals`, `allowAdd`, `allowRemove`, `deferCommitsAbove`, `density`, `columns.{key}.{width,total,aggregate}`.
- **View tools.** Each one is a feature (see Features below), so it can be switched off or tied to a rule.
  - Quick search.
  - **Filters**: conditions per column, with operators by type, combined with AND or OR. The types and some of their operators:
    - text: contains, equals, starts with, is empty;
    - number: comparisons, between;
    - date: on, before, after, between;
    - yes/no;
    - choice: is, is not, is any of.
  - Filter chips, and a dot on filtered headers.
  - Click a header to sort; Shift+click adds another sort level.
  - A column **⋮ menu**: sort, filter, hide, move, pin, and the Σ function (sum, average, min, max, count or none).
  - A **Columns** chooser.
  - Row density.
  - CSV export.
  - Feature names: `sort`, `filter`, `search`, `columnMenu`, `hideColumns`, `reorderColumns`, `resizeColumns`, `pinColumns`, `density`, `export`, `totals`.
- **Saved view** (`saveView`, off by default): keeps each user's sort, filters, column order, visibility and widths, pinning, density and Σ functions in the browser. Set `storageKey` to share one view between pages.
- **More tools.**
  - **Exports and print:** Excel (.xlsx, written without dependencies; numbers stay numbers) and print. Both cover every row in view.
  - **Import** (`import`, off by default): a .csv (comma, semicolon or tab; UTF-8 or Windows ANSI) or .xlsx file, read without dependencies and loaded only when used.
    - A review dialog lists every changed cell (current → new), new rows, rows missing from the file, ignored columns and values that can't be imported. Nothing changes until **Apply**.
    - With import on, exports carry a **Row #** column, so a file comes back to the same rows whatever the view order. Without it, lines match rows in order.
    - A cell whose text equals the exported text of the current value is unchanged, so export → import never rewrites anything (tested for CSV and Excel, in jsdom and Chromium).
    - Calculated, disabled and rule-locked cells keep their value and are listed. Labels map back to option values, Excel date serials become dates, and row limits are respected.
    - Rows missing from the file are deleted only if the user ticks **Delete them**, never below the minimum row count.
    - Apply is one change event and one undo step. Replaces the import-with-review of the host application's `inlineEditFilterGrid`.
  - **Row checkboxes** (`checkboxSelection`), with "check all" and a bar for the checked rows: delete and duplicate (through the row features and their hooks), export, and custom actions.
  - **Custom actions** (`actions.list`): toolbar buttons whose JavaScript receives `params.rows` and `params.indexes`. Returning the rows writes back only the fields that changed, in one undo step. A `sheetAction` event is sent to the app either way.
  - **Row grouping** (`groupBy`, from the column menu): collapsible group rows with counts and subtotals. It works with the keyboard and is saved with the view.
  - **Pages** (`pagination`, with `pageSize`).
  - **Column groups:** `formx.sheet.columnGroups: [{ label, columns }]` draws a band above the headers.
  - **Row details panel** (`details`): every field of a row, hidden columns included, in a side panel with previous and next row.
  - A **"no rows"** message with "Clear search and filters".
- **Classic Data Grid and Edit Grid view tools** (`search`, `filter`, `sort`; on by default, each can be switched off):
  - the same filter panel and chips as the Data Sheet;
  - header sorting, with Shift+click for more levels (the Edit Grid uses a "Sort by" list);
  - remove, duplicate and their hooks always act on the right data row.
- **Edit Grid drafts** (Form.io's `editRows`):
  - An open row is edited in a draft engine built from the whole form, so its own calculations see `row`, `rowIndex` and `data` exactly as in the grid.
  - The form's data, and totals outside the row, keep their saved values until Save.
  - Save validates the row and writes it back; Cancel throws the draft away; a new row joins the data only on Save.
- **`loadRows`** (all grids, off by default): fills the grid from an API.
  - **Request:** URL, parameters, headers and body; `{{data.x}}` placeholders work.
  - **When:** on load, from a button, or whenever the request changes.
  - **Rows:** replace, append, or merge by a key field.
  - **Mapping:** `mapRow` turns each API item into a row (`item`, `params.index`).
  - **Saved rows:** `ifEmpty` (on by default) means saved rows are never replaced on load.
  - It uses the shared request manager, and a failed load shows the error with Retry.
- **Rows**, the same in the Data Grid, Edit Grid and Data Sheet:
  - `add` options: `position`, `label`, `max`, `initialRows`, `copyPrevious`, and `template` (JSON, or JavaScript returning the row);
  - `remove` options: `confirm`, `min`, and a rule run for each row;
  - `duplicate`: off by default. It has a rule run for each row; the Data Sheet copies every selected row;
  - `reorder`;
  - every row feature has before and after hooks.
- Demo: `packages/forms-grid/demo` (bundle with esbuild, serve the folder).

## Migrating a host application (phase 5, `@formx/forms-adapter`)

The swap is per form, behind a flag, with the same JSON and the same backend APIs:

- **Host application**: where a screen renders `<Form>` from `@formio/react`, render `<FormioForm>` for the forms the flag enables. It takes the same props (`form`, `submission`, `onSubmit(submission)`, `onChange({ data, changed, isValid }, flags)`, `onFormReady` / `onReady`, `options: { sanitize, readOnly, validateOn, noAlerts, flatten, disableCalculation }`). The instance it hands over has the Form.io calls the app uses: `getComponent(key)` with `setValue(v, flags)`, `getValue()`, `disabled`, `visible`, `component` + `redraw()`, `setItems(items)`; `data`, `submission`, `everyComponent`, `on` / `emit`. Changes to `instance.component` go to a private copy that `redraw()` applies; the schema shared with other rows is never changed.
- **JSON Logic operations**: the app's `utils/formioDateOperations.js` is ported line for line on Moment (`HOST_DATE_OPERATIONS`: currentDate, today, now, add, subtract, addDuration, subtractDuration, add/subtract Days, Weeks, Months, Years, Hours, Minutes, startOf, endOf, diff, isBefore, isAfter, isSame, isBetween, formatDate, getYear, getMonth, getDay, getDayOfWeek, getHour, getMinute, moment). The app's own test cases pass on it. `modify_data` / `modifyData` (JSON Logic and JavaScript) and `applyManualValue` write through component `setValue`, never by mutating data. `window.modifyData` keeps working by pointing the app's bridge at `modifyData` from this package.
- **Custom components**: the six types keep their names and data shapes. `inlineEditFilterGrid` opens the grid named by `dataKey` in a Data Sheet dialog on a copy (view, search, filter, delete, export, import with review; only `editableInExport` columns change); "Save changes" writes the rows back in one change.
- **Host authoring app**: `<FormioBuilder form onChange options={builderSchema} layouts={FormLayouts.json} isSuperAdmin />` from `@formx/forms-adapter/builder` replaces `<FormBuilder>`. builderSchema palette switches map onto the palette; the "Select a Layout" list opens in the template gallery for an empty form; undo / redo, preview, checks and the save review are built in (the creator's history arrays and remount-by-key go away). Only super admins see the form JSON and approve code blocks. The creator keeps its `save-form-schema` call.
- **Not yet**: changes in the app and creator repos themselves, installing the packages there (they are not published), the per-form flag storage, removing the patched Form.io grid, React 19 in the app, and the gate (all app tests with the flag on, then two release cycles).

### Pilot checks

1. Run `pnpm harness:pilot` with the approved claims and receivable-allocation cases under `fixtures/private/`. Both must match their recorded Form.io goldens and produce the same data, errors and visible paths in FormX. The pilot command keeps results in the terminal.
2. In each host, use `isFormXEnabled(formId, enabledFormIds)` to choose between the existing Form.io component and the corresponding FormX adapter. The adapter package and its `/builder` entry both export the helper. Use the same server-controlled list of persisted form IDs in both hosts. Start with an empty list and verify that removing an enabled ID restores the Form.io path with the existing schema and submission.
3. Restrict publishing schemas that can execute JavaScript to trusted administrators in the host. Both form view paths need this trust check before loading a schema. The evaluator's `sandboxed` setting provides partial global filtering. Page code blocks have a separate policy and runtime.
4. Run host tests for create, edit and view, covering actual submissions, API-driven choices, and custom components with mocked endpoints. The headless pilot harness compares against stock Form.io and covers its fixture flows. Host tests must also cover behavior introduced by the host application's patches.
5. Measure cold load, cell edit latency and filtering on representative hardware for grid-heavy pilot forms. For a synthetic comparison, run `pnpm perf:formx -- --grid sheet --check`. Set `FORMX_BENCH_BROWSER_CHANNEL=chrome` to use an installed Chrome. Set `FORMX_BENCH_OUTPUT_DIR` to a scratch directory to keep local results separate from the checked-in baseline.

## Code blocks and motion (`@formx/forms-pages`, spec 15.3–15.5, 15.9)

- **`formxCode`**: HTML (`{{ }}` templates, sanitised), CSS (only this block) and an optional script `function mount(el, ctx) { …; return cleanup }`. **`formxReact`**: a default-export React component in JSX / TSX; imports from `react` and `motion` only.
- **What a block may touch**: `reads` (the only data it gets: `ctx.data`, `ctx.page`, props), `writes` (`ctx.setValue`; anything else is refused and logged as a `codeRefused` event), `emits` (`ctx.emit`, which reaches the app's `onCustomEvent`). Also `ctx.call(sourceKey)` (runs a data source), `ctx.navigate` (app routes and same-origin URLs only), `ctx.toast`, `ctx.on('change', fn)`. Messages from a block carry plain values only; nothing it sends is evaluated.
- **Sandbox**: by default a `sandbox="allow-scripts"` frame (opaque origin) with a CSP that blocks network access and outside scripts, talking over a MessageChannel. A block that does not start in 5 s, stops answering, sends more than 30 requests a second, or throws is stopped and replaced by a message. `sandbox: "trusted"` (on the page, in a shadow root) runs only if the app sets `options.code.trusted`.
- **The app turns code on**: `<Form options={{ code: { enabled: true, runtimeUrl: '/formx/sandbox-runtime.js' } }}>`. React blocks need the runtime script (`@formx/forms-pages/sandbox-runtime.js`, React included, 69 kB gzip), served by the app; it only ever loads inside block frames.
- **Compile and approve** (builder): JSX is compiled with Sucrase when the block is saved (never in production), imports are checked against the allowlist, and the block is hashed (SHA-256 of what runs and what it may touch). Any change goes back to draft. Only users with `permissions.approveCode` (org admins, Q12) see "Approve this version". Outside preview a block runs only when its approved hash matches. `permissions.editCode: false` makes code read-only and hides code blocks from the palette.
- **Motion** (`formx.motion` on any component, `@formx/forms-react`, loaded only when a form uses it): `enter`, `onValueChange`, `onError`, `onState` (with `statePath`, default `page.state`) and `custom` keyframes; presets fade, fadeUp, slideLeft, scaleIn, pulse, shake; springs as an easing. The action step "Animate" plays a preset on a component. Reduced motion is always honoured (entrances are instant fades; pulse and shake do not play); `form.formx.motion = false` turns motion off.
- **Animation block** (`formxAnimation`): check mark drawing itself, confetti, progress ring (a value, or spinning) and a number counting up, played on show or each time "play when" turns true.
- **Data sources**: `maxSeconds` stops polling and runs `onTimeout`; a code block's `ctx.call(key)` or an event `source:<key>` runs a source again.

## Form builder (`@formx/forms-builder`)

`<FormBuilder initialForm registry sampleData editor="modal" | "drawer" />`. Demo: `node packages/forms-builder/demo/server.cjs` serves the page and a mock API on port 4175.

- **WYSIWYG canvas**: the real form view draws the form (columns side by side, flex rows, panels, tabs, grids as one template row), with a frame, a ⚙ edit icon and a hover toolbar (drag, edit, JSON, move, duplicate, remove) on every component. Drop before / after / inside; Ctrl+Z / Ctrl+Y; Alt+↑↓ moves, Enter edits, Delete removes.
- **Component editor**, as a dialog or a right-side overlay panel (builder setting, switchable): Form.io's tabs — Display, Data, Validation, API, Conditional, Logic, Layout — plus JSON, for every component, with a live preview. Edits go to a draft until Save; a just-dropped component is removed again on Cancel.
- **JSON Logic**: rule builder (conditions, logic triggers), formula builder (calculations), raw JSON Logic and JavaScript modes. Each shows its reading in words, the fields it depends on and its result on the sample data. Switching modes never loses the previous rule; anything that cannot convert is explained in a toast.
- **Redraw & refresh** (Data tab): `redrawOn`, `refreshOn`, `clearOnRefresh`, picked from the form's fields, for every component.
- **Layout tab** (`formx.layout`, rendered by forms-react): width, minimum width, alignment, spacing, hide on mobile / tablet / desktop; containers as flex rows with gap / justify / align; column presets, widths, offsets and the stacking breakpoint.
- **Checks** view (lint): duplicate keys at one data path, rules that read a field the form does not have (data a request button puts under a key is known), cycles in calculations, `clearOnHide` on a field that calculations read, and JavaScript that can read anything (`instance`, `eval`). Click a problem to open the component.
- **Dependency inspector** (Checks view): for any component, what each of its rules reads (calculation, default, condition, validation, logic trigger and action) and which rules read it, from the core's own dependency scan.
- **Save review**: pass `onSave` and the builder shows a Save button. Before saving it shows every change since the last save (added, removed, moved, and each setting with its old and new value), the problems the checks find and any behaviour test that now fails ("Save anyway").
- **Test lab** (builder metadata, never in the schema: `lab` / `onLabChange`): scenarios are named preview data with a mode and API mocks, picked from the preview toolbar. Behaviour tests are a scenario, steps (set a value, add / remove a row, change mode) and expectations (equals, visible / hidden, required, disabled, error, payload). "Record from preview" turns your edits into steps and the calculated values into expectations; "Run tests" runs them in the headless core; "Export to Vitest" writes a CI file.
- **Preview safety**: the preview's requests go through the scenario's mocks first; other GET requests reach the API; any other method is refused and listed, so the preview never saves or submits for real. Every request is listed in the Test lab. (`AuthConfig.fetch` in forms-react is how the preview passes its fetch.)
- **Headless** (`@formx/forms-builder/headless`, no React): schema editing, `analyzeForm`, `diffForms`, `runLabTest` / `runLabTests`, `recordTest`, `labToVitest`.
- **Template gallery**: an empty form opens it (Form.io's "Select a Layout"); the Templates button opens it any time. Built-in templates made only from components and page blocks: blank, contact / enquiry, quote with line items, multi-step application (wizard), payment status page. The team's own: "Save this form as a template" (`templates` / `onTemplatesChange`; without them, kept in this browser). Using one replaces the form; one Undo brings it back. `features.templates`: `false` hides it, `"team"` shows only the team's.
- **Outline** (beside the palette): every component as a tree, with ƒx (calculated), 👁 (shown on a condition), ⚡ (logic) and hidden marks; find, collapse, click to select on the canvas, Enter or double-click for settings. `features.outline: false` hides it.
- **Preview switches**: device width (desktop, tablet 768 px, mobile 375 px), and a menu per screen state the form uses (`page.state`, `page.payment.status`…, found in its conditions, templates and set steps) to jump to success, failed… without waiting for the API.
- **Path picker**: every path setting (Set a value, Toggle, "Put it in", loading and error keys, a code block's reads and writes) suggests the form's fields and `page.*` keys as you type.
- **Form wizard** (toolbar, and from the template gallery): builds a whole form in five steps. 1 *Fields*: pick elements and how many of each, describe the form in your own words, or start from a template (or the form being built); rename, retype, set options and table columns; "Suggest what is missing" adds the fields that usually go together (claim number → claim date, contact details → consent…) and table totals. 2 *Layout*: one page, sections, tabs or wizard steps, each with 1–3 columns. 3 *Place*: each field's section, width (full, half, third) and order. 4 *Rules*: required, "show only when", totals under tables. 5 *Review*: a live preview; create the form or add it to the one being built (one Undo restores the old form). `features.wizard: false` hides it.
- **Description engine** (`generateForm`, `suggestFields`, `buildFromPlan` in `@formx/forms-builder/headless`, no AI service): about 80 field concepts (people, contact, address, insurance references, dates, money, files, consent…) with types, masks and validation; "status (open, closed)" makes a choice or dropdown; "list of repairs with item, qty and price" makes a table with Amount = Qty × Price and a total; "show reason when status is rejected" makes a condition; "Step 1: …" lines make a wizard; "all required" marks every field.
- **Pick List** (`picklist`, and the host application's `PickListComponent` with the same data shape): typeahead, search dialog with columns and paging, optional full-record fetch. Requests live under `formx.picklist` — method, URL, query params, headers, body, response paths — with `{{text}}`, `{{page}}`, `{{pageSize}}`, `{{id}}`, `{{data.x}}` placeholders and a Test button. Hosts can pass `options.providers.picklist` instead (host application maps its `viewId` lookups that way). Select with a URL source gets the same request editor (`formx.request`: method, params, body).

## Script variables (Form.io parity)

Every JavaScript script gets the same variables Form.io gives it: calculated values, custom conditionals, custom validation, logic triggers and values, custom default values, select custom values and button scripts. The engine does not restrict them by script kind.

- **Values:** `input`, `value`, `data`, `row`, `rowIndex`, `rowIndexes`, `parentRow`.
- **Schema and objects:** `component` (the effective JSON), `instance`, `form` (the form JSON, with the form API on its prototype) and `submission`.
- **Libraries:** `moment`, `_` (lodash), `utils` / `util`.
- **Host values:** `user`, `token`, `options`, `config`, `mode`.

The scripts set the output variable Form.io uses: `value`, `show`, `valid`, `result` or `values`.

The `instance` object (and `form.getComponent(key)`) offers:
- `getValue` / `setValue`, `resetValue`, `getValueAsString`;
- `visible`, `disabled` (readable and settable), `setVisible`, `setDisabled`;
- `setCustomValidity`, `isValid`, `errors`, `pristine`, `dirty`;
- `root`, `parent`, `components`, `everyComponent`;
- for grids: `rows[i].key`, `addRow` and `removeRow`;
- `emit`, `on`, `interpolate`, `t`, `evaluate`;
- `redraw` and `triggerChange`.

Writes made inside a change cycle become part of that cycle. Writes made later (after a fetch or a timer), and calls to `redraw()` and `triggerChange()`, start one new change on the next microtask. The usual loop guards still apply to that change.

The builder shows these variables in a collapsible table under every JavaScript editor.

## Features (switchable behaviour)

A component's behaviours, such as a grid's add, remove and reorder or the Data Sheet's totals row, are features. Every feature is configured the same way, at three levels:

| Level | Where | Example |
|---|---|---|
| App | `<Form options={{ features }}>` | `{ "*": { remove: { confirm: true } }, datagrid: { add: { position: "top" } } }` |
| Form | `form.formx.features` | same shape as the app level |
| Component | `component.formx.features` | `{ remove: "row.status === 'Open'", add: { max: 20 } }` |

**Which setting wins:**
- A later level wins over an earlier one: the component over the form, the form over the app.
- Within a level, a type-specific entry wins over `"*"`.
- A component's Form.io properties count as the component's own level, just below `formx.features`. These are `disableAddingRemovingRows`, `conditionalAddButton`, `addAnotherPosition`, `addAnother`, `validate.minLength`/`maxLength` and `reorder`. Existing schemas keep their behaviour.
- `enabled` and each option override separately. An object without `enabled` changes only the keys it names, so a hook on its own doesn't switch a feature on.

**A setting can be:**
- `true` or `false`;
- a rule: a JavaScript expression, code that sets `result` (or `show`, as in Form.io's `conditionalAddButton`), or JSON Logic;
- an object `{ enabled, before, after, …options }`.

**Rules for rows:** for row features such as remove, the rule runs once per row, and `row` is that row.

**Hooks:**
- `before` returns, or sets `result` to, `false` to stop the action. A string stops it and shows the string as the message.
- `after` runs once the action is done.
- Both receive the usual script variables, plus `params`:
  - add: `index`, and `row`, which `before` can fill in;
  - remove: `index` and `row`, or `indexes` and `rows` when several rows are deleted in the Data Sheet;
  - reorder: `from` and `to`.

**Using features:**
- In the engine: `engine.feature(path, name, { rowIndex })`, `engine.runFeatureHook(…)` and `engine.featuresOf(type)`.
- In React: `useFeature(node, name)`, and `useFeatureAction(node).run(name, params, action)`, which handles the confirmation, the hooks and the "blocked" message.
- Components declare their features as `features: FeatureDescriptor[]` in their definition. The builder's **Features** tab is built from that list, so custom components get it automatically.

## Performance

**Benchmark:** `packages/forms-grid/demo/bench.html`. It's served with the grid demos and has a 300-field form, 20 API dropdowns, a 50-row Data Grid and a 400-row Data Sheet. Add `?auto=1` to run it on load; the results are written to `window.__bench`. It times the first paint, the moment every section has been built, typing (in a field nothing depends on, one with one dependant, one with 200 dependants, and a grid cell), the engine on its own, API calls and memory.

**Bundle sizes:** `pnpm size` bundles what an app imports and checks the gzip budgets in `tools/size/budgets.json`.

**Requests:** URL dropdowns and the Pick List go through a request manager (`createRequestManager`). It merges identical requests in flight, caches results (5 minutes by default) and shows a stale result while it refreshes in the background. It cancels a request once nothing is waiting for it, and retries network errors and 5xx responses with backoff. By default every form shares one manager; pass `options.requests` to give a form its own.

URL dropdowns follow Form.io:
- `lazyLoad` is on by default, so the list loads when the user reaches the field.
- A saved id loads the list straight away, to show its label.
- The request includes `limit` and `skip` unless `disableLimit` is set. `filter`, `sort` and `ignoreCache` are honoured.
- `searchField`, `minSearch` and `searchDebounce` give a server-side search box that loads more results as the list scrolls.
- `formx.select.searchable` filters the loaded list in the browser.
- A dropdown fetches again only when a value used in its request changes.

**Rendering:**
- Each field re-renders only when its own state changes.
- Templates (`{{ data.x }}`) and custom options re-render only when their result changes.
- Collapsed panels and inactive tabs are built when first opened.
- In a long form, top-level sections after the first three are built while the browser is idle, or as soon as they scroll near.
- `lazyMount: false` builds everything up front, so the page has the same structure as Form.io's.

**Engine:**
- JavaScript and JSON Logic conditions run again only when the data they read changes.
- Missing default values are filled only after something could have removed one.
- Field state is cached per change.
- Errors are indexed by path.
- Form.io defaults are merged without deep-cloning them for every component.
- A change recalculates only the calculated columns whose inputs it touched, and for row formulas only the changed rows (wildcard dependencies, trigger lists and data-map entries still check every instance).
- Condition, logic and refresh passes walk only the components that have them; visibility is recomputed only when a condition result, a logic change, a script override or the tree changed; clearing hidden values looks only at hidden fields.
- After a change only dirty or server-error fields are validated, read from a set in form order.
- The tree is built once per load, with per-component work (definition, children, path template) done once, not per row.
- A formula's context holds only the names its code mentions, so script instances and row lists are built only when used.
- The tests check all of this against full recalculation (`packages/forms-core/test/phase3-engine.test.ts`, random edits with nested grids and data maps).
- The Data Sheet's totals row is one pass per column; quick-search text is cached per row and built while the browser is idle.

## Layout

```
packages/
  forms-core        headless: no React import; browser, Worker or Node     (phase 1)
  forms-view    framework-free render state: wizard, i18n, templates   (phase 2)
  forms-react       <Form>, hooks, defineComponent; React 18.3 and 19       (phase 2)
  forms-grid        virtualised grid                                         (phase 3)
  forms-builder     <FormBuilder>, preview and test lab                      (phase 4a)
  forms-pages       FormX Pages                                             (phase 4b)
  forms-adapter  host application's custom components                    (phase 2)
tools/
  compat-harness    Form.io 5.2.5 vs FormX: diffs data, errors, visible set
  perf-bench        section 13 scenarios in Chromium at 4x CPU throttle
fixtures/
  seed/             synthetic cases, committed
  private/          real schemas before anonymising; git-ignored
```

The host application preset is not in this repo. It holds tenant-specific providers, Keycloak wiring and the legacy window globals, so it lives in a private repo that depends on these packages.

## Commands

Requires Node 22.12+ and pnpm through corepack (`corepack enable` once, or prefix commands with `corepack`).

| Command | What it does |
|---|---|
| `pnpm install` | Install. Only `esbuild` may run install scripts (`allowBuilds` in `pnpm-workspace.yaml`). |
| `pnpm dev` / `pnpm start` | Build demo bundles and run the unified FormX studio, pages, playground, and mock APIs on a single port (`http://127.0.0.1:3000/`, configurable via `PORT`). |
| `pnpm build` / `pnpm typecheck` / `pnpm lint` | Turbo across all packages. |
| `pnpm test` | Unit tests plus the Form.io characterization suite (the phase 0 gate). |
| `pnpm harness` | Report: Form.io vs its golden, and FormX vs Form.io, per case. Writes `tools/compat-harness/reports/latest.json`. |
| `pnpm harness:pilot` | Require both private host application pilot fixtures to pass against Form.io and their recorded goldens. |
| `pnpm harness -- datagrid` | Only cases whose id or tags contain `datagrid`. |
| `pnpm harness:record` | Re-record Form.io goldens. Each case runs twice; a case that disagrees with itself is reported FLAKY and not recorded. Review the git diff afterwards. |
| `pnpm perf` | Record the stock Form.io perf baseline (slow: minutes). `pnpm perf -- render-150` runs one scenario. |
| `pnpm perf:formx` | Section 13 budgets for FormX in Chromium with a 4× CPU throttle and React's production build: Data Sheet and Data Grid, median of 3 (`--runs`, `--grid sheet`, one scenario by id, `--check` exits 1 on a missed Data Sheet budget). Writes `tools/perf-bench/results/formx-*.json`. |

## The compatibility harness

Each fixture is a folder with `form.json` (the Form.io form JSON, unedited), an optional `submission.json`, and an optional `case.json`:

```json
{
  "description": "Datagrid: row calc reads row, total reads data; edit a row.",
  "tags": ["calc", "datagrid"],
  "edits": [{ "path": "lines[1].qty", "value": 10 }],
  "options": { "readOnly": false }
}
```

A run loads the form, sets the submission, waits until data and visibility settle, applies each edit as a user edit (`{ modified: true }`), then validates as at submit time. The snapshot it compares is:

- `data`: `submission.data`, keys sorted.
- `errors`: `{ path, ruleName, message }` for every error, sorted.
- `visible`: the path of every visible component instance, sorted.

The FormX adapter runs the schema through `@formx/forms-core`. The standard harness fails on diffs and errors. The pilot command also requires both recorded goldens and a passing comparison for each form.

### Adding real schemas

1. Export the form JSON and a matching submission from the host application into `fixtures/private/<name>/` (git-ignored).
2. Replace personal and client data in `submission.json` with fake values of the same type and shape. Keep values that conditions compare against (statuses, codes) when they are not sensitive, or the case stops testing the rule.
3. Add `case.json` with representative edits. Record the golden locally with `pnpm harness:record -- <name>`. Check the schema, submission, and resulting golden for sensitive data before moving an approved anonymized copy to `fixtures/real/<name>/` for shared coverage.

## Rules enforced in code

- No classes anywhere under `packages/` (ESLint `no-restricted-syntax`, section 7 rule 1).
- No APIs React 19 removed (`ReactDOM.render`, `findDOMNode`, `prop-types`).
- `forms-core` cannot import React (section 7 rule 7).
- React Compiler and hooks lint at zero errors for `.tsx` files.
- React packages build with a `"use client"` banner; peer dependency `react ^18.3.0 || >=19.0.0`.
- React 18.3 and 19 both work. Use React 19 APIs only through `packages/forms-react/src/react-compat.ts` (`suspendOn`, `useEffectEvent`, `HoistedStyle`); provide context with `<Ctx.Provider value>` and read it with `useContext`; take refs with `forwardRef`; submit with `onSubmit`, not form Actions.
- The package tests run on React 19 (`vitest run`), on React 18.3 (`FORMX_REACT=18 vitest run`) and on any React installed in a folder (`FORMX_REACT_DIR=<folder> vitest run`, for `next` and `canary`); see `tools/react18`.
- Browser tests (`pnpm test:browser`): seed schemas, axe and visual snapshots in Chromium. The snapshot baselines are recorded on Windows (`*-win32.png`) and CI runs them there. After a deliberate visual change, run `pnpm --filter @formx/browser-tests test:browser:update` and review the new images before committing. Native date and time inputs are masked, because they follow the OS's regional format.
- CI runs the package tests on React 19, `next` and `canary` (canary is non-blocking).

## Notes for contributors

- TypeScript is pinned to 6.0: `typescript-eslint` does not support 7.x yet.
- The harness runs Form.io under jsdom. Node 24 defines its own `Event`, `CustomEvent` and `EventTarget`; `src/dom.ts` replaces them with jsdom's, because Choices.js dispatches events jsdom must accept.
- The perf bench serves its page from a routed `http://bench.local` origin because Form.io reads `document.cookie`, which `about:blank` forbids.

## Open decisions

Section 19 questions still open (Q1, Q4, Q5, Q9 and Q10 were decided provisionally; see *Decisions taken while building*):

| Before | Questions |
|---|---|
| Publishing anything | Q6 licence and GitHub org (packages are `UNLICENSED` until decided) |
| Untrusted schemas | Q4 confirm: QuickJS isolate or trusted-only |
| Phase 3 | Q7 server pagination provider; how to close the 4× throttle budgets (per-column row engine, worker, or revised budgets); +1.4 kB gzip engine size from the phase 3 performance work (budgets not raised) |
| Size budgets | Up front, gzip, after the builder-experience phase: engine 31.2 kB (budget 30.8), form view 75.9 kB (74.5), form view + Data Sheet 104.7 kB (103.0), builder 102.5 kB (98.0). The builder-experience phase added 1.0 kB (side-panel tabs, device menu, team templates; the gallery, outline and state menus load on demand). Phase 4a added 1.6 kB to the builder (save review, preview mocks, id round-trip); phase 4b added 0.2 kB to the form view and 0.6 kB to the builder (motion hook, Animate step, polling limit, code permissions). Code blocks, the compiler, motion, Checks and Test lab all load on demand. Budgets not raised |
| Phase 4 | Q2 permanent Form.io compatibility |
| Any time | Q3 framework adapters, Q8 premium components, Q11 app React 19 upgrade (recommended to start now) |
