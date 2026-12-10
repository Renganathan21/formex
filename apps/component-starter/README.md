# Building your own components

This folder is a starter kit. It holds one complete example component, **Rating** (1 to N stars), with everything a component can have:

- builder settings;
- a grid cell;
- a filter kind;
- a switchable feature;
- tests.

Copy the folder, rename the package, and replace Rating with your component.

```
apps/component-starter/
  src/rating.tsx      the component and its definition
  src/index.ts        registerStarterComponents() and the CSS
  test/rating.test.tsx  checkComponent() plus your own tests
```

## 1. Write the component

A component is a React function. It gets `node` and `state`. It reads and writes its value with `useField()`, and wraps its input in `<Field>`, which provides the label, description, required mark and errors.

```tsx
function Rating({ node, state }: ComponentRenderProps) {
  const field = useField();            // value, setValue, errors, disabled…
  const mode = useFormMode();          // 'create' | 'edit' | 'view'
  return (
    <Field node={node} state={state}>
      {({ inputId, describedBy }) => (
        <div id={inputId} aria-describedby={describedBy}>…</div>
      )}
    </Field>
  );
}
```

Read only what you need. `useField()` redraws the component when its own value or state changes, and at no other time.

- **`useFormData()`** returns the whole form's data. A component that uses it redraws on every keystroke anywhere in the form. The test helper reports this.
- **`useField('other.path')`** reads one other field. Use it instead.

Other hooks:

| Hook | What it gives you |
|---|---|
| `useFeature(node, name)` | A feature's switch and options (see step 3) |
| `useRequest(prepared)` | A cached, deduplicated request, shared across forms |
| `useFormEvent(name, fn)` | Form events |
| `useEvaluate(expr)` | Evaluates a JSON Logic expression |

## 2. Define it

```tsx
export const ratingComponent = defineComponent({
  type: 'rating',                    // the "type" stored in the form JSON
  schema: { input: true, label: 'Rating', formx: { rating: { max: 5 } } },
  emptyValue: () => null,
  normalize: (v) => …,               // runs on every write
  validate: (value, { schema }) => true | 'message',
  toString: (v, schema) => '4 / 5',  // grids, export, getValueAsString()
  render: Rating,                    // or load: () => import('./rating-view') (step 5)
  builder: { title: 'Rating', group: 'custom', icon: '★' },
  editForm: { … },                   // step 4
  cell: { … },                       // step 6
  features: RATING_FEATURES,         // step 3
});
```

**Keep the JSON plain.** Put your settings under `formx.<yourName>` in the component JSON. Stored forms then stay valid Form.io JSON, and Form.io ignores keys it doesn't know.

**Register at start-up,** before the first form renders:

```ts
registerComponents([ratingComponent]);          // the default registry
registerComponents([ratingComponent], registry); // or your own registry
```

**Errors stay inside your component.**

- **If it throws while drawing:** that field shows "… could not be shown" and the rest of the form keeps working. The host is told through the `onComponentError` form option and a `componentError` event.
- **If `validate`, `normalize`, `toString` or `emptyValue` throws:** the error is logged and the engine uses a safe result. A `validate` that throws shows a field error.

## 3. Features: switches users can turn on or off

```ts
export const RATING_FEATURES = [
  { name: 'clear', label: 'Clear button', description: 'Shows a button that removes the rating.', default: true },
];
```

A feature can be set at three levels:

| Level | Where |
|---|---|
| Whole app | `options.features.rating.clear` |
| One form | `form.formx.features` |
| One component | `component.formx.features.clear` |

The value can be `true`, `false`, a rule (JSON Logic), or `{ enabled, ...options }`. The builder shows each feature on a **Features** tab. In the component, read it with `useFeature(node, 'clear').enabled`.

## 4. Builder settings: `editForm`

Settings are ordinary form JSON. **A field's key is the path it edits** in the component's JSON:

```ts
editForm: {
  tabs: [{ key: 'rating', label: 'Rating', components: [
    { type: 'number', key: 'formx.rating.max', label: 'Number of stars', input: true },
  ] }],
  add:  { validation: [{ type: 'number', key: 'formx.rating.min', label: 'Lowest rating accepted', input: true }] },
  hide: ['logic'],
}
```

| Key | What it does |
|---|---|
| `tabs` | Adds tabs of your own |
| `add` | Appends fields to a built-in tab: `display`, `data`, `validation`, `api`, `conditional`, `logic` or `layout` |
| `hide` | Removes built-in tabs |

Only the fields a user changes are written. A setting nobody touched is left out of the JSON.

**Porting from Form.io:** an existing `editForm()` that returns `{ components: [{ type: 'tabs', components: [...] }] }` works too.
- A tab whose key is a built-in tab adds its fields to that tab.
- Any other key becomes a tab of its own.
- `ignore: true` entries, which hide built-in fields in Form.io, are skipped.

## 5. Loading on demand

Large components (editors, charts, maps) can load only when a form first shows them:

```ts
defineComponent({ type: 'chart', load: () => import('./chart-view.js'), … })
```

- **What loads up front:** the definition (schema, value rules, builder entry). The component itself is fetched once and cached.
- **When the fetch starts:** as soon as a form's schema uses the component. Call `preloadComponents(registry)` to fetch every such component ahead of time, for example at idle time or in tests.
- **Built-in example:** the PickList loads this way.

## 6. Grids (Data Sheet)

```ts
cell: {
  render: RatingCell,     // how a cell shows the value when not editing
  edit: RatingEditor,     // optional: your own cell editor ({ value, schema, commit, cancel })
  filterKind: 'number',   // which filter operators the column offers
  exportValue: (v) => String(v),
}
```

Without `edit`, the cell opens your component itself in a small popover.

## 7. Other ways to extend the product

| What | How |
|---|---|
| A function for JSON Logic and scripts | `registerFunction('vat', (amount, rate) => amount * rate)`, then use `{ "vat": [...] }` or `fn.vat(...)` |
| A filter operator (grids, PickList dialog, Select filters) | `registerFilterOperator({ op, label, arity, kinds, test, queryOperator?, where? })` |
| A Data Sheet toolbar action | `registerSheetAction('exportToSap', { label, selection, run })`. List it in a sheet's actions with `{ "action": "exportToSap" }`, or set `everywhere: true` |
| A PickList suggestion layout | `registerPickListLayout('twoLine', Component)`, then set `formx.picklist.layout: 'twoLine'` |
| A reusable group of fields (no code) | In the builder, select it, press ★ and name it. It appears under **Saved blocks** in the palette. Pass `blocks` and `onBlocksChange` to `<FormBuilder>` to store blocks in your app; otherwise each browser keeps its own. |

## 8. Test it

```ts
import { checkComponent } from '@formx/forms-builder/testing';

test('rating works everywhere', async () => {
  const report = await checkComponent(ratingComponent, { sample: 4, other: 2 });
  expect(report.problems).toEqual([]);
});
```

`checkComponent` covers these checks:

- **Form view:** draws in create, edit and view modes.
- **Values:** keeps the value it was given, stores plain JSON, and picks up a value written from outside.
- **Redraws:** does not redraw when another field changes.
- **`toString`:** returns text.
- **Data Sheet:** works as a column.
- **Builder:** appears in the palette, draws on the canvas, and every settings tab draws without changing the JSON by itself.

The helper needs a DOM test environment (vitest or jest with `jsdom`). Add your own tests next to it, as `test/rating.test.tsx` does.

**What it doesn't check:** behaviour against Form.io. Form.io has no implementation of your component, so there is nothing to compare. To make sure your component doesn't change how the rest of a form behaves against Form.io, add a sample form to `tools/compat-harness`.
