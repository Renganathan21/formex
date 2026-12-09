# @formx/forms-intelicreator

IntelliCreator's custom Form.io components, rewritten as FormX function components. The schema `type` names and data shapes are the same, so saved forms and submissions load unchanged.

| Type | What it does | Value |
|---|---|---|
| `DownloadFile` | One download button per attachment, or "No file found" | `[{ attachmentId, originalName, … }]` |
| `TableCustom` | Read-only table. The columns are the first row's keys; lookups show `relateDisplay` or `name`; attachment lists become download buttons | an array of records |
| `InputPopup` | Read-only text with AI buttons (`buttons`: `summarization`, `sentiment-analysis`, `spell-check`, `text-generation`, `translation`). The answer opens in a dialog | the text |
| `UrlOpenerComponent` | **Generate** posts `{ data, documentType, templateName, sourceKey }` to `apiUrl`, stores the answer and opens `sharePointUrl`; the link has Open and Copy buttons | `{ sharePointUrl, … }` |

`PickListComponent` is in `@formx/forms-react`. In phase 5, `inlineEditFilterGrid` is replaced by the Data Sheet in `@formx/forms-grid`.

## Use

```tsx
import { registerInteliCreatorComponents } from '@formx/forms-intelicreator';

registerInteliCreatorComponents(); // once, at start-up

<Form
  schema={schema}
  options={{
    auth: { token: () => window.accesskey, scheme: '' }, // the SharePoint opener sends this header
    providers: {
      intelicreator: {
        download: (attachmentId) => RenderAction.getFileDownloads(attachmentId),
        ai: (task, text) => settingsApi.processAI(task, text),
      },
    },
  }}
/>
```

Without a `download` provider, an attachment with a `url` opens that link. Without an `ai` provider, the dialog says AI is not available. `openUrl` replaces `window.open`. Only `http:` and `https:` links are ever opened.

## Differences from the class versions

- A value of the wrong shape written by a script (a string into `DownloadFile`, for example) is read as empty. The class versions ignored such a write and kept the old value.
- An empty list clears `DownloadFile` and `TableCustom`. The class versions could not be cleared once set.
- The "Translation" button was labelled "Text Generation" in the class version. It still sends the `text-generation` task.
- Errors are shown next to the field (`role="alert"`) instead of in a toast. The dialog closes with Escape and moves focus to its Close button.

## Tests

`pnpm test` (React 19) and `FORMX_REACT=18 pnpm test` (React 18.3). A saved record loads and submits unchanged in edit and view mode. Each component passes `checkComponent` (renderer, builder settings, Data Sheet). The host calls and their payloads are checked too.

Demo: bundle `demo/demo.tsx` with esbuild and open it in a page with `<div id="root">`.
