/**
 * @formx/forms-renderer
 *
 * Framework-free render state: wizard pages, translation, HTML sanitising and the
 * template-override registry. Renders state from @formx/forms-core; never
 * recalculates on its own (spec section 2).
 */
export const PACKAGE_NAME = '@formx/forms-renderer';
export const VERSION = '0.1.0';

export { createWizard, wizardPages, validatePage, isOnPage, type WizardController, type WizardPage } from './wizard.js';
export { createTranslator, addLanguage, type Translator, type I18nResources } from './i18n.js';
export { hasMarkup, loadSanitizer, sanitizeHtml, sanitizerReady, subscribeSanitizer, type SanitizeOptions } from './sanitize.js';
export { Templates, registerTemplate, type TemplateRender } from './templates.js';
