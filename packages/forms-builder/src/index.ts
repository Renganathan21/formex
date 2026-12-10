/**
 * @formx/forms-builder
 *
 * <FormBuilder>: a WYSIWYG drag-and-drop canvas (the real form view with builder frames),
 * a component editor with Form.io's tabs (Display, Data, Validation, API, Conditional,
 * Logic, Layout, JSON) as a dialog or a side panel, visual JSON Logic editors, and a live
 * preview on sample data. Stores plain Form.io JSON.
 */
export const PACKAGE_NAME = '@formx/forms-builder';
export const VERSION = '0.1.0';

export { FormBuilder, preloadBuilderEditor, type BuilderFeatures, type BuilderView, type FormBuilderProps, type SavedBlock } from './FormBuilder.js';
// The editor's components live in '@formx/forms-builder/editor', so the builder can load them on demand.
export type { ComponentEditorProps, EditorPresentation, EditorTab } from './ComponentEditor.js';
export { BuilderCanvas, type BuilderAction, type CanvasActions } from './Canvas.js';
export type { FieldRef, TabContext } from './tabs.js';
export * from './logic.js';
export * from './model.js';
export { FORMX_BUILDER_CSS } from './styles.js';
export type { BuilderLab, LabExpectation, LabResult, LabScenario, LabStep, LabTest } from './lab.js';
export type { LabMock, PreviewCall } from './preview-fetch.js';
export type { BuilderPermissions } from './CodeEditor.js';
