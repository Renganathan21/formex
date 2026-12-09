# @formx/forms-pages

Generic building blocks for custom pages that are built in the FormX builder and rendered from the form JSON alone. They combine into any page: results and quotes, comparisons, payment or verification status, lists, dashboards. Nothing is specific to one business.

```ts
registry.register([...builtInComponents, ...pagesComponents]);
```

They appear in the builder palette under "Pages". Each block loads only when a form uses it.

| Block | What it does |
|---|---|
| Stack | Components in a row or a column, evenly spaced; a row can become a column on phones |
| Grid | Responsive columns: as many as fit, or a fixed count |
| Card | A surface for anything; title, icon, corner label, image; clickable (runs action steps) and highlighted when selected |
| Text | Display, title, heading, body, caption or overline text from a template |
| Stat | A labelled value: a price, a count, a rate, with format, change and hint |
| Badge | A short tag or status, coloured by a template |
| Image | A logo, photo or illustration |
| Status | Where something stands (payment, KYC, approval, upload), with states you define: each its own colour, mark, title, message, details, and buttons placed inside |
| Progress tracker | Submitted → In review → Approved, with done / current / failed |
| Repeater | The components inside, once per item of a list: search, sort, filter chips, selection, loading placeholders, empty message, "Show more" |
| Compare | Items side by side, row by row: grouped rows, rows from a list inside each item, best value, "only differences", a button per column |
| Selection bar | "2 selected · Compare · Clear", at the bottom while something is selected |
| Tree grid | Rows inside rows (accounts, org charts, categories): nested or parent-id data, totals rolled up to parents, search that keeps parents, selection, row steps, arrow keys; large trees draw only the rows in view |
| Choice cards | An input: large selectable cards (stores a value like a radio) |

Tables in `@formx/forms-react` (built-in, loaded on demand):

- **List field:** a value that is a list, shown as one line ("2 of 4 answered") and edited in a popover. Any number of table columns can be lists.
- **Dynamic field:** an input whose kind comes from the data (text, number, yes/no, choice, multi-choice, date), for questionnaires.
- **Row details:** in a Data Grid, any component marked "Show under the row" (`formx.detail`) moves into an expandable panel under each row. That can be a whole nested Data Grid, to any depth.
- **Grid tools, on by default:** every Data Grid and Edit Grid has a search box, a Filters panel, sorting by header and a column menu (sort or filter by that column), like the Data Sheet. Each is a feature that can be turned off; pages (`pagination`, 25 rows) are off by default.
- **Fast with many rows:** typing in a cell re-renders only that cell, and without pages a large grid shows its first rows at once and the rest a chunk at a time. With 1,000 rows, the first paint takes about a fifth of the time it did, and a keystroke about a twentieth.
- **Cascading dropdowns:** a select can depend on other fields (`formx.cascade`, builder: Data → "Depends on"). Each dropdown stays its own component, so Country → State → City is three selects, each depending on the one before. A child is disabled ("Choose Country first") until its parent has a value, and cleared when the parent changes, down the whole chain and per table row. An API source gets each parent as a query parameter (or `{{ cascade.<parameter> }}` in the URL or body). A fixed list keeps the options whose `parent` property (or another property you name) matches; options without that property show for every value.

```json
{ "type": "select", "key": "city", "dataSrc": "url", "data": { "url": "/api/cities" },
  "formx": { "cascade": { "dependsOn": [{ "field": "state", "param": "stateCode" }] } } }
```

How they work together:

- **Templates everywhere.** Every text and setting can be a template: `{{ data.name }}`, screen state `{{ page.offers }}`, and inside a Repeater `{{ item.price }}`, `{{ index }}`, `{{ selected }}`.
- **Screen state.** `page.x` holds things the screen needs but the submission must not get: API answers, selections, loading flags.
- **Actions, no code.** Buttons ("Run actions"), card clicks and compare columns run steps built in the builder:
  - call an API, set or toggle a value, go to a page;
  - show a message, raise an event, scroll to a component;
  - check the form, submit, If/Then/Else, wait, or JavaScript.
- **Data source.** An invisible block that loads data when the page opens, when fields change, every few seconds until a condition holds (payment status), or on an event.
- **Theme.** Form settings → Theme sets the brand colour, corners, density and font for the whole page. Blocks use the same tokens, and Custom CSS can refine them.

## Demo

Three pages made only of these blocks and Form.io fields (`demo/schemas/*.json`, written by `demo/make-schemas.cjs`). The third, **Tables** (`/tables`), has applicants with KYC and Health questionnaire columns, documents under each row, a tree of accounts with totals, and cascading Country → State → City dropdowns (the cities come from the mock API), on their own and in every row of a Branches table. The first two:

- **A quote comparison.**
  - The form asks for details.
  - "Fetch quotes" runs steps: check the form, call the API into `page.offers` with a loading flag, scroll, show a message.
  - The results are a Repeater of Cards with search, sort, filter chips and selection, plus a Selection bar and a Compare block.
- **A payment status page.**
  - A Data source polls a payment API every 2 seconds until the payment settles.
  - One Status block shows pending, paid, failed or cancelled; a Progress tracker and next-step Cards complete the page.
  - Use `?ref=FAIL-1` or `?ref=CANCEL-1` to see the other states.

From the repository root:

```sh
pnpm install
pnpm build                                   # builds the packages (dist/ is not in git)
pnpm --filter @formx/forms-pages demo       # bundles demo/host.js and serves it
```

Then open <http://127.0.0.1:4180/quote>, <http://127.0.0.1:4180/payment-success> or <http://127.0.0.1:4180/builder/quote>.

- `demo:share` serves on every network interface instead, so others on the same network can open `http://<your-ip>:4180/quote`. Windows may need the port allowed in the firewall.
- `demo/host.js` is generated and git-ignored; `demo:build` makes it again. Run `pnpm build` first after pulling changes to the packages.
- The mock API (`demo/server.cjs`) needs `Authorization: Bearer demo-token`. Insurers and plans are fictional.
