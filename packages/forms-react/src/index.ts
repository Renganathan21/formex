/**
 * @formx/forms-react
 *
 * React 18.3 and 19 bindings: <Form>, createForm(), hooks and defineComponent. Function
 * components and hooks only (spec section 7, React support policy).
 */
export const PACKAGE_NAME = '@formx/forms-react';
export const VERSION = '0.1.0';

export { runButtonRequest, type ButtonRequestSettings } from './button-request.js';
export { notifyRecordCreated, createRequestOf, CREATE_PARAM } from './record-handoff.js';
export { Form, preloadFormExtras, type FormProps, type FormHandle, type ChangeMeta } from './Form.js';
export { createForm } from './createForm.js';
export {
  useForm,
  useField,
  useNodeState,
  useRow,
  useScope,
  useFormMode,
  useFormData,
  useFormErrors,
  useEvaluate,
  useFormEvent,
  type UseFieldResult,
} from './hooks.js';
export { defineComponent, createReactRegistry, componentsLoaded, preloadComponents, type ComponentInput, type CellEditorProps, type EditFormSpec, type EditFormTab, type ReactComponentDefinition, type ReactComponentRegistry, type ComponentRenderProps, type CellHooks } from './registry.js';
export { builtInComponents, createDefaultRegistry, defaultReactRegistry, registerComponents } from './builtins.js';
export { Field, NodeView, Children, Html, childrenOf, useText, useInterpolated, type LayoutConfig } from './render.js';
export { BuilderContext, type BuilderHooks } from './builder.js';
export { authAllowed, authHeaders, runRequest, prepareRequest, sendRequest, loadRequest, type AuthConfig, fillTemplate, getPath, type PreparedRequest, type RequestExtras, type RequestConfig, type RequestResult, type KeyValue, type HttpMethod } from './request.js';
export { useFeature, useFormFeature, useFeatureAction, useFollowAllChanges, type FeatureAction } from './features.js';
export { FeatureMessage } from './components/feature-message.js';
export { createRequestManager, defaultRequestManager, retryable, type RequestManager, type RequestManagerOptions, type RequestSnapshot, type RequestStats, type LoadOptions } from './requests.js';
export { useRequest, useRequestAuth, useRequestManager, type UseRequestOptions, type UseRequestState } from './useRequest.js';
export { displayOf as pickListDisplay, PICKLIST_FEATURES, registerPickListLayout, type PickListLayoutProps, type PickFilter, type PickListConfig, type PickListProvider, type PickListRequest } from './components/picklist-shared.js';
export type { SelectFilter, SelectFilterConfig } from './components/select-filters.js';
export { AuthContext, NavigateContext, ScopeContext, type NavigateFn, FormContext, RowContext, CellContext, NodeContext, useFormContext, type FormContextValue, type FormOptions } from './context.js';
export { DATE_RANGE_FEATURES, DATE_RANGE_PRESETS, preloadDateRangePicker, type DateRangeSettings, type DateRangeValue } from './components/daterange.js';
export * from './icons.js';
export { HoistedStyle, IS_REACT_19 } from './react-compat.js';
export { isRichText, preloadRichText } from './components/inputs.js';
export type { RichTextGroup, RichTextSettings } from './components/richtext.js';
export { MaskedInput, type MaskedInputProps } from './components/masked.js';
export { FORMX_FORMS_CSS } from './styles.js';
export { themeStyle, type FormTheme } from './theme.js';
// On-demand dependencies <Form> waits for; an app may load them early, or provide its own lodash/moment.
export { loadSanitizer } from '@formx/forms-renderer';
export { preloadSchemaFeatures, registerSchemaPreload, type SchemaPreload } from './preload.js';
// Action steps (run by buttons, data sources and lists; the runner loads with them).
export type { ActionContext, ActionStep } from './actions.js';
export type { DataSourceSettings } from './components/data-source.js';
export { loadFormLibs, provideFormLibs } from '@formx/forms-core';
