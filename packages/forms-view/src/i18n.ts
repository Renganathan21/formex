import { addLanguage as addCoreLanguage, interpolate, translate } from '@formx/forms-core';

/**
 * Translation with Form.io's option shape (spec section 3 options: language, i18n):
 *   i18n: { language: 'fr', fr: { Submit: 'Soumettre', required: '{{field}} est requis' } }
 * Labels, placeholders, descriptions and tooltips all pass through t() and interpolate().
 */
export type I18nResources = Record<string, Record<string, string> | string>;

export interface Translator {
  language: string;
  t(text: string, params?: Record<string, unknown>): string;
}

const UI_STRINGS: Record<string, string> = {
  submit: 'Submit',
  next: 'Next',
  previous: 'Previous',
  cancel: 'Cancel',
  save: 'Save',
  edit: 'Edit',
  delete: 'Delete',
  addAnother: 'Add Another',
  removeRow: 'Remove',
  complete: 'Submit',
  saveRow: 'Save',
  cancelRow: 'Cancel',
  unsavedRowsError: 'Please save all rows before proceeding.',
  errorListHotkey: 'Please fix the following errors before submitting.',
  issuesOne: '1 field needs attention',
  issuesMany: '{{count}} fields need attention',
  previousIssue: 'Previous problem',
  nextIssue: 'Next problem',
  showAllIssues: 'Show all',
  hideIssues: 'Hide list',
};

export function createTranslator(language = 'en', i18n: I18nResources = {}): Translator {
  const lang = (typeof i18n.language === 'string' ? i18n.language : undefined) ?? language;
  const table = (typeof i18n[lang] === 'object' ? i18n[lang] : {}) as Record<string, string>;
  return {
    language: lang,
    t(text, params) {
      if (text === undefined || text === null) return '';
      const raw = table[text] ?? (UI_STRINGS[text] && !table[text] ? UI_STRINGS[text] : undefined) ?? translate(text, lang, table);
      return params ? interpolate(raw, params) : raw;
    },
  };
}

export function addLanguage(code: string, strings: Record<string, string>): void {
  addCoreLanguage(code, strings);
}
