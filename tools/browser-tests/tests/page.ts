import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test as base, type Page } from '@playwright/test';

const here = dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'http://formx.test';
const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FormX browser tests</title>
<style>body{margin:0;font-family:system-ui,sans-serif;background:#fff}main{padding:24px}</style></head>
<body><main><h1 style="position:absolute;left:-9999px">FormX</h1><div id="root"></div></main><script type="module" src="/page.js"></script></body></html>`;

/** Opens the test page (served from a routed origin, so nothing listens on a port). */
export async function openFormX(page: Page): Promise<void> {
  const js = readFileSync(join(here, '../.out/page.js'));
  // The sandbox runtime for React code blocks, as an app would serve it.
  const runtime = readFileSync(join(here, '../../../packages/forms-pages/dist/sandbox-runtime.js'));
  await page.route(`${ORIGIN}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/page.js') return route.fulfill({ contentType: 'text/javascript', body: js });
    if (path === '/sandbox-runtime.js') return route.fulfill({ contentType: 'text/javascript', body: runtime, headers: { 'Access-Control-Allow-Origin': '*' } });
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: HTML });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(`${ORIGIN}/`);
  await page.waitForSelector('body[data-ready="true"]');
}

export const test = base.extend<{ formx: Page }>({
  formx: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openFormX(page);
    await use(page);
    if (errors.length) throw new Error(`Errors in the page:\n${errors.join('\n')}`);
  },
});

export { expect } from '@playwright/test';
