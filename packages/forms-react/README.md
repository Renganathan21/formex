# @formx/forms-react

React 18.3 and 19 bindings: `<Form>`, hooks and `defineComponent`. Function components only.

## What loads on demand

A form downloads only what its schema uses. Before its first render, `<Form>` loads what the schema needs, in parallel, so the page never appears half-built:

| Loaded when the schema has | What |
|---|---|
| Code using `_` or `moment` (calculations, conditions, templates) | lodash, moment |
| HTML (content, HTML elements, labels with markup), unless `sanitize: false` | DOMPurify |
| Data Grid, Edit Grid, Data Map, Nested Form, File, Signature, Address, reCAPTCHA, Pick List, Date Range… | that component's code |
| Select filters (`formx.select.filters`) | the filter / query code |

The app already ships lodash and moment for Form.io, so pass them once at start-up and nothing is downloaded:

```ts
import lodash from 'lodash';
import moment from 'moment';
import { provideFormLibs } from '@formx/forms-react';

provideFormLibs({ _: lodash, moment });
```

Optional, at idle time (or in tests, before rendering synchronously): `loadFormLibs()`, `loadSanitizer()`, `preloadComponents(defaultReactRegistry)`, `preloadSchemaFeatures()`.

Code that creates an engine itself (`createFormEngine` from `@formx/forms-core`) awaits `loadFormLibs()` first.

## Entry points

- `@formx/forms-react`: the form, hooks, components.
- `@formx/forms-react/grid`: table building blocks (column menu, filters, row loading) for grid components such as the Data Sheet.
- `@formx/forms-core/grid`: the table column model, filter conditions and query builder (`registerFilterOperator` is here).
