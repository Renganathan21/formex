import AxeBuilder from '@axe-core/playwright';
import { expect, openFormX, test } from './page.js';

/**
 * Phase 2 gate: "visual snapshot tests per component" and "axe accessibility checks pass".
 * Every type in the registry (built-ins, Data Sheet, Pages blocks, host application customs) is
 * rendered on its own with the builder's palette defaults, in create mode and in view mode.
 */
// One test walks every component; give it room.
test.describe.configure({ timeout: 300_000 });

let types: string[] = [];
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await openFormX(page);
  types = await page.evaluate(() => window.formx.types());
  await page.close();
});

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/** Rules about the whole page, not the component inside it. */
const PAGE_RULES = ['region', 'landmark-one-main', 'page-has-heading-one'];

test('the axe check does see the form (an image without alt text fails)', async ({ formx }) => {
  await formx.evaluate(() => window.formx.render({ components: [{ type: 'htmlelement', key: 'pic', input: false, tag: 'div', content: '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">' }] }));
  const result = await new AxeBuilder({ page: formx }).include('#root').withTags(WCAG).disableRules(PAGE_RULES).analyze();
  expect(result.violations.map((v) => v.id)).toContain('image-alt');
  expect(result.passes.length).toBeGreaterThan(0);
});

for (const mode of ['create', 'view'] as const) {
  test(`every component passes axe (WCAG 2.1 A/AA) in ${mode} mode`, async ({ formx }) => {
    expect(types.length).toBeGreaterThan(40);
    const failures: string[] = [];
    let checked = 0;
    const empty: string[] = [];
    for (const type of types) {
      await formx.evaluate(
        ([t, readOnly]) => window.formx.render({ components: [window.formx.sample(t)] }, window.formx.sampleData(t), { readOnly }),
        [type, mode === 'view'] as const,
      );
      const result = await new AxeBuilder({ page: formx }).include('#root').withTags(WCAG).disableRules(PAGE_RULES).analyze();
      if (result.passes.length || (await formx.evaluate(([t]) => window.formx.noUi(t), [type] as const))) checked++;
      else empty.push(type);
      for (const v of result.violations) {
        failures.push(`${type}: ${v.id} (${v.impact}) ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
      }
    }
    expect(failures).toEqual([]);
    // Every component gave axe something to check (an empty #root would pass trivially).
    expect(empty, `rendered nothing to check: ${empty.join(', ')}`).toEqual([]);
    expect(checked).toBe(types.length);
  });
}

test('every component looks as recorded', async ({ formx }) => {
  const problems: string[] = [];
  for (const type of types) {
    if (await formx.evaluate(([t]) => window.formx.noUi(t), [type] as const)) continue;
    await formx.evaluate(([t]) => window.formx.render({ components: [window.formx.sample(t)] }, window.formx.sampleData(t)), [type] as const);
    // Soft: one changed component does not hide the others.
    await expect
      .soft(formx.locator('#root'), `${type} looks as recorded`)
      // Native date and time inputs are drawn in the OS's regional format, so they are masked.
      .toHaveScreenshot(`component-${type}.png`, { mask: [formx.locator('input[type=date], input[type=datetime-local], input[type=time], input[type=month]')] })
      .catch((e: Error) => problems.push(`${type}: ${e.message.split('\n')[0]}`));
  }
  expect(problems).toEqual([]);
});
