/**
 * The form assistant, headless: builds a form from a plain-language description, merges it into a
 * chosen layout, and suggests what a form is missing. Rule-based (no AI service needed); a host can
 * plug a model in instead (FormBuilder `assistant` prop) and keep the same UI.
 *
 *   "Motor claim: policy number, claimant name, email, phone, accident date,
 *    status (open, approved, rejected), list of repairs with item, qty and price,
 *    show rejection reason when status is rejected, all required"
 *
 * becomes Form.io JSON: typed fields with validation and masks, a select with its options, a grid
 * with Amount = Qty × Price and a Total under it, a condition, required flags. Sections ("Step 1:
 * …", "Section: …", lines ending with ":") make panels, or wizard pages when asked for steps.
 */
import type { ComponentSchema, FormSchema } from '@formx/forms-core';
import { walk } from './model.js';

// ------------------------------------------------------------------ concepts

interface Concept {
  id: string;
  /** Words that mean this field (whole words, lower case; regex fragments allowed). */
  match: RegExp;
  label: string;
  key: string;
  type: string;
  extra?: Record<string, unknown>;
  /** Fields that usually come with this one (concept ids), for "complete this form". */
  related?: string[];
}

const C = (id: string, match: string, label: string, type: string, extra?: Record<string, unknown>, related?: string[]): Concept => ({
  id,
  match: new RegExp(`\\b(?:${match})\\b`, 'i'),
  label,
  key: id,
  type,
  ...(extra ? { extra } : {}),
  ...(related ? { related } : {}),
});
const money = { delimiter: true, decimalLimit: 2, requireDecimal: true };
const yesNo = { values: [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }] };

/** Order matters: the first concept that matches an item wins (specific before general). */
export const CONCEPTS: Concept[] = [
  // People
  C('firstName', 'first ?name|given name|forename', 'First name', 'textfield', { validate: { maxLength: 60 } }, ['lastName', 'email']),
  C('lastName', 'last ?name|surname|family name', 'Last name', 'textfield', { validate: { maxLength: 60 } }, ['firstName']),
  C('claimantName', 'claimant(?: name)?', 'Claimant name', 'textfield', undefined, ['email', 'phone']),
  C('insuredName', 'insured(?: name)?|policy ?holder(?: name)?', 'Insured name', 'textfield', undefined, ['policyNumber']),
  C('companyName', 'company(?: name)?|organi[sz]ation(?: name)?|business name|employer', 'Company name', 'textfield'),
  C('fullName', 'full name|name of (?:the )?(?:applicant|customer|person)|applicant name|customer name|contact name|your name|name', 'Full name', 'textfield', { validate: { maxLength: 120 } }, ['email', 'phone']),
  C('dateOfBirth', 'date of birth|dob|birth ?date|birthday', 'Date of birth', 'day', { fields: { day: { required: false }, month: { required: false }, year: { required: false } } }, ['gender']),
  C('age', 'age', 'Age', 'number', { validate: { min: 0, max: 130 } }),
  C('gender', 'gender|sex', 'Gender', 'radio', { values: [{ label: 'Female', value: 'female' }, { label: 'Male', value: 'male' }, { label: 'Other', value: 'other' }] }),
  C('nationality', 'nationality|citizenship', 'Nationality', 'textfield'),
  C('occupation', 'occupation|job title|profession|designation', 'Occupation', 'textfield'),
  // Contact
  C('email', 'e-?mail(?: address| id)?', 'Email', 'email', { validate: { maxLength: 254 } }, ['phone']),
  C('phone', 'phone(?: number)?|mobile(?: number)?|contact number|telephone|cell(?: phone)?|whats ?app', 'Phone', 'phoneNumber', undefined, ['email']),
  C('addressLine1', 'address(?: line ?1)?|street(?: address)?|residential address|postal address|mailing address', 'Address', 'textarea', { rows: 2 }, ['city', 'postalCode', 'country']),
  C('city', 'city|town', 'City', 'textfield', undefined, ['country']),
  C('state', 'state|province|region|emirate', 'State', 'textfield'),
  C('postalCode', 'post(?:al)? ?code|zip(?: code)?|pin ?code|pincode', 'Postal code', 'textfield', { validate: { maxLength: 12 } }),
  C('country', 'country', 'Country', 'select', { dataSrc: 'values', data: { values: ['India', 'United Arab Emirates', 'Saudi Arabia', 'United Kingdom', 'United States', 'Singapore', 'Other'].map((c) => ({ label: c, value: c })) } }),
  C('website', 'website|web site|url|homepage', 'Website', 'url'),
  // Identity / references
  C('policyNumber', 'policy (?:number|no\\.?|#)|policy ?no|policy id|policy', 'Policy number', 'textfield', { validate: { maxLength: 40 } }, ['insuredName', 'policyStartDate', 'policyEndDate']),
  C('claimNumber', 'claim (?:number|no\\.?|#|ref(?:erence)?)|claim ?no', 'Claim number', 'textfield', undefined, ['claimDate', 'policyNumber', 'claimAmount']),
  C('invoiceNumber', 'invoice (?:number|no\\.?|#)|invoice ?no', 'Invoice number', 'textfield', undefined, ['invoiceDate', 'currency']),
  C('orderNumber', 'order (?:number|no\\.?|#)|po number|purchase order', 'Order number', 'textfield'),
  C('referenceNumber', 'reference(?: number| no\\.?)?|ref(?: no\\.?)?|tracking number', 'Reference', 'textfield'),
  C('idNumber', 'national id|id number|emirates id|aadhaa?r|passport(?: number| no)?|ssn|social security|pan(?: number)?', 'ID number', 'textfield'),
  C('vehicleRegistration', 'vehicle (?:registration|reg(?:istration)? (?:no|number))|registration (?:number|no)|plate(?: number)?|number plate|license plate', 'Vehicle registration', 'textfield', undefined, ['vehicleMake', 'vehicleModel']),
  C('vehicleMake', 'vehicle make|make', 'Make', 'textfield', undefined, ['vehicleModel']),
  C('vehicleModel', 'vehicle model|model', 'Model', 'textfield'),
  C('accountNumber', 'account (?:number|no)|iban|bank account', 'Account number', 'textfield', undefined, ['bankName']),
  C('bankName', 'bank(?: name)?', 'Bank', 'textfield'),
  // Dates
  C('policyStartDate', 'policy start(?: date)?|start of cover|inception(?: date)?', 'Policy start date', 'datetime', { enableTime: false, format: 'dd-MM-yyyy' }, ['policyEndDate']),
  C('policyEndDate', 'policy end(?: date)?|expiry(?: date)?|expiration(?: date)?|renewal date', 'Policy end date', 'datetime', { enableTime: false, format: 'dd-MM-yyyy' }),
  C('claimDate', 'claim date|date of claim|reported (?:date|on)', 'Claim date', 'datetime', { enableTime: false, format: 'dd-MM-yyyy' }),
  C('incidentDate', '(?:accident|incident|loss|event) date|date of (?:the )?(?:accident|incident|loss|event)', 'Incident date', 'datetime', { enableTime: false, format: 'dd-MM-yyyy' }, ['incidentDescription', 'incidentLocation']),
  C('invoiceDate', 'invoice date', 'Invoice date', 'datetime', { enableTime: false, format: 'dd-MM-yyyy' }, ['dueDate']),
  C('dueDate', 'due date|deadline|due by', 'Due date', 'datetime', { enableTime: false, format: 'dd-MM-yyyy' }),
  C('startDate', 'start date|from date|check-?in|begin(?:ning)? date|joining date', 'Start date', 'datetime', { enableTime: false, format: 'dd-MM-yyyy' }, ['endDate']),
  C('endDate', 'end date|to date|check-?out|finish date|completion date', 'End date', 'datetime', { enableTime: false, format: 'dd-MM-yyyy' }),
  C('appointmentTime', 'appointment(?: time| date)?|preferred time|time slot|booking time', 'Appointment', 'datetime', { enableTime: true }),
  // Money
  C('currency', 'currency', 'Currency', 'select', { dataSrc: 'values', data: { values: ['INR', 'AED', 'USD', 'EUR', 'GBP', 'SAR'].map((c) => ({ label: c, value: c })) } }, ['exchangeRate']),
  C('exchangeRate', 'exchange rate|roe|rate of exchange|fx rate', 'Exchange rate', 'number', { decimalLimit: 6 }),
  C('sumInsured', 'sum insured|sum assured|cover(?:age)? amount|insured value', 'Sum insured', 'currency', money, ['premium']),
  C('premium', 'premium', 'Premium', 'currency', money, ['currency']),
  C('claimAmount', 'claim(?:ed)? amount|amount claimed|loss amount', 'Claim amount', 'currency', money, ['currency']),
  C('salary', 'salary|income|wage|ctc', 'Salary', 'currency', money),
  C('budget', 'budget', 'Budget', 'currency', money),
  C('discount', 'discount', 'Discount', 'number', { suffix: '%', validate: { min: 0, max: 100 } }),
  C('tax', 'tax|vat|gst', 'Tax', 'number', { suffix: '%', validate: { min: 0, max: 100 } }),
  C('amount', 'amount|cost|price|fee|charges?|value', 'Amount', 'currency', money, ['currency']),
  // Text
  C('incidentDescription', '(?:accident|incident|loss|damage) (?:description|details)|describe (?:the )?(?:accident|incident|loss|damage)|what happened', 'What happened', 'textarea', { rows: 4 }),
  C('incidentLocation', '(?:accident|incident|loss) location|place of (?:accident|incident|loss)|where (?:it )?happened', 'Where it happened', 'textfield'),
  C('rejectionReason', 'rejection reason|reason for rejection|reason', 'Reason', 'textarea', { rows: 3 }),
  C('subject', 'subject|title', 'Subject', 'textfield', { validate: { maxLength: 150 } }),
  C('message', 'message|enquiry|inquiry|question', 'Message', 'textarea', { rows: 4, validate: { maxLength: 2000 } }),
  C('comments', 'comments?|notes?|remarks?|feedback|description|details|additional information', 'Comments', 'textarea', { rows: 3 }),
  // Choices
  C('status', 'status|state of (?:the )?(?:claim|request)', 'Status', 'select', { dataSrc: 'values', data: { values: ['Open', 'In progress', 'Closed'].map((s) => ({ label: s, value: s.toLowerCase().replace(/\s+/g, '') })) } }),
  C('priority', 'priority|urgency', 'Priority', 'select', { dataSrc: 'values', data: { values: ['Low', 'Medium', 'High'].map((s) => ({ label: s, value: s.toLowerCase() })) } }),
  C('rating', 'rating|stars?|score|satisfaction', 'Rating', 'radio', { values: ['1', '2', '3', '4', '5'].map((v) => ({ label: v, value: v })), inline: true }, ['comments']),
  C('category', 'category|type|kind', 'Category', 'select', { dataSrc: 'values', data: { values: [] } }),
  C('department', 'department|team|division', 'Department', 'select', { dataSrc: 'values', data: { values: [] } }),
  // Files and signatures
  C('documents', 'upload|attachments?|documents?|files?|photos?|pictures?|images?|scans?|proof|receipts?|evidence', 'Documents', 'file', { storage: 'base64', multiple: true }),
  C('signature', 'signature|sign(?:ed)?|e-?sign', 'Signature', 'signature', undefined, ['signedDate']),
  C('signedDate', 'signed (?:date|on)|date signed', 'Date', 'datetime', { enableTime: false, format: 'dd-MM-yyyy' }),
  C('consent', 'consent|agree(?:ment)?|accept(?: the)? terms|terms(?: and conditions)?|declaration|i confirm|privacy', 'I confirm the information is correct and agree to the terms', 'checkbox', { validate: { required: true } }),
  // Numbers
  C('quantity', 'qty|quantity|units?|count|number of (?:items|units|people|guests)', 'Quantity', 'number', { validate: { min: 0 } }),
  C('percentage', 'percent(?:age)?|share|%', 'Percentage', 'number', { suffix: '%', validate: { min: 0, max: 100 } }),
];

const byId = new Map(CONCEPTS.map((c) => [c.id, c]));

// ------------------------------------------------------------------ helpers

const camel = (s: string) => {
  const words = s.replace(/[^A-Za-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'field';
  const out = words.map((w, i) => (i === 0 ? w.toLowerCase() : w[0]!.toUpperCase() + w.slice(1).toLowerCase())).join('');
  return /^[0-9]/.test(out) ? `f${out}` : out;
};
const title = (s: string) => {
  const t = s.trim().replace(/\s+/g, ' ');
  return t ? t[0]!.toUpperCase() + t.slice(1) : t;
};
const REQUIRED = /\b(required|mandatory|compulsory|must)\b|\*/i;
const OPTIONAL = /\b(optional|if any)\b/i;

/** Splits on commas / semicolons / " and " outside brackets. */
function splitItems(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if ('([{'.includes(ch)) depth++;
    if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === ',' || ch === ';' || ch === '\n')) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  // "list of repairs with item, qty and price": the columns stay with their table, up to the
  // chunk that holds the final "and" (or while the chunks are short column names).
  const merged: string[] = [];
  for (let i = 0; i < out.length; i++) {
    let chunk = out[i]!.trim();
    if (TABLE_START.test(chunk) && !chunk.includes('(')) {
      const head = chunk.replace(TABLE_START, '');
      if (!/\band\b/i.test(head)) {
        while (i + 1 < out.length) {
          const next = out[i + 1]!.trim();
          if (!next || ruleOf(next) || next.split(/\s+/).length > 3) break;
          chunk += `, ${next}`;
          i++;
          if (/\band\b/i.test(next)) break;
        }
      }
      merged.push(chunk);
      continue;
    }
    merged.push(...(!/\b(?:between|with)\b/i.test(chunk) ? chunk.split(/\s+and\s+(?=[a-z])/i) : [chunk]));
  }
  return merged.map((s) => s.trim()).filter(Boolean);
}

const TABLE_START = /^(?:a\s+)?(?:list|table|lines?|rows?|grid|multiple|several|schedule)\s+(?:of\s+)?[\w\s]+?\s*(?:with|having|containing|:)\s*/i;

/** Options written as "status (open, closed)" or "status: open / closed". */
function optionsOf(item: string): { name: string; options?: string[] } {
  const paren = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(item);
  const list = paren?.[2] ?? /^([^:]+):\s*(.+)$/.exec(item)?.[2];
  const name = paren?.[1] ?? /^([^:]+):\s*(.+)$/.exec(item)?.[1] ?? item;
  if (list && /[,/|]| or /i.test(list)) return { name: name.trim(), options: list.split(/\s*(?:,|\/|\||\bor\b)\s*/i).map((o) => o.trim()).filter(Boolean) };
  return { name: item.trim() };
}

// ------------------------------------------------------------------ one field from words

interface Built {
  component: ComponentSchema;
  concept?: string;
}

/** A field from a short phrase ("accident date", "status (open, closed)", "upload photos *"). */
export function fieldFromPhrase(phrase: string, opts: { required?: boolean } = {}): Built | null {
  const clean = phrase.replace(/^(?:a|an|the|their|his|her|your|customer'?s?|user'?s?)\s+/i, '').trim();
  if (!clean) return null;
  const required = (REQUIRED.test(clean) || !!opts.required) && !OPTIONAL.test(clean);
  const words = clean.replace(REQUIRED, '').replace(OPTIONAL, '').replace(/\s+/g, ' ').trim();
  const { name, options } = optionsOf(words);
  if (!name) return null;
  // "upload salary slips", "attach the invoice": a file upload named after what is uploaded.
  const file = /^(?:upload|attach)\s+(?:the\s+|a\s+|your\s+)?(.+)$/i.exec(name);
  if (file && !options) {
    const upload: ComponentSchema = { type: 'file', key: camel(file[1]!), label: title(file[1]!), input: true, storage: 'base64', multiple: true };
    if (required) upload.validate = { required: true };
    return { component: upload, concept: 'documents' };
  }
  const concept = CONCEPTS.find((c) => c.match.test(name));
  let component: ComponentSchema;
  if (options?.length) {
    const yesno = options.length === 2 && options.every((o) => /^(yes|no|y|n|true|false)$/i.test(o));
    const values = options.map((o) => ({ label: title(o), value: camel(o) }));
    component = yesno
      ? { type: 'radio', key: camel(name), label: title(name), input: true, values: yesNo.values, inline: true }
      : options.length <= 3
        ? { type: 'radio', key: camel(name), label: title(name), input: true, values, inline: true }
        : { type: 'select', key: camel(name), label: title(name), input: true, dataSrc: 'values', data: { values } };
  } else if (concept) {
    // A concept's label, unless the words say more ("vehicle owner name" keeps its own words).
    // The user's own words when they say more than the concept's label ("loan amount", not
    // "Amount"); not for consent, files and signatures ("i agree to the terms").
    const own = name.split(/\s+/).length > concept.label.split(/\s+/).length && !['consent', 'documents', 'signature'].includes(concept.id);
    component = { type: concept.type, key: own ? camel(name) : concept.key, label: own ? title(name) : concept.label, input: true, ...structuredClone(concept.extra ?? {}) };
  } else {
    component = { type: guessType(name), key: camel(name), label: title(name), input: true };
    if (component.type === 'currency') Object.assign(component, money);
    if (component.type === 'datetime') Object.assign(component, { enableTime: /time/i.test(name), format: /time/i.test(name) ? 'dd-MM-yyyy HH:mm' : 'dd-MM-yyyy' });
    if (component.type === 'textarea') Object.assign(component, { rows: 3 });
  }
  if (/yes\/?no|\?$/i.test(name) && !options && component.type === 'textfield') Object.assign(component, { type: 'radio', values: yesNo.values, inline: true, label: title(name.replace(/\s*\(?yes\/?no\)?/i, '')) });
  if (required) component.validate = { ...(component.validate as object | undefined), required: true };
  return concept ? { component, concept: concept.id } : { component };
}

/** The type a field name suggests when no concept matches. */
function guessType(name: string): string {
  const n = name.toLowerCase();
  if (/\b(date|on|day)\b/.test(n) && !/\bupdate\b/.test(n)) return 'datetime';
  if (/\btime\b/.test(n)) return 'datetime';
  if (/\b(amount|cost|price|fee|total|payment|value|balance|limit)\b/.test(n)) return 'currency';
  if (/\b(number of|count|qty|quantity|years|months|days|hours|weight|height|size|km|kg|percent)\b/.test(n)) return 'number';
  if (/\b(description|details|explain|notes?|comments?|summary|history|address)\b/.test(n)) return 'textarea';
  if (/\b(upload|attach|photo|file|document|scan|image)\b/.test(n)) return 'file';
  if (/\b(agree|accept|confirm|consent|tick)\b/.test(n)) return 'checkbox';
  if (/^(is|are|has|have|was|were|do|does|did|any)\b/.test(n)) return 'radio';
  if (/\b(email)\b/.test(n)) return 'email';
  if (/\b(phone|mobile)\b/.test(n)) return 'phoneNumber';
  return 'textfield';
}

// ------------------------------------------------------------------ tables

const TABLE = /^(?:a\s+)?(?:list|table|lines?|rows?|grid|multiple|several|schedule)\s+(?:of\s+)?([\w\s]+?)\s*(?:with|having|containing|:)\s*(.+)$/i;

/** "list of repairs with item, qty and price" → a datagrid (Amount = Qty × Price when both exist). */
function tableFromPhrase(phrase: string, required: boolean): { grid: ComponentSchema; total?: ComponentSchema } | null {
  // Also "list of repairs (item, qty, price)".
  const paren = /^(?:a\s+)?(?:list|table|lines?|rows?|grid|multiple|several|schedule)\s+(?:of\s+)?([\w\s]+?)\s*\(([^)]+)\)\s*\*?$/i.exec(phrase.trim());
  const m = paren ?? TABLE.exec(phrase.trim());
  if (!m) return null;
  const name = m[1]!.trim();
  const cols = m[2]!.split(/\s*(?:,|;|\band\b)\s*/i).map((s) => s.trim()).filter(Boolean);
  const components: ComponentSchema[] = [];
  for (const c of cols) {
    const b = fieldFromPhrase(c);
    if (!b) continue;
    // Inside a row, money columns are plain numbers with decimals; long text stays one line.
    const comp = b.component;
    if (comp.type === 'textarea') comp.type = 'textfield';
    if (b.concept === 'quantity') comp.key = 'qty';
    if (b.concept === 'amount' && /price|rate|cost/i.test(c)) {
      comp.key = 'price';
      comp.label = title(c);
    }
    if (!components.some((x) => x.key === comp.key)) components.push(comp);
  }
  const qty = components.find((c) => c.key === 'qty');
  const price = components.find((c) => c.key === 'price');
  if (qty && price && !components.some((c) => c.key === 'amount')) {
    components.push({ type: 'currency', key: 'amount', label: 'Amount', input: true, disabled: true, ...money, calculateValue: 'value = (Number(row.qty) || 0) * (Number(row.price) || 0);' });
  }
  const key = camel(name) || 'items';
  const grid: ComponentSchema = { type: 'datagrid', key, label: title(name), input: true, reorder: true, tableView: false, components, ...(required ? { validate: { minLength: 1 } } : {}) };
  const sumCol = components.find((c) => c.key === 'amount') ?? components.find((c) => c.type === 'currency');
  const total = sumCol
    ? ({ type: 'currency', key: `${key}Total`, label: `Total ${name.toLowerCase()}`.replace(/\s+/g, ' '), input: true, disabled: true, ...money, calculateValue: `value = (data.${key} || []).reduce((s, r) => s + (Number(r.${sumCol.key}) || 0), 0);` } as ComponentSchema)
    : undefined;
  return total ? { grid, total } : { grid };
}

// ------------------------------------------------------------------ conditions

const SHOW_WHEN = /^(?:show|display|ask(?: for)?|only show)\s+(.+?)\s+(?:when|if|only if)\s+(.+?)\s+(?:is|=|equals|==)\s+(.+)$/i;
const IF_SHOW = /^(?:if|when)\s+(.+?)\s+(?:is|=|equals|==)\s+(.+?)\s*,?\s+(?:then\s+)?(?:show|ask(?: for)?|display)\s+(.+)$/i;

interface Rule {
  target: string;
  field: string;
  value: string;
}
function ruleOf(item: string): Rule | null {
  const a = SHOW_WHEN.exec(item);
  if (a) return { target: a[1]!, field: a[2]!, value: a[3]! };
  const b = IF_SHOW.exec(item);
  if (b) return { target: b[3]!, field: b[1]!, value: b[2]! };
  return null;
}

// ------------------------------------------------------------------ the generator

export interface GenerateOptions {
  /** A layout / template to fill: its fields stay, the description adds to them. */
  base?: FormSchema;
  /** "auto" (default): wizard when the description has steps; "form"; "wizard". */
  display?: 'auto' | 'form' | 'wizard';
  /** Put short fields two to a row. */
  twoColumns?: boolean;
  /** Mark every field required. */
  allRequired?: boolean;
}

export interface GenerateResult {
  form: FormSchema;
  /** What was understood, one line per item, for the preview. */
  notes: string[];
  /** Words that did not become a field. */
  skipped: string[];
}

const SECTION = /^\s*(?:(?:step|page|section|part)\s*\d*\s*[:.)-]\s*|#+\s*)?([^:]{2,60}):\s*$/i;
const STEP_HEAD = /^\s*(?:step|page|section|part)\s*\d*\s*[:.)-]\s*(.+)$/i;

/** Builds (or extends) a form from a description. */
export function generateForm(description: string, opts: GenerateOptions = {}): GenerateResult {
  const notes: string[] = [];
  const skipped: string[] = [];
  const text = description.replace(/\r/g, '');
  const allRequired = !!opts.allRequired || /\b(all|every)\s+(?:fields?\s+)?(?:are\s+)?(?:required|mandatory)\b/i.test(text);
  const wantsWizard = opts.display === 'wizard' || (opts.display !== 'form' && /\b(wizard|steps?|multi-?step|pages?)\b/i.test(text));

  // Lines → sections. "Step 1: Applicant – name, email" and "Applicant:" headings both start one.
  interface Section {
    title: string;
    items: string[];
  }
  const sections: Section[] = [];
  let current: Section = { title: '', items: [] };
  const push = () => {
    if (current.title || current.items.length) sections.push(current);
  };
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^\s*[-*•]\s*/, '').trim();
    if (!line) continue;
    const head = SECTION.exec(line);
    const step = STEP_HEAD.exec(line);
    if (head && !line.includes(',')) {
      push();
      current = { title: title(head[1]!), items: [] };
      continue;
    }
    if (step) {
      push();
      const [t, rest] = step[1]!.split(/\s*[-–—:]\s+|\s+with\s+/i, 2);
      current = { title: title(t!.replace(/^(?:enter|add|capture)\s+/i, '')), items: rest ? splitItems(rest) : [] };
      continue;
    }
    // "Motor claim form: policy number, …" — the part before ':' names the form.
    const lead = /^([^:,]{3,60}?)\s*(?:form|page|application|request)?\s*(?::|with)\s+(.+)$/i.exec(line);
    if (lead && !sections.length && !current.items.length && !TABLE.test(line)) {
      notes.push(`Form: ${title(lead[1]!)}`);
      current.items.push(...splitItems(lead[2]!));
      continue;
    }
    current.items.push(...(TABLE.test(line) || ruleOf(line) ? [line] : splitItems(line)));
  }
  push();

  const base = opts.base ? structuredClone(opts.base) : { components: [] };
  const taken = new Set(walk(base).map((e) => e.c.key).filter(Boolean) as string[]);
  const uniqueKey = (k: string) => {
    let key = k;
    for (let i = 1; taken.has(key); i++) key = `${k}${i}`;
    taken.add(key);
    return key;
  };
  const rules: Rule[] = [];
  const built: Array<{ section: string; components: ComponentSchema[] }> = [];
  const labelsTaken = new Set(walk(base).map((e) => String(e.c.label ?? '').toLowerCase()).filter(Boolean));

  for (const s of sections) {
    const comps: ComponentSchema[] = [];
    for (const item of s.items) {
      if (/^(?:all|every)\s+(?:fields?\s+)?(?:are\s+)?(?:required|mandatory)$/i.test(item) || /^(?:as a |in a |make it a )?(?:wizard|multi-?step|steps?)$/i.test(item)) continue;
      const rule = ruleOf(item);
      if (rule) {
        rules.push(rule);
        continue;
      }
      const required = allRequired || REQUIRED.test(item);
      const table = tableFromPhrase(item, required);
      if (table) {
        table.grid.key = uniqueKey(table.grid.key);
        comps.push(table.grid);
        notes.push(`Table "${table.grid.label}" with ${(table.grid.components as ComponentSchema[]).map((c) => c.label).join(', ')}`);
        if (table.total) {
          table.total.key = uniqueKey(table.total.key);
          table.total.calculateValue = String(table.total.calculateValue).replace(/data\.\w+ \|\|/, `data.${table.grid.key} ||`);
          comps.push(table.total);
          notes.push(`${table.total.label} adds up the table`);
        }
        continue;
      }
      const b = fieldFromPhrase(item, { required });
      if (!b || !/[a-z]/i.test(b.component.label as string)) {
        skipped.push(item);
        continue;
      }
      if (labelsTaken.has(String(b.component.label).toLowerCase())) continue; // already in the layout
      labelsTaken.add(String(b.component.label).toLowerCase());
      b.component.key = uniqueKey(b.component.key ?? camel(String(b.component.label)));
      comps.push(b.component);
      notes.push(`${b.component.label}: ${TYPE_WORDS[b.component.type] ?? b.component.type}${(b.component.validate as { required?: boolean } | undefined)?.required ? ', required' : ''}`);
    }
    if (comps.length || s.title) built.push({ section: s.title, components: comps });
  }

  // Conditions, once every field exists.
  const all = () => walk({ components: [...base.components, ...built.flatMap((b) => b.components)] });
  for (const r of rules) {
    const entries = all();
    const find = (words: string) => {
      const w = words.trim().toLowerCase();
      return entries.find((e) => String(e.c.label ?? '').toLowerCase() === w) ?? entries.find((e) => e.c.key === camel(words)) ?? entries.find((e) => String(e.c.label ?? '').toLowerCase().includes(w));
    };
    const field = find(r.field);
    let target = find(r.target);
    if (!field) {
      skipped.push(`show ${r.target} when ${r.field} is ${r.value}`);
      continue;
    }
    if (!target) {
      // The field to show is new: add it after the one it depends on.
      const b = fieldFromPhrase(r.target, { required: allRequired });
      if (!b) continue;
      b.component.key = uniqueKey(b.component.key ?? camel(r.target));
      const home = built.find((x) => x.components.includes(field.c)) ?? built[built.length - 1] ?? (built.push({ section: '', components: [] }), built[0]!);
      const at = home.components.indexOf(field.c);
      home.components.splice(at >= 0 ? at + 1 : home.components.length, 0, b.component);
      target = { c: b.component } as (typeof entries)[number];
    }
    // The value as the field stores it: an option's value when the words match its label.
    const opts2 = ((field.c.data as { values?: Array<{ label: string; value: string }> } | undefined)?.values ?? (field.c.values as Array<{ label: string; value: string }> | undefined) ?? []);
    const v = opts2.find((o) => o.label.toLowerCase() === r.value.trim().toLowerCase() || o.value === r.value.trim())?.value ?? r.value.trim().replace(/^["']|["']$/g, '');
    target.c.conditional = { json: { '==': [{ var: `data.${field.c.key}` }, v] } } as never;
    notes.push(`${target.c.label} shows only when ${field.c.label} is ${r.value.trim()}`);
  }

  // Layout: sections as panels or wizard pages; short fields two to a row when asked.
  const pack = (list: ComponentSchema[]): ComponentSchema[] => {
    if (!opts.twoColumns) return list;
    const out: ComponentSchema[] = [];
    const short = (c: ComponentSchema) => ['textfield', 'email', 'phoneNumber', 'number', 'currency', 'datetime', 'select', 'day', 'url'].includes(c.type) && !c.conditional;
    for (let i = 0; i < list.length; i++) {
      const a = list[i]!;
      const b = list[i + 1];
      if (short(a) && b && short(b)) {
        out.push({ type: 'columns', key: uniqueKey(`row${a.key}`), input: false, columns: [{ width: 6, size: 'md', components: [a] }, { width: 6, size: 'md', components: [b] }] } as ComponentSchema);
        i++;
      } else out.push(a);
    }
    return out;
  };
  const named = built.filter((b) => b.section);
  let components: ComponentSchema[];
  let display = base.display ?? 'form';
  if (wantsWizard && (named.length >= 1 || built.length > 1)) {
    display = 'wizard';
    components = [
      ...base.components,
      ...built.map((b, i) => ({ type: 'panel', key: uniqueKey(camel(b.section || `Step ${i + 1}`)), title: b.section || `Step ${i + 1}`, input: false, components: pack(b.components) }) as ComponentSchema),
    ];
  } else {
    components = [...base.components];
    for (const b of built) {
      if (b.section && built.length > 1) components.push({ type: 'panel', key: uniqueKey(camel(b.section)), title: b.section, input: false, components: pack(b.components) } as ComponentSchema);
      else components.push(...pack(b.components));
    }
  }
  if (display !== 'wizard' && !walk({ components }).some((e) => e.c.type === 'button' && (e.c.action ?? 'submit') === 'submit')) {
    components.push({ type: 'button', key: uniqueKey('submit'), label: 'Submit', input: true, action: 'submit', theme: 'primary' } as ComponentSchema);
  }
  return { form: { ...base, display, components }, notes, skipped };
}

const TYPE_WORDS: Record<string, string> = {
  textfield: 'text', textarea: 'long text', email: 'email', phoneNumber: 'phone', number: 'number', currency: 'money', datetime: 'date', day: 'date (day / month / year)', select: 'dropdown', radio: 'choice', checkbox: 'tick box', file: 'file upload', signature: 'signature', datagrid: 'table', url: 'web address',
};

// ------------------------------------------------------------------ complete this form

export interface Suggestion {
  id: string;
  /** Why: "Forms with Claim number usually have Claim date." */
  reason: string;
  /** What to add (one or more components, Form.io JSON), or a change to an existing component. */
  add?: ComponentSchema[];
  /** Key of the grid an added column goes into. */
  into?: string;
}

/** What this form probably still needs: related fields, calculations, totals, a submit button. */
export function suggestFields(form: FormSchema): Suggestion[] {
  const entries = walk(form);
  const keys = new Set(entries.map((e) => e.c.key).filter(Boolean) as string[]);
  const labels = entries.map((e) => String(e.c.label ?? '').toLowerCase());
  const present = new Set<string>();
  for (const e of entries) {
    if (!e.path) continue;
    const words = `${String(e.c.label ?? '')} ${String(e.c.key ?? '')}`.replace(/([a-z])([A-Z])/g, '$1 $2');
    const c = CONCEPTS.find((x) => x.key === e.c.key || x.match.test(words));
    if (c) present.add(c.id);
  }
  const out: Suggestion[] = [];
  const has = (id: string) => present.has(id) || keys.has(byId.get(id)?.key ?? id) || labels.includes((byId.get(id)?.label ?? '').toLowerCase());
  for (const id of present) {
    const c = byId.get(id)!;
    for (const r of c.related ?? []) {
      if (has(r) || out.some((s) => s.id === r)) continue;
      const rc = byId.get(r);
      if (!rc) continue;
      out.push({ id: r, reason: `Forms with ${c.label} usually have ${rc.label}.`, add: [{ type: rc.type, key: rc.key, label: rc.label, input: true, ...structuredClone(rc.extra ?? {}) }] });
    }
  }
  // Grids: Amount from Qty × Price, a Total under a money column.
  for (const e of entries) {
    if (!['datagrid', 'editgrid', 'formxDataSheet'].includes(e.c.type)) continue;
    const cols = (e.c.components ?? []) as ComponentSchema[];
    const find = (re: RegExp) => cols.find((c) => re.test(`${String(c.key)} ${String(c.label ?? '')}`));
    const qty = find(/\b(qty|quantity|units?)\b/i);
    const price = find(/\b(price|rate|unit cost|cost)\b/i);
    const amount = find(/\b(amount|line total|subtotal)\b/i);
    if (qty && price && !amount) {
      out.push({ id: `${e.c.key}.amount`, into: String(e.c.key), reason: `"${String(e.c.label)}" has ${String(qty.label)} and ${String(price.label)}: an Amount column can calculate ${String(qty.label)} × ${String(price.label)}.`, add: [{ type: 'currency', key: 'amount', label: 'Amount', input: true, disabled: true, ...money, calculateValue: `value = (Number(row.${String(qty.key)}) || 0) * (Number(row.${String(price.key)}) || 0);` } as ComponentSchema] });
    }
    const sumCol = amount ?? (qty && price ? { key: 'amount', label: 'Amount' } : cols.find((c) => c.type === 'currency'));
    const totalKey = `${String(e.c.key)}Total`;
    const hasTotal = entries.some((x) => typeof x.c.calculateValue === 'string' && x.c.calculateValue.includes(`data.${String(e.c.key)}`));
    if (sumCol && !hasTotal && !keys.has(totalKey)) {
      out.push({ id: totalKey, reason: `A total under "${String(e.c.label)}" adds up its ${String(sumCol.label)} column.`, add: [{ type: 'currency', key: totalKey, label: `Total ${String(e.c.label).toLowerCase()}`, input: true, disabled: true, ...money, calculateValue: `value = (data.${String(e.c.key)} || []).reduce((s, r) => s + (Number(r.${String(sumCol.key)}) || 0), 0);` } as ComponentSchema] });
    }
  }
  // Contact forms ask for consent; every form needs a way to submit.
  if ((present.has('email') || present.has('phone')) && !has('consent') && entries.length > 3) {
    const c = byId.get('consent')!;
    out.push({ id: 'consent', reason: 'Forms that collect contact details usually ask for consent.', add: [{ type: c.type, key: c.key, label: c.label, input: true, ...structuredClone(c.extra ?? {}) }] });
  }
  if (form.display !== 'wizard' && entries.length && !entries.some((e) => e.c.type === 'button' && (e.c.action ?? 'submit') === 'submit')) {
    out.push({ id: 'submit', reason: 'The form has no Submit button.', add: [{ type: 'button', key: 'submit', label: 'Submit', input: true, action: 'submit', theme: 'primary' }] });
  }
  return out;
}

/** The form with suggestions applied (fields at the end, columns into their grid, totals after it). */
export function applySuggestions(form: FormSchema, list: Suggestion[]): FormSchema {
  const next = structuredClone(form);
  const keys = new Set(walk(next).map((e) => e.c.key));
  for (const s of list) {
    for (const c of s.add ?? []) {
      if (s.into) {
        const grid = walk(next).find((e) => e.c.key === s.into)?.c;
        if (grid && !((grid.components ?? []) as ComponentSchema[]).some((x) => x.key === c.key)) (grid.components as ComponentSchema[]).push(structuredClone(c));
        continue;
      }
      if (keys.has(c.key)) continue;
      keys.add(c.key);
      // A total goes right after its grid; anything else before the Submit button.
      const gridKey = typeof c.calculateValue === 'string' ? /data\.(\w+)/.exec(c.calculateValue)?.[1] : undefined;
      const list2 = next.components;
      const after = gridKey ? list2.findIndex((x) => x.key === gridKey) : -1;
      const submit = list2.findIndex((x) => x.type === 'button' && (x.action ?? 'submit') === 'submit');
      const at = after >= 0 ? after + 1 : c.type === 'button' ? list2.length : submit >= 0 ? submit : list2.length;
      list2.splice(at, 0, structuredClone(c));
    }
  }
  return next;
}

// ------------------------------------------------------------------ the form wizard's plan

/** Elements the wizard offers, with what each becomes. */
export const ELEMENTS: Array<{ type: string; label: string; schema: Record<string, unknown> }> = [
  { type: 'textfield', label: 'Text', schema: {} },
  { type: 'textarea', label: 'Long text', schema: { rows: 3 } },
  { type: 'number', label: 'Number', schema: {} },
  { type: 'currency', label: 'Money', schema: money },
  { type: 'datetime', label: 'Date', schema: { enableTime: false, format: 'dd-MM-yyyy' } },
  { type: 'email', label: 'Email', schema: {} },
  { type: 'phoneNumber', label: 'Phone', schema: {} },
  { type: 'select', label: 'Dropdown', schema: { dataSrc: 'values' } },
  { type: 'radio', label: 'Choice', schema: { inline: true } },
  { type: 'checkbox', label: 'Tick box', schema: {} },
  { type: 'file', label: 'File upload', schema: { storage: 'base64', multiple: true } },
  { type: 'signature', label: 'Signature', schema: {} },
  { type: 'datagrid', label: 'Table', schema: { reorder: true, tableView: false } },
];
export const elementLabel = (type: string) => ELEMENTS.find((e) => e.type === type)?.label ?? type;

export interface PlanField {
  id: string;
  label: string;
  type: string;
  required?: boolean;
  /** Dropdown / choice options. */
  options?: string[];
  /** Table columns (type "datagrid"). */
  columns?: PlanField[];
  /** A total under a table (adds up its Amount, or its first money or number column). */
  total?: boolean;
  /** Section id. */
  section?: string;
  /** Share of the row: full, half or third (default: the section's columns). */
  width?: 'full' | 'half' | 'third';
  /** Shown only when another field (by plan id) has a value. */
  showWhen?: { field: string; value: string };
  /** The original component (from a template or a description): its other settings are kept. */
  schema?: ComponentSchema;
}

export interface PlanSection {
  id: string;
  title: string;
  /** Columns in this section (1–3). */
  columns: 1 | 2 | 3;
}

export interface FormPlan {
  /** One page; sections as panels; tabs; wizard pages. */
  layout: 'single' | 'sections' | 'tabs' | 'wizard';
  sections: PlanSection[];
  fields: PlanField[];
  /** A Submit button at the end (not for wizards, which have their own). Default true. */
  submit?: boolean;
}

let planSeq = 0;
export const planId = (p = 'f') => `${p}${Date.now().toString(36).slice(-4)}${(planSeq++).toString(36)}`;

const optionLabels = (c: ComponentSchema) => ((c.data as { values?: Array<{ label: string }> } | undefined)?.values ?? (c.values as Array<{ label: string }> | undefined))?.map((o) => o.label);

/** A plan field from a component (a template's, or one the description engine made). */
export function planFieldOf(c: ComponentSchema): PlanField {
  const opts = optionLabels(c);
  return {
    id: planId(),
    label: String(c.label ?? c.title ?? c.key ?? c.type),
    type: c.type,
    ...((c.validate as { required?: boolean } | undefined)?.required ? { required: true } : {}),
    ...(opts?.length ? { options: opts } : {}),
    ...(c.type === 'datagrid' || c.type === 'editgrid' ? { columns: ((c.components ?? []) as ComponentSchema[]).filter((x) => !x.calculateValue).map(planFieldOf) } : {}),
    schema: structuredClone(c),
  };
}

/**
 * The fields of a form (a template), out of its panels, columns and tabs. Table totals become the
 * table's "total" switch and buttons are left out: the wizard makes its own.
 */
export function planFieldsFromForm(form: FormSchema): PlanField[] {
  const out: PlanField[] = [];
  for (const e of walk(form)) {
    if (!e.path || e.grid || e.c.type === 'button') continue;
    if (typeof e.c.calculateValue === 'string' && /reduce\(/.test(e.c.calculateValue)) {
      const grid = [...out].reverse().find((f) => f.type === 'datagrid');
      if (grid) {
        grid.total = true;
        continue;
      }
    }
    out.push(planFieldOf(e.c));
  }
  // Conditions on another field of the form: kept as showWhen.
  for (const f of out) {
    const json = (f.schema?.conditional as { json?: { '=='?: [{ var?: string }, unknown] } } | undefined)?.json?.['=='];
    const depKey = json?.[0]?.var?.replace(/^data\./, '');
    const dep = depKey ? out.find((x) => x.schema?.key === depKey) : undefined;
    if (dep && json) {
      const value = String(json[1]);
      const label = dep.options?.find((o) => camel(o) === value) ?? value;
      f.showWhen = { field: dep.id, value: label };
    }
  }
  return out;
}

/** The fields a description asks for (the same engine as generateForm). */
export function planFieldsFromDescription(description: string): { fields: PlanField[]; notes: string[]; skipped: string[] } {
  const r = generateForm(description, { display: 'form' });
  return { fields: planFieldsFromForm(r.form), notes: r.notes, skipped: r.skipped };
}

/** n new fields of a type: "Text 1", "Text 2"… */
export function planFieldsOfType(type: string, count: number, existing: PlanField[]): PlanField[] {
  const label = elementLabel(type);
  const used = new Set(existing.map((f) => f.label));
  const out: PlanField[] = [];
  for (let i = 1; out.length < count; i++) {
    const name = `${label} ${i}`;
    if (used.has(name)) continue;
    used.add(name);
    out.push({
      id: planId(),
      label: name,
      type,
      ...(type === 'select' || type === 'radio' ? { options: ['Option 1', 'Option 2'] } : {}),
      ...(type === 'datagrid'
        ? { columns: [{ id: planId(), label: 'Item', type: 'textfield' }, { id: planId(), label: 'Qty', type: 'number' }, { id: planId(), label: 'Price', type: 'currency' }], total: true }
        : {}),
    });
  }
  return out;
}

/** The component a plan field becomes (key given; conditions are added by buildFromPlan). */
function componentOf(f: PlanField, key: string): ComponentSchema {
  const element = ELEMENTS.find((e) => e.type === f.type);
  const base: ComponentSchema = f.schema && f.schema.type === f.type ? structuredClone(f.schema) : ({ type: f.type, key, input: true, ...structuredClone(element?.schema ?? {}) } as ComponentSchema);
  base.key = key;
  base.label = f.label;
  base.input = true;
  delete base.id;
  delete base.conditional;
  if (f.options?.length && (f.type === 'select' || f.type === 'radio')) {
    const values = f.options.map((o) => ({ label: o, value: camel(o) }));
    if (f.type === 'select') {
      base.dataSrc = 'values';
      base.data = { values };
    } else base.values = values;
  }
  const v = { ...((base.validate as Record<string, unknown> | undefined) ?? {}) };
  if (f.required) v.required = true;
  else delete v.required;
  if (Object.keys(v).length) base.validate = v;
  else delete base.validate;
  if (f.type === 'datagrid') {
    const used = new Set<string>();
    const cols = (f.columns ?? []).map((c) => {
      // A column keeps its key (a template's, or "qty" from a description); new ones get one from the name.
      const root = c.schema?.key && /^[A-Za-z_]\w*$/.test(String(c.schema.key)) ? String(c.schema.key) : camel(c.label);
      let k = root;
      for (let i = 1; used.has(k); i++) k = `${root}${i}`;
      used.add(k);
      return componentOf(c, k);
    });
    const qty = cols.find((c) => /^(qty|quantity|units?)$/i.test(String(c.label)));
    const price = cols.find((c) => /^(price|rate|unit price|cost)$/i.test(String(c.label)));
    if (qty && price && !cols.some((c) => /^amount$/i.test(String(c.label)))) {
      cols.push({ type: 'currency', key: 'amount', label: 'Amount', input: true, disabled: true, ...money, calculateValue: `value = (Number(row.${String(qty.key)}) || 0) * (Number(row.${String(price.key)}) || 0);` } as ComponentSchema);
    }
    base.components = cols;
  }
  return base;
}

/** The Form.io JSON a plan describes. */
export function buildFromPlan(plan: FormPlan): FormSchema {
  const used = new Set<string>();
  const uniq = (k: string) => {
    const root = k || 'field';
    let key = root;
    for (let i = 1; used.has(key); i++) key = `${root}${i}`;
    used.add(key);
    return key;
  };
  const keys = new Map<string, string>();
  for (const f of plan.fields) keys.set(f.id, uniq(f.schema?.key && /^[A-Za-z_]\w*$/.test(String(f.schema.key)) ? String(f.schema.key) : camel(f.label)));
  // A condition's value as the field stores it (an option's value when it names an option).
  const valueFor = (fieldId: string, value: string) => {
    const dep = plan.fields.find((x) => x.id === fieldId);
    const opt = dep?.options?.find((o) => o.toLowerCase() === value.toLowerCase());
    if (opt) return camel(opt);
    if (dep?.type === 'checkbox') return /^(true|yes|ticked|checked)$/i.test(value);
    return value;
  };
  const single = plan.layout === 'single' || !plan.sections.length;
  const sections: PlanSection[] = single ? [{ id: '', title: '', columns: plan.sections[0]?.columns ?? 1 }] : plan.sections;
  const fieldsOf = (s: PlanSection, i: number) => (single ? plan.fields : plan.fields.filter((f) => f.section === s.id || (i === 0 && !sections.some((x) => x.id === f.section))));
  const wide = (f: PlanField) => f.type === 'datagrid' || f.type === 'textarea' || f.type === 'signature' || f.type === 'file';
  const span = (f: PlanField, cols: number) => (f.width === 'full' ? 12 : f.width === 'half' ? 6 : f.width === 'third' ? 4 : wide(f) ? 12 : 12 / cols);

  const body = (fields: PlanField[], cols: number): ComponentSchema[] => {
    const out: ComponentSchema[] = [];
    let row: Array<{ c: ComponentSchema; w: number }> = [];
    const flush = () => {
      if (!row.length) return;
      if (row.length === 1 && row[0]!.w === 12) out.push(row[0]!.c);
      else out.push({ type: 'columns', key: uniq('row'), input: false, columns: row.map((r) => ({ width: r.w, offset: 0, push: 0, pull: 0, size: 'md', components: [r.c] })) } as ComponentSchema);
      row = [];
    };
    for (const f of fields) {
      const c = componentOf(f, keys.get(f.id)!);
      if (f.showWhen && keys.has(f.showWhen.field)) c.conditional = { json: { '==': [{ var: `data.${keys.get(f.showWhen.field)!}` }, valueFor(f.showWhen.field, f.showWhen.value)] } } as never;
      const w = span(f, cols);
      if (row.reduce((s, r) => s + r.w, 0) + w > 12) flush();
      row.push({ c, w });
      if (w === 12) flush();
      if (f.type === 'datagrid' && f.total) {
        flush();
        const gridCols = (c.components ?? []) as ComponentSchema[];
        const sumCol = gridCols.find((x) => x.key === 'amount') ?? gridCols.find((x) => x.type === 'currency') ?? gridCols.find((x) => x.type === 'number');
        if (sumCol) out.push({ type: 'currency', key: uniq(`${String(c.key)}Total`), label: `Total ${f.label.toLowerCase()}`, input: true, disabled: true, ...money, calculateValue: `value = (data.${String(c.key)} || []).reduce((s, r) => s + (Number(r.${String(sumCol.key)}) || 0), 0);` } as ComponentSchema);
      }
    }
    flush();
    return out;
  };

  let components: ComponentSchema[];
  if (single) components = body(plan.fields, sections[0]!.columns);
  else if (plan.layout === 'tabs') {
    components = [{ type: 'tabs', key: uniq('tabs'), input: false, components: sections.map((s, i) => ({ key: uniq(camel(s.title || `Tab ${i + 1}`)), label: s.title || `Tab ${i + 1}`, components: body(fieldsOf(s, i), s.columns) })) as unknown as ComponentSchema[] } as ComponentSchema];
  } else {
    components = sections.map((s, i) => ({ type: 'panel', key: uniq(camel(s.title || `Section ${i + 1}`)), title: s.title || `${plan.layout === 'wizard' ? 'Step' : 'Section'} ${i + 1}`, input: false, components: body(fieldsOf(s, i), s.columns) }) as ComponentSchema);
  }
  if (plan.submit !== false && plan.layout !== 'wizard') components.push({ type: 'button', key: uniq('submit'), label: 'Submit', input: true, action: 'submit', theme: 'primary' } as ComponentSchema);
  return { display: plan.layout === 'wizard' ? 'wizard' : 'form', components };
}
