import { defineConfig } from 'tsup';
// @ts-expect-error plain JavaScript build helper
import { minifyCssPlugin } from '../../tools/build/minify-css.mjs';

export default defineConfig({
  entry: ['src/index.ts', 'src/editor.ts', 'src/testing.tsx', 'src/headless.ts'],
  format: ['esm'],
  dts: true,
  sourcemap: true,
  clean: true,
  esbuildPlugins: [minifyCssPlugin],
  external: ['react', 'react-dom'],
  // Spec section 7, rule 7: every form view and builder entry file starts with "use client".
  banner: { js: '"use client";' },
});
