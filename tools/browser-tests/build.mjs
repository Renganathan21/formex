// Bundles src/page.tsx for the browser tests (Playwright globalSetup, or `node build.mjs`).
import { build } from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export default async function bundle() {
  await build({
    entryPoints: [join(here, 'src/page.tsx')],
    outfile: join(here, '.out/page.js'),
    bundle: true,
    format: 'esm',
    splitting: false,
    jsx: 'automatic',
    minify: true,
    sourcemap: 'inline',
    logLevel: 'error',
    define: { 'process.env.NODE_ENV': '"production"' },
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await bundle();
