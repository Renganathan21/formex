/**
 * Bundle-size check (Phase 0.5). Bundles what an app actually imports, minified as a production
 * build would, and reports raw / gzip / brotli sizes with the largest contributors.
 *
 *   node tools/size/size.mjs            report, fail if a budget is exceeded
 *   node tools/size/size.mjs --json     machine-readable report
 *
 * Budgets live in tools/size/budgets.json (gzip bytes) and cover what loads up front: the entry
 * and every chunk it imports statically. Chunks loaded later (import(), e.g. the Pick List search
 * dialog) are reported on their own line. Packages must be built first (tsup).
 */
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const budgets = JSON.parse(readFileSync(join(root, 'tools/size/budgets.json'), 'utf8'));

/** Entry points: what a consuming app writes. React itself is excluded (the app has it). */
const scenarios = {
  'engine only (@formx/forms-core)': `import { createFormEngine } from '@formx/forms-core'; console.log(createFormEngine);`,
  'form view (<Form>)': `import { Form } from '@formx/forms-react'; console.log(Form);`,
  'form view + Data Sheet': `import { Form } from '@formx/forms-react'; import { dataSheetComponent } from '@formx/forms-grid'; console.log(Form, dataSheetComponent);`,
  'builder (<FormBuilder>)': `import { FormBuilder } from '@formx/forms-builder'; console.log(FormBuilder);`,
};

const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
const results = [];
for (const [name, contents] of Object.entries(scenarios)) {
  const out = await build({
    stdin: { contents, resolveDir: join(root, 'packages/forms-builder'), loader: 'ts' },
    bundle: true,
    minify: true,
    format: 'esm',
    write: false,
    metafile: true,
    splitting: true,
    outdir: join(root, '.size-out'),
    entryNames: 'entry',
    platform: 'browser',
    define: { 'process.env.NODE_ENV': '"production"' },
    external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
    logLevel: 'silent',
  });
  const outputs = out.metafile.outputs;
  const keyOf = (file) => relative(process.cwd(), file).split(sep).join('/');
  const codeOf = new Map(out.outputFiles.map((f) => [keyOf(f.path), f.contents]));
  // Up front: the entry and its static imports, transitively. The rest loads on demand.
  const initial = new Set();
  const walk = (k) => {
    if (initial.has(k) || !outputs[k]) return;
    initial.add(k);
    for (const im of outputs[k].imports) if (im.kind === 'import-statement' && !im.external) walk(im.path);
  };
  // The stdin entry (named entry.js); import() targets are entry points too.
  walk(Object.keys(outputs).find((k) => k.endsWith('/entry.js')));
  const gz = (keys) => keys.reduce((n, k) => n + gzipSync(codeOf.get(k), { level: 9 }).length, 0);
  const lazyKeys = Object.keys(outputs).filter((k) => !initial.has(k) && k.endsWith('.js'));
  const code = Buffer.concat([...initial].map((k) => codeOf.get(k)));
  // Largest inputs, grouped by package (node_modules/<pkg> or packages/<pkg>).
  const byPkg = new Map();
  for (const [file, info] of [...initial].flatMap((k) => Object.entries(outputs[k].inputs))) {
    const m = file.match(/node_modules[\\/](?:\.pnpm[\\/][^\\/]+[\\/]node_modules[\\/])?((?:@[^\\/]+[\\/])?[^\\/]+)/) ?? file.match(/packages[\\/]([^\\/]+)/);
    const key = m ? m[1].replace('\\', '/') : relative(root, file);
    byPkg.set(key, (byPkg.get(key) ?? 0) + info.bytesInOutput);
  }
  const top = [...byPkg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const gzip = gz([...initial]);
  const lazy = lazyKeys.length ? { files: lazyKeys.length, raw: lazyKeys.reduce((n, k) => n + codeOf.get(k).length, 0), gzip: gz(lazyKeys) } : null;
  results.push({ name, raw: code.length, gzip, brotli: brotliCompressSync(code).length, budget: budgets[name] ?? null, top, lazy });
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(results, null, 2));
} else {
  for (const r of results) {
    const over = r.budget !== null && r.gzip > r.budget;
    console.log(`${over ? 'OVER' : 'ok  '}  ${r.name.padEnd(36)} ${kb(r.raw).padStart(10)} min  ${kb(r.gzip).padStart(9)} gzip  ${kb(r.brotli).padStart(9)} br${r.budget !== null ? `   budget ${kb(r.budget)}` : ''}`);
    console.log(`      ${r.top.map(([k, v]) => `${k} ${kb(v)}`).join(' · ')}`);
    if (r.lazy) console.log(`      + loaded on demand: ${r.lazy.files} chunk(s), ${kb(r.lazy.raw)} min, ${kb(r.lazy.gzip)} gzip`);
  }
}
const failed = results.filter((r) => r.budget !== null && r.gzip > r.budget);
if (failed.length) {
  console.error(`\n${failed.length} bundle(s) over budget.`);
  process.exit(1);
}
