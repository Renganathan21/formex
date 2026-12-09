// <Form> loads lodash / moment, the sanitiser and less common components on demand. Loaded up
// front here so tests can render synchronously, as an app can (provideFormLibs, preloadComponents).
import { loadFormLibs } from '@formx/forms-core';
import { loadSanitizer } from '@formx/forms-renderer';
import { defaultReactRegistry, preloadComponents, preloadSchemaFeatures } from '../src/index.js';

await Promise.all([loadFormLibs(), loadSanitizer(), preloadComponents(defaultReactRegistry), preloadSchemaFeatures()]);
