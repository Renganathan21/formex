/**
 * Writes the demo pages (schemas/quote.json, schemas/payment-success.json): form JSON only, made of
 * Form.io fields and the generic page blocks (Stack, Card, Text, Stat, Badge, Repeater, Compare,
 * Selection bar, Status, Progress tracker, Data source) with action steps. No page-specific
 * components. Edit here or in the builder (/builder/quote).
 *
 *   node demo/make-schemas.cjs
 */
const fs = require('fs');
const path = require('path');
const out = path.join(__dirname, 'schemas');

const v = (pairs) => ({ values: pairs.map(([label, value]) => ({ label, value })) });
const sel = (key, label, pairs, extra = {}) => ({ type: 'select', key, label, input: true, widget: 'html5', dataSrc: 'values', data: v(pairs), ...extra });
const req = { validate: { required: true } };
const when = (product) => ({ conditional: { show: true, when: 'product', eq: product } });
const cols = (key, product, columns) => ({ type: 'columns', key, input: false, ...(product ? when(product) : {}), columns: columns.map((components) => ({ width: Math.floor(12 / columns.length), size: 'sm', components })) });
const yesNo = [{ label: 'No', value: 'no' }, { label: 'Yes', value: 'yes' }];
const emirates = [['Dubai', 'Dubai'], ['Abu Dhabi', 'Abu Dhabi'], ['Sharjah', 'Sharjah'], ['Ajman', 'Ajman'], ['Ras Al Khaimah', 'Ras Al Khaimah'], ['Fujairah', 'Fujairah']];

// Page blocks, briefly.
const block = (type, key, settings, components) => ({ type, key, input: false, formx: settings, ...(components ? { components } : {}) });
const stack = (key, stack, components, extra = {}) => ({ ...block('formxStack', key, { stack, ...extra }, components) });
const textB = (key, text, variant = 'body', extra = {}) => block('formxText', key, { text: { text, variant, ...extra } });
const stat = (key, s, showIf) => block('formxStat', key, { stat: s, ...(showIf ? { showIf } : {}) });
const badge = (key, s, showIf) => block('formxBadge', key, { badge: s, ...(showIf ? { showIf } : {}) });
const card = (key, s, components, showIf) => block('formxCard', key, { card: s, ...(showIf ? { showIf } : {}) }, components);
const THEME = { primary: '#0f6b5c', radius: 'large', density: 'comfortable', font: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif' };

// Page look beyond the theme: Form settings → Custom CSS (scoped to the form).
const QUOTE_CSS = `.vc-intro { padding-top: 6px; }
.vc-intro h1 { margin: 6px 0 14px; font-size: clamp(30px, 4.2vw, 46px); line-height: 1.08; letter-spacing: -.03em; font-weight: 800; text-wrap: balance; }
.vc-intro .lead { margin: 0 0 24px; color: var(--v-color-muted); font-size: 16.5px; max-width: 44ch; }
.vc-intro ul { display: grid; gap: 12px; margin: 26px 0 0; padding: 0; list-style: none; }
.vc-intro li { display: flex; gap: 10px; align-items: flex-start; color: var(--v-color-muted); font-size: 14px; }
.vc-intro li svg { flex: none; width: 20px; height: 20px; margin-top: 1px; color: var(--v-color-primary); }
.vc-intro li b { color: var(--v-color-text); }
.vc-details.vf-panel { border: 1px solid var(--v-color-border); border-radius: 20px; box-shadow: 0 10px 30px rgba(18, 32, 29, .10), 0 2px 6px rgba(18, 32, 29, .06); }
.vc-details > .vf-panel-header { background: transparent; border: 0; padding: 22px 24px 0; }
.vc-details .vf-panel-title { font-size: 18px; }
.vc-details > .vf-panel-body { padding: 14px 24px 22px; }
.vc-fetch .vf-btn { width: 100%; min-height: 48px; border-radius: 999px; font-size: 15px; font-weight: 700; box-shadow: 0 8px 20px color-mix(in srgb, var(--v-color-primary) 25%, transparent); }
.vc-buy .vf-btn { width: 100%; border-radius: 999px; font-weight: 700; }
@media (max-width: 900px) { .vc-hero > .vf-column { grid-column: 1 / -1 !important; } }`;


const intro = `<div class="vc-intro">
  <h1>Compare insurance quotes in under a minute</h1>
  <p class="lead">Tell us a little about what you want covered. We ask eight insurers at once and line their plans up side by side, so the differences are plain to see.</p>
  <ul>
    <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M13 3 5 13.5h6L10.5 21 19 10h-6z"/></svg><span><b>Quotes in seconds.</b> Prices come straight from each insurer, VAT shown.</span></li>
    <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4v16M16 4v16M4 8h4M16 16h4"/></svg><span><b>Compare any combination.</b> Put up to four plans side by side, or two at a time.</span></li>
    <li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z"/><path d="m8.8 12 2.3 2.3 4.3-4.6"/></svg><span><b>Claim records shown.</b> See how many claims each insurer actually settled.</span></li>
  </ul>
</div>`;

const quote = {
  title: 'Compare quotes',
  name: 'quote',
  display: 'form',
  formx: { theme: THEME, css: QUOTE_CSS, features: { form: { toasts: true } } },
  components: [
    {
      type: 'columns',
      key: 'hero',
      input: false,
      customClass: 'vc-hero',
      columns: [
        { width: 5, size: 'md', components: [{ type: 'htmlelement', key: 'intro', input: false, tag: 'div', content: intro }] },
        {
          width: 7,
          size: 'md',
          components: [
            {
              type: 'panel',
              key: 'details',
              title: 'Your details',
              input: false,
              customClass: 'vc-details',
              components: [
                {
                  type: 'formxChoiceCards',
                  key: 'product',
                  label: 'Type of cover',
                  input: true,
                  defaultValue: 'car',
                  values: [
                    { label: 'Car', value: 'car', description: 'Comprehensive and third party', icon: 'car' },
                    { label: 'Health', value: 'health', description: 'You and your family', icon: 'health' },
                    { label: 'Term life', value: 'term', description: 'Pure protection', icon: 'life' },
                    { label: 'Travel', value: 'travel', description: 'Medical cover abroad', icon: 'travel' },
                  ],
                  ...req,
                },
                // Car
                cols('carA', 'car', [[sel('carMake', 'Make and model', [['Toyota Land Cruiser', 'Toyota Land Cruiser'], ['Nissan Patrol', 'Nissan Patrol'], ['Toyota Camry', 'Toyota Camry'], ['Kia Sportage', 'Kia Sportage'], ['Mitsubishi Pajero', 'Mitsubishi Pajero'], ['Tesla Model 3', 'Tesla Model 3']], req)], [{ type: 'number', key: 'carYear', label: 'Year of manufacture', input: true, defaultValue: 2022, validate: { required: true, min: 2010, max: 2026 } }]]),
                cols('carB', 'car', [[{ type: 'currency', key: 'carValue', label: 'Car value', input: true, currency: 'AED', defaultValue: 85000, validate: { required: true, min: 10000 } }], [sel('carEmirate', 'Emirate of registration', emirates, req)]]),
                { type: 'radio', key: 'priorClaim', label: 'Any claim in the last 12 months?', input: true, inline: true, values: yesNo, defaultValue: 'no', ...when('car') },
                // Health
                { type: 'selectboxes', key: 'members', label: 'Who should be covered?', input: true, inline: true, values: [{ label: 'Self', value: 'self' }, { label: 'Spouse', value: 'spouse' }, { label: 'Children', value: 'children' }, { label: 'Parents', value: 'parents' }], defaultValue: { self: true }, ...when('health') },
                cols('healthA', 'health', [[{ type: 'number', key: 'eldestAge', label: 'Age of the eldest member', input: true, validate: { required: true, min: 18, max: 85 } }], [sel('healthEmirate', 'Emirate of residence', emirates, req)]]),
                { type: 'radio', key: 'preExisting', label: 'Any existing illness (diabetes, blood pressure…)?', input: true, inline: true, values: yesNo, defaultValue: 'no', ...when('health') },
                // Term life
                cols('termA', 'term', [[{ type: 'number', key: 'age', label: 'Your age', input: true, validate: { required: true, min: 18, max: 65 } }], [sel('lifeCover', 'Life cover', [['AED 500,000', '500000'], ['AED 1 million', '1000000'], ['AED 2 million', '2000000'], ['AED 5 million', '5000000']], { defaultValue: '1000000' })]]),
                { type: 'radio', key: 'smoker', label: 'Do you smoke?', input: true, inline: true, values: yesNo, defaultValue: 'no', ...when('term') },
                // Travel
                cols('travelA', 'travel', [[sel('region', 'Travelling to', [['Asia', 'Asia'], ['Europe (Schengen)', 'Europe'], ['USA & Canada', 'USA & Canada'], ['Worldwide', 'Worldwide']], req)], [{ type: 'number', key: 'travellers', label: 'Travellers', input: true, defaultValue: 1, validate: { required: true, min: 1, max: 9 } }]]),
                cols('travelB', 'travel', [[{ type: 'dateRange', key: 'trip', label: 'Trip dates', input: true, validate: { required: true }, formx: { dateRange: { maxDays: 180, months: 2 } } }], [{ type: 'number', key: 'travellerAge', label: 'Age of the eldest traveller', input: true, validate: { required: true, min: 1, max: 85 } }]]),
                // Everyone
                cols('contact', null, [[{ type: 'textfield', key: 'name', label: 'Full name', input: true, ...req }], [{ type: 'phoneNumber', key: 'mobile', label: 'Mobile number', input: true, formx: { mask: '+\\971 99 999 9999' }, ...req }]]),
                {
                  type: 'button',
                  key: 'fetchQuotes',
                  label: 'Fetch quotes',
                  input: true,
                  action: 'actions',
                  theme: 'primary',
                  customClass: 'vc-fetch',
                  formx: {
                    actions: [
                      { type: 'validate' },
                      { type: 'set', path: 'page.compare', value: [] },
                      {
                        type: 'request',
                        request: {
                          url: '/api/v2/business/application-hook/quote-engine',
                          method: 'POST',
                          send: 'all',
                          resultPath: 'response',
                          into: 'page.offers',
                          loadingKey: 'page.loading',
                          errorKey: 'page.error',
                          busyLabel: 'Fetching quotes…',
                          error: "We couldn't fetch quotes. Please try again.",
                        },
                      },
                      { type: 'scroll', to: 'results' },
                      { type: 'toast', kind: 'success', message: '{{ page.offers.length }} quotes are ready.' },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
    },

    // ---------------------------------------------------------------- results: generic blocks only
    stack(
      'results',
      { direction: 'column', gap: 'lg' },
      [
        stack('resultsHead', { direction: 'row', justify: 'between', align: 'end', wrap: true, gap: 'md' }, [
          stack('resultsTitles', { direction: 'column', gap: 'xs' }, [
            textB('resultsOver', '{{ page.loading ? "Asking eight insurers…" : "Your quotes" }}', 'overline'),
            textB('resultsTitle', '{{ page.loading ? "Finding the best prices" : page.offers.length + " plans for your " + (data.product === "term" ? "life cover" : data.product) }}', 'title'),
          ]),
          textB('resultsHint', 'Tap plans to compare them side by side (up to three).', 'small'),
        ]),
        {
          type: 'formxRepeater',
          key: 'offers',
          input: false,
          formx: {
            list: {
              items: '{{ page.offers }}',
              key: 'planVal',
              layout: 'grid',
              min: 270,
              gap: 'md',
              selection: { path: 'page.compare' },
              search: { fields: 'planVal, insurer', placeholder: 'Search plans or insurers' },
              sorts: [
                { label: 'Price: low to high', by: 'totalPremium', dir: 'asc' },
                { label: 'Claims settled: high to low', by: 'csr', dir: 'desc' },
                { label: 'Rating: high to low', by: 'rating', dir: 'desc' },
              ],
              filters: [
                { label: 'Rated 4.5+', if: '{{ item.rating >= 4.5 }}' },
                { label: 'Settles 97%+ of claims', if: '{{ item.csr >= 97 }}' },
                { label: 'Under AED 3,000', if: '{{ item.totalPremium < 3000 }}' },
              ],
              loading: '{{ page.loading }}',
              skeletons: 6,
              empty: 'Fill in your details and press Fetch quotes.',
            },
          },
          components: [
            card(
              'offer',
              {
                variant: 'raised',
                padding: 'md',
                title: '{{ item.planVal }}',
                subtitle: '{{ item.insurer }}',
                icon: 'shield',
                tone: 'primary',
                badge: "{{ item.totalPremium === Math.min.apply(null, page.offers.map(function (o) { return o.totalPremium; })) ? 'Lowest price' : '' }}",
                selected: '{{ selected }}',
                onClick: [{ type: 'toggle', path: 'page.compare', value: '{{ item.planVal }}', max: 3 }],
              },
              [
                stack('offerNumbers', { direction: 'row', justify: 'between', align: 'end', gap: 'md' }, [
                  stat('offerPrice', { label: 'Total premium', value: '{{ item.totalPremium }}', format: 'currency', currency: 'AED', hint: 'incl. {{ item.vat }}', size: 'lg' }),
                  stat('offerCsr', { label: 'Claims settled', value: '{{ item.csr }}', suffix: '%', size: 'sm', align: 'end' }),
                ]),
                stack('offerBadges', { direction: 'row', gap: 'xs', wrap: true }, [
                  badge('offerRating', { text: '★ {{ item.rating }}', tone: '{{ item.rating >= 4.5 ? "success" : "neutral" }}' }),
                  badge('offerNetwork', { text: '{{ item.network.toLocaleString() }} garages & clinics', tone: 'info' }),
                  badge('offerPicked', { text: 'In comparison', tone: 'primary', look: 'solid', icon: 'compare' }, '{{ selected }}'),
                ]),
                {
                  type: 'button',
                  key: 'buy',
                  label: 'Buy this plan',
                  input: true,
                  action: 'actions',
                  theme: 'primary',
                  customClass: 'vc-buy',
                  formx: {
                    actions: [
                      {
                        type: 'navigate',
                        target: 'route',
                        url: '/payment-success?ref=PAY-{{ String(item.totalPremium) + index }}&plan={{ encodeURIComponent(item.planVal) }}&insurer={{ encodeURIComponent(item.insurer) }}&amount={{ item.totalPremium }}&name={{ encodeURIComponent(data.name || "") }}',
                      },
                    ],
                  },
                },
              ],
            ),
          ],
        },
        {
          type: 'formxSelectionBar',
          key: 'compareBar',
          input: false,
          formx: { selection: { path: 'page.compare', text: '{{ page.compare.length }} of 3 selected' } },
          components: [
            { type: 'button', key: 'goCompare', label: 'Compare', input: true, action: 'actions', theme: 'light', formx: { actions: [{ type: 'scroll', to: 'comparison' }] }, customConditional: 'show = page.compare && page.compare.length > 1;' },
          ],
        },
        card(
          'comparison',
          { variant: 'outline', padding: 'lg', title: 'Side by side', subtitle: 'The plans you picked, row by row. Switch on “Only differences” to see what really changes.', icon: 'compare' },
          [
            {
              type: 'formxCompare',
              key: 'compareTable',
              input: false,
              formx: {
                compare: {
                  items: '{{ page.offers }}',
                  key: 'planVal',
                  only: '{{ page.compare }}',
                  heading: '{{ item.planVal }}',
                  subheading: '{{ item.insurer }}',
                  rows: [
                    { group: 'Price', label: 'Total premium (incl. VAT)', value: '{{ item.totalPremium }}', format: 'currency', currency: 'AED', best: 'min' },
                    { group: 'Price', label: 'Before VAT', value: '{{ item.grossPremium }}', format: 'currency', currency: 'AED' },
                    { group: 'Insurer', label: 'Claims settled', value: '{{ item.csr + "%" }}', best: 'max' },
                    { group: 'Insurer', label: 'Customer rating', value: '{{ item.rating }}', best: 'max' },
                  ],
                  fromList: { list: 'cover_details_1', label: 'name', value: 'coverValue', group: 'coverType' },
                  differences: true,
                  pick: {
                    label: 'Buy',
                    steps: [{ type: 'navigate', target: 'route', url: '/payment-success?ref=PAY-{{ item.totalPremium }}&plan={{ encodeURIComponent(item.planVal) }}&insurer={{ encodeURIComponent(item.insurer) }}&amount={{ item.totalPremium }}&name={{ encodeURIComponent(data.name || "") }}' }],
                  },
                },
              },
            },
          ],
          '{{ page.compare && page.compare.length > 1 }}',
        ),
      ],
      { showIf: '{{ page.loading || (page.offers && page.offers.length > 0) || !!page.error }}' },
    ),
  ],
};

// ------------------------------------------------------------------ payment status: one generic Status view, polled
const payment = {
  title: 'Payment status',
  name: 'paymentStatus',
  display: 'form',
  formx: {
    theme: THEME,
    css: `.vc-pay { max-width: 640px; margin: 0 auto; }`,
  },
  components: [
    // What the page receives (from the app; the URL in this demo), with defaults for a direct visit.
    { type: 'hidden', key: 'ref', input: true, defaultValue: 'PAY-3412' },
    { type: 'hidden', key: 'plan', input: true, defaultValue: 'Aster Drive Secure' },
    { type: 'hidden', key: 'insurer', input: true, defaultValue: 'Aster General' },
    { type: 'hidden', key: 'amount', input: true, defaultValue: '3412' },
    { type: 'hidden', key: 'name', input: true, defaultValue: 'Priya Raman' },
    // Asks the payment provider every 2 seconds until the payment is settled.
    {
      type: 'formxDataSource',
      key: 'paymentCheck',
      input: false,
      formx: {
        source: {
          request: { url: '/api/v2/payments/{{ data.ref }}', method: 'GET', params: [{ key: 'amount', value: '{{ data.amount }}' }], into: 'page.payment' },
          every: 2,
          until: "{{ page.payment && page.payment.status !== 'pending' }}",
        },
      },
    },
    stack(
      'pay',
      { direction: 'column', gap: 'lg' },
      [
        {
          type: 'formxStatusView',
          key: 'status',
          input: false,
          formx: {
            status: {
              value: '{{ page.payment ? page.payment.status : "pending" }}',
              states: [
                { match: 'paid, success', tone: 'success', icon: 'success', title: 'Payment successful', message: "AED {{ Number(data.amount || 0).toLocaleString('en-US') }} paid to {{ data.insurer }}. Your policy is active from tomorrow." },
                { match: 'pending, processing', tone: 'info', busy: true, title: 'Confirming your payment', message: 'This usually takes a few seconds. Please keep this page open.' },
                { match: 'failed, declined', tone: 'danger', icon: 'failed', title: 'Payment failed', message: 'Your bank declined the payment. Nothing was charged.' },
                { match: 'cancelled', tone: 'neutral', icon: 'cancelled', title: 'Payment cancelled', message: 'You can choose a plan and pay again at any time.' },
                { match: '', tone: 'warning', icon: 'warning', title: 'We could not confirm the payment', message: 'Please check again in a few minutes.' },
              ],
              details: [
                { label: 'Reference', value: '{{ data.ref }}' },
                { label: 'Plan', value: '{{ data.insurer }} · {{ data.plan }}' },
                { label: 'Policy holder', value: '{{ data.name }}' },
                { label: 'Amount', value: "AED {{ Number(data.amount || 0).toLocaleString('en-US') }}" },
                { label: 'Paid with', value: '{{ page.payment && page.payment.method }}' },
              ],
            },
          },
          components: [
            { type: 'button', key: 'printReceipt', label: 'Download receipt', input: true, action: 'custom', theme: 'primary', custom: 'window.print();', customConditional: "show = page.payment && page.payment.status === 'paid';" },
            { type: 'button', key: 'tryAgain', label: 'Choose a plan again', input: true, action: 'actions', theme: 'primary', formx: { actions: [{ type: 'navigate', url: '/quote', target: 'route' }] }, customConditional: "show = page.payment && (page.payment.status === 'failed' || page.payment.status === 'cancelled');" },
          ],
        },
        block('formxSteps', 'journey', {
          steps: {
            steps: [{ key: 'quote', label: 'Quote' }, { key: 'pay', label: 'Payment' }, { key: 'policy', label: 'Policy issued' }],
            current: "{{ page.payment && page.payment.status === 'paid' ? 'policy' : 'pay' }}",
            failed: "{{ page.payment && (page.payment.status === 'failed' || page.payment.status === 'cancelled') }}",
            done: "{{ page.payment && page.payment.status === 'paid' }}",
          },
        }),
        stack(
          'next',
          { direction: 'column', gap: 'sm' },
          [
            textB('nextTitle', 'What happens next', 'heading'),
            card('next1', { variant: 'outline', icon: 'doc', title: 'Your policy document is on its way', subtitle: 'It reaches your email within ten minutes. Keep it for claims and renewals.' }, []),
            card('next2', { variant: 'outline', icon: 'family', title: 'Add a nominee', subtitle: 'It takes a minute and makes claims faster for your family.' }, []),
            card('next3', { variant: 'outline', icon: 'clock', title: 'Renewal reminder set', subtitle: 'We will remind you 30 days before the policy ends.' }, []),
          ],
          { showIf: "{{ page.payment && page.payment.status === 'paid' }}" },
        ),
      ],
      {},
    ),
  ].map((c) => (c.key === 'pay' ? { ...c, customClass: 'vc-pay' } : c)),
};

fs.writeFileSync(path.join(out, 'quote.json'), JSON.stringify(quote, null, 2) + '\n');
fs.writeFileSync(path.join(out, 'payment-success.json'), JSON.stringify(payment, null, 2) + '\n');

// ------------------------------------------------------------------ tables: list cells, questionnaires, nested rows, a tree
const question = (key) => [
  { type: 'htmlelement', key: `${key}Q`, label: 'Question', input: false, tag: 'span', content: '{{ row.question }}' },
  { type: 'dynamicField', key: 'answer', label: 'Answer', input: true, validate: { required: true }, formx: { dynamic: { type: '{{ row.answerType }}', options: '{{ row.options }}' } } },
];
const answered = (key) => `{{ (row.${key} || []).filter(function (a) { return a.answer !== null && a.answer !== undefined && a.answer !== ''; }).length }} of {{ (row.${key} || []).length }} answered`;
const qs = (list) => list.map(([question, answerType, options]) => ({ question, answerType, ...(options ? { options } : {}), answer: null }));
const kycQs = () => qs([['Nationality', 'select', ['UAE', 'India', 'Pakistan', 'Philippines', 'United Kingdom', 'Other']], ['Are you a politically exposed person?', 'yesno'], ['Annual income (AED)', 'number'], ['Source of funds', 'multi', ['Salary', 'Business', 'Investments', 'Inheritance']]]);
const healthQs = () => qs([['Do you smoke?', 'yesno'], ['Height (cm)', 'number'], ['Any surgery in the last 5 years? Tell us more.', 'textarea'], ['Last medical check-up', 'date']]);
const tables = {
  title: 'Tables',
  name: 'tables',
  display: 'form',
  formx: { theme: THEME },
  components: [
    stack('tablesIntro', { direction: 'column', gap: 'xs' }, [
      textB('tablesOver', 'Tables', 'overline'),
      textB('tablesTitle', 'Lists in cells, questionnaires, nested rows, trees and cascading dropdowns', 'title'),
      textB('tablesLead', 'Everything here is form JSON: a Data Grid whose KYC and Health columns each hold a list of questions (answer types come from the data), documents under each row, and a tree of accounts with totals.', 'small'),
    ]),
    {
      type: 'datagrid',
      key: 'applicants',
      label: 'Applicants',
      input: true,
      formx: { features: { add: { enabled: true, options: { label: 'Add applicant' } } } },
      defaultValue: [
        { name: 'Aisha Rahman', relation: 'Self', kyc: kycQs(), health: healthQs(), documents: [{ title: 'Passport', status: 'Verified' }, { title: 'Emirates ID', status: 'Pending' }] },
        { name: 'Omar Rahman', relation: 'Spouse', kyc: kycQs(), health: healthQs(), documents: [{ title: 'Passport', status: 'Pending' }] },
      ],
      components: [
        { type: 'textfield', key: 'name', label: 'Name', input: true, validate: { required: true } },
        sel('relation', 'Relation', [['Self', 'Self'], ['Spouse', 'Spouse'], ['Child', 'Child'], ['Parent', 'Parent']]),
        { type: 'formxList', key: 'kyc', label: 'KYC', input: true, formx: { list: { summary: answered('kyc') }, features: { add: { enabled: false }, remove: { enabled: false } } }, components: question('kyc') },
        { type: 'formxList', key: 'health', label: 'Health', input: true, formx: { list: { summary: answered('health') }, features: { add: { enabled: false }, remove: { enabled: false } } }, components: question('health') },
        {
          type: 'datagrid',
          key: 'documents',
          label: 'Documents',
          input: true,
          formx: { detail: true },
          components: [
            { type: 'textfield', key: 'title', label: 'Document', input: true },
            { type: 'dynamicField', key: 'status', label: 'Status', input: true, formx: { dynamic: { type: 'select', options: 'Pending, Verified, Rejected' } } },
            { type: 'textarea', key: 'note', label: 'Note', input: true, rows: 1 },
          ],
        },
      ],
    },
    stack('treeRow', { direction: 'row', gap: 'lg', align: 'start', stackBelow: 900 }, [
      {
        type: 'formxTreeGrid',
        key: 'accounts',
        label: 'Accounts',
        input: false,
        formx: {
          tree: {
            items: '{{ data.accounts }}',
            idKey: 'id',
            openLevels: 1,
            selection: { path: 'page.account' },
            columns: [
              { label: 'Account', value: 'name' },
              { label: 'Budget', value: 'budget', format: 'currency', currency: 'AED', align: 'end', rollup: 'sum' },
              { label: 'Spent', value: 'spent', format: 'currency', currency: 'AED', align: 'end', rollup: 'sum' },
              { label: 'Used', value: "{{ item.budget ? Math.round(item.spent / item.budget * 100) + '%' : '' }}", align: 'end' },
            ],
          },
        },
      },
      card('accountCard', { variant: 'tinted', tone: 'primary', icon: 'doc', title: 'Selected account', subtitle: '{{ page.account ? page.account : "Click a row in the tree" }}' }, [
        textB('accountHint', 'Rows can run steps when clicked, e.g. open a record or load its details into screen state.', 'small'),
      ]),
    ]),
    { type: 'hidden', key: 'accounts', input: true, defaultValue: accountsTree() },
    // Cascading dropdowns: three separate selects, each depending on the one before.
    stack('cascadeIntro', { direction: 'column', gap: 'xs' }, [
      textB('cascadeTitle', 'Cascading dropdowns', 'heading'),
      textB('cascadeLead', 'Country and state are fixed lists (each state names its country); the city list comes from an API that receives the state. Each waits for the one above and is cleared when it changes. The same chain works in every row of a table.', 'small'),
    ]),
    { type: 'columns', key: 'addressCols', input: false, columns: [
      { width: 4, components: [cascadeCountry('country')] },
      { width: 4, components: [cascadeState('state', 'country')] },
      { width: 4, components: [cascadeCity('city', 'state')] },
    ] },
    {
      type: 'datagrid',
      key: 'branches',
      label: 'Branches',
      input: true,
      defaultValue: [{ branch: 'Head office', country: 'AE', state: 'DXB', city: 'dxb-marina' }, { branch: 'Delivery centre', country: 'IN' }],
      components: [{ type: 'textfield', key: 'branch', label: 'Branch', input: true }, cascadeCountry('country'), cascadeState('state', 'country'), cascadeCity('city', 'state')],
    },
  ],
};
function cascadeCountry(key) {
  return { type: 'select', key, label: 'Country', input: true, placeholder: 'Choose a country', data: { values: [{ label: 'United Arab Emirates', value: 'AE' }, { label: 'India', value: 'IN' }] } };
}
function cascadeState(key, parent) {
  const st = (label, value, country) => ({ label, value, parent: country });
  return {
    type: 'select', key, label: 'State / emirate', input: true, placeholder: 'Choose a state',
    data: { values: [st('Dubai', 'DXB', 'AE'), st('Abu Dhabi', 'AUH', 'AE'), st('Sharjah', 'SHJ', 'AE'), st('Tamil Nadu', 'TN', 'IN'), st('Karnataka', 'KA', 'IN'), st('Maharashtra', 'MH', 'IN')] },
    formx: { cascade: { dependsOn: [{ field: parent }] } },
  };
}
function cascadeCity(key, parent) {
  return {
    type: 'select', key, label: 'City', input: true, placeholder: 'Choose a city', dataSrc: 'url', disableLimit: true,
    data: { url: '/api/v2/cities' }, valueProperty: 'id', template: '<span>{{ item.name }}</span>',
    formx: { cascade: { dependsOn: [{ field: parent }] } },
  };
}
function accountsTree() {
  const leaf = (id, name, budget, spent) => ({ id, name, budget, spent });
  return [
    { id: 'OPS', name: 'Operations', children: [
      { id: 'OPS-IT', name: 'IT', children: [leaf('OPS-IT-1', 'Cloud hosting', 48000, 41250), leaf('OPS-IT-2', 'Laptops', 36000, 38900), leaf('OPS-IT-3', 'Licences', 22000, 9800)] },
      { id: 'OPS-FAC', name: 'Facilities', children: [leaf('OPS-FAC-1', 'Rent', 120000, 120000), leaf('OPS-FAC-2', 'Utilities', 18000, 11420)] },
    ] },
    { id: 'MKT', name: 'Marketing', children: [leaf('MKT-1', 'Campaigns', 60000, 27300), leaf('MKT-2', 'Events', 25000, 25600), leaf('MKT-3', 'Content', 15000, 6100)] },
    { id: 'PPL', name: 'People', children: [
      { id: 'PPL-HR', name: 'Hiring', children: [leaf('PPL-HR-1', 'Recruiters', 30000, 12000), leaf('PPL-HR-2', 'Job boards', 8000, 7400)] },
      leaf('PPL-2', 'Training', 20000, 4300),
    ] },
  ];
}
fs.writeFileSync(path.join(out, 'tables.json'), JSON.stringify(tables, null, 2) + '\n');
console.log('wrote', fs.statSync(path.join(out, 'quote.json')).size, fs.statSync(path.join(out, 'payment-success.json')).size, 'bytes');
