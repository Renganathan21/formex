/**
 * @formx/forms-core
 *
 * Headless core: schema loader, component registry, data model and paths, the
 * expression engine (JS, JSON Logic, $expr), the change engine and validation.
 * No React import (spec section 7, rule 7): runs in the browser, a Worker or Node.
 */
export const PACKAGE_NAME = '@formx/forms-core';
export const VERSION = '0.1.0';

export * from './types.js';
export { createFormEngine, type EngineOptions, type FormEngine, type FieldState, type ChangeEvent, type Listener, type LoopInfo } from './engine/engine.js';
export { process, type ProcessInput, type ProcessResult } from './process.js';
export { FORM_FEATURES, GRID_VIEW_FEATURES, INPUT_FEATURES, LIST_VIEW_FEATURES, ROW_FEATURES, SELECT_FEATURES, TEXT_INPUT_TYPES } from './registry/builtin-features.js';
// Table model, filters and query builder: values on '@formx/forms-core/grid' (loaded with tables only).
export type { ColumnEditor, Parsed, SheetColumn, SortSpec } from './grid/model.js';
export type { CustomOperator, Arity, ColumnKind, FilterItem, FilterModel, FilterOp, OperatorInfo } from './grid/filters.js';
export type { QueryField, QueryGroup, QueryRule, WhereOptions } from './grid/query.js';
export { mergeSettings, optionsOf, toSetting, type FeatureConfig, type FeatureDefaults, type FeatureDescriptor, type FeatureMap, type FeatureOption, type FeatureRule, type FeatureSetting, type HookOutcome, type ResolvedFeature } from './features.js';
export { buildTree, hasData, type Node, type Tree } from './engine/tree.js';
export { checkComponentCondition, checkSimple, checkLegacy, hasCondition, CONDITION_OPERATORS } from './engine/conditions.js';
export type { Feature, LogicLevel } from './engine/modes.js';

export {
  createRegistry,
  defaultRegistry,
  defineComponent,
  registerComponents,
  type ComponentDefinition,
  type ComponentKind,
  type ComponentRegistry,
  type RegisterableDefinition,
} from './registry/registry.js';
export { loadForm, eachComponent, getModifiedSchema, stripDefaults, type LoadedForm } from './registry/loader.js';
export { FORMIO_DEFAULTS, type FormioTypeDefaults } from './registry/formio-defaults.js';

export { compileLogic, isJsonLogic, truthy, lookupVar, type CompiledLogic, type Operation, type OperationMeta } from './jsonlogic/compiler.js';
export { createFunctionRegistry, defaultFunctions, registerFunction, type FunctionRegistry } from './jsonlogic/functions.js';
export { dateOperations } from './jsonlogic/dates.js';

export { createExpressionEngine, interpolate, isUnifiedExpression, CONTEXT_VARS, type CompiledExpression, type ExpressionEngine, type ReturnVar } from './expression/evaluator.js';
export { inferJsDeps, normalizeLogicDeps, parseTriggerPath, type Dep } from './expression/deps.js';

export { RULES, isComponentValueEmpty, type Rule, type RuleFailure } from './validation/rules.js';
export { EN_ERRORS, addLanguage, translate } from './validation/messages.js';

export { parsePath, formatPath, getIn, setIn, setInPlace, unsetIn, hasIn, pathsOverlap, type Path, type PathSegment } from './utils/path.js';
export { deepEqual, cloneJson, includesValue, isEmptyValue, isPlainObject } from './utils/equal.js';
export { applyMask, getMask, MASK_TOKENS, maskNames, maskOf, maskPlaceholder, matchesMask, registerMask, resolveMask, type MaskDef, type MaskResult } from './mask.js';
export { cssScopeClass, extractStyles, scopeCss, type ScopeCssOptions, type ScopedCss } from './css-scope.js';
export { formLibs, formLibsReady, libsNeeded, loadFormLibs, provideFormLibs, subscribeFormLibs, type FormLibs, type LibsNeeded } from './libs.js';
export { compileTemplate, type TemplateFn } from './expression/template.js';
// Code block types (the functions are in @formx/forms-core/code).
export type { CodeApproval, CodeBlockSchema, CodeOptions, CodeSandbox, CodeVerdict } from './code-policy.js';
