// Schema code in tests uses lodash and moment, and HTML needs the sanitiser; <Form> loads them on
// demand. Loaded up front here so tests can render synchronously, as an app does with provideFormLibs().
import { defaultReactRegistry, loadFormLibs, loadSanitizer, preloadComponents, preloadSchemaFeatures } from '@formx/forms-react';

await Promise.all([loadFormLibs(), loadSanitizer(), preloadComponents(defaultReactRegistry), preloadSchemaFeatures()]);
