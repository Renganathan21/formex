/**
 * @formx/forms-intelicreator
 *
 * IntelliCreator's custom Form.io components rewritten as FormX function components (spec
 * section 18, phase 2). Same schema `type` names and data shapes, so saved forms and submissions
 * load unchanged. App services come in through `options.providers.intelicreator`; the SharePoint
 * opener sends the form's `auth` header.
 *
 * PickListComponent lives in @formx/forms-react. inlineEditFilterGrid opens the other grid in a
 * Data Sheet dialog (@formx/forms-grid).
 *
 * Phase 5 (migration): <FormioForm> takes @formio/react's <Form> props; the app's custom JSON Logic
 * operations and modify_data are in operations.ts.
 */
import { registerComponents, type ReactComponentRegistry } from '@formx/forms-react';
import { intelicreatorComponents } from './components.js';

export { downloadFileComponent, AttachmentButtons } from './download-file.js';
export { tableCustomComponent } from './table-custom.js';
export { inputPopupComponent, AI_TASKS } from './input-popup.js';
export { urlOpenerComponent, type DocumentLink } from './url-opener.js';
export type { Attachment, InteliCreatorProviders } from './shared.js';
export { INTELICREATOR_CSS } from './styles.js';

export { intelicreatorComponents };
export { inlineEditFilterGridComponent } from './inline-edit-filter-grid.js';
export { FormioForm, type FormioFormOptions, type FormioFormProps } from './formio-form.js';
export { INTELICREATOR_DATE_OPERATIONS, intelicreatorEvalContext, modifyData, registerInteliCreatorOperations, setActiveForm } from './operations.js';

/** Registers the IntelliCreator components (once, at app start-up, before the first form renders). */
export function registerInteliCreatorComponents(registry?: ReactComponentRegistry): void {
  registerComponents(intelicreatorComponents, registry);
}
