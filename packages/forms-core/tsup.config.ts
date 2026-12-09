import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/grid.ts', 'src/code.ts'],
  format: ['esm'],
  dts: true,
  sourcemap: true,
  clean: true,
});
