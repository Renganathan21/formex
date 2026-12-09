// Runs a package's tests on another React than the installed 19:
//   FORMX_REACT=18 vitest run              React 18.3 from this folder
//   FORMX_REACT_DIR=<folder> vitest run    the React installed in <folder> (react@next, canary…)
// Every import of react / react-dom goes there: ES modules through Vite's alias (libraries are
// inlined so they go through it too), require() through redirect.cjs.
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('./', import.meta.url)).replace(/\\/g, '/');
// realpath: Vite cannot serve Windows short paths (C:\Users\NAME~1\…).
const custom = process.env.FORMX_REACT_DIR ? realpathSync.native(resolve(process.env.FORMX_REACT_DIR)).replace(/\\/g, '/') + '/' : null;

export const onReact18 = process.env.FORMX_REACT === '18';
const root = custom ?? (onReact18 ? here : null);

export function react18Config() {
  if (!root) return { alias: [], inline: [], setupFiles: [] };
  return {
    alias: [
      { find: /^react-dom(\/.*)?$/, replacement: `${root}node_modules/react-dom$1` },
      { find: /^react(\/.*)?$/, replacement: `${root}node_modules/react$1` },
    ],
    inline: true,
    setupFiles: [`${here}redirect.cjs`],
  };
}
