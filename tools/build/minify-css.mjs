/**
 * tsup / esbuild plugin: minifies the CSS inside `*styles.ts` modules at build time. The source
 * keeps readable, commented CSS in template literals; the published bundle ships it minified.
 * Only plain template literals (no ${…}) are touched.
 */
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';

const LITERAL = /`([^`$\\]*(?:\\.[^`$\\]*)*)`/g;

export const minifyCssPlugin = {
  name: 'formx-minify-css',
  setup(build) {
    build.onLoad({ filter: /styles\.ts$/ }, async (args) => {
      const source = await readFile(args.path, 'utf8');
      const parts = [];
      let last = 0;
      for (const m of source.matchAll(LITERAL)) {
        // CSS literals only: they have rules (selector { … }).
        if (!/[{}]/.test(m[1])) continue;
        // The literal's value (escapes decoded); it has no ${…}, so evaluating it runs nothing.
        const css = new Function(`return \`${m[1]}\`;`)();
        const { code } = await transform(css, { loader: 'css', minify: true, logLevel: 'silent' });
        const literal = code.trim().replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
        parts.push(source.slice(last, m.index), '`', literal, '`');
        last = m.index + m[0].length;
      }
      parts.push(source.slice(last));
      return { contents: parts.join(''), loader: 'ts' };
    });
  },
};
