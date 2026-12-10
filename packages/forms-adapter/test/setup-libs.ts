// <Form> loads lodash, moment and the sanitiser on demand; loaded up front so tests render synchronously.
import { defaultReactRegistry, loadFormLibs, loadSanitizer, preloadComponents, preloadSchemaFeatures } from '@formx/forms-react';

await Promise.all([loadFormLibs(), loadSanitizer(), preloadComponents(defaultReactRegistry), preloadSchemaFeatures()]);
