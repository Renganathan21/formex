import { defineConfig } from 'tsup';
// @ts-expect-error plain JavaScript build helper
import { minifyCssPlugin } from '../../tools/build/minify-css.mjs';

export default defineConfig([
  {
    entry: ['src/index.ts'],
    format: ['esm'],
    dts: true,
    sourcemap: true,
    clean: true,
    esbuildPlugins: [minifyCssPlugin],
    external: ['react', 'react-dom'],
    // Spec section 7, rule 7: every form view and builder entry file starts with "use client".
    banner: { js: '"use client";' },
  },
  {
    // The sandbox runtime for formxReact blocks: one self-contained script (React included) that
    // the app serves and the block's frame loads. Never imported by the app's own bundle.
    entry: { 'sandbox-runtime': 'src/sandbox-runtime.ts' },
    format: ['iife'],
    outExtension: () => ({ js: '.js' }),
    platform: 'browser',
    minify: true,
    noExternal: ['react', 'react-dom'],
    env: { NODE_ENV: 'production' },
    clean: false,
  },
]);
