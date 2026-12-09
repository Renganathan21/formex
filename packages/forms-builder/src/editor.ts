/**
 * @formx/forms-builder/editor: the component settings editor and its parts, for hosts that build
 * their own builder screens. <FormBuilder> loads these on demand.
 */
export { ComponentEditor, type ComponentEditorProps, type EditorPresentation, type EditorTab } from './ComponentEditor.js';
export { CondGroupEditor, FormulaEditor, type FieldRef, type TabContext } from './tabs.js';
export { FeaturesTab } from './FeaturesTab.js';
export { SettingsForm, editFormOf, BUILT_IN_TABS } from './SettingsForm.js';
