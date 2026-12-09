import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { version } from 'react';
import { version as domVersion } from 'react-dom';
import { expect, it } from 'vitest';
import { IS_REACT_19 } from '../src/react-compat.js';

// `FORMX_REACT=18` (React 18.3) or `FORMX_REACT_DIR=<folder>` (react@next, canary…) switch the
// React every test runs on; this one checks the switch worked.
it('runs on the React version asked for', () => {
  const dir = process.env.FORMX_REACT_DIR;
  const expected = dir
    ? (JSON.parse(readFileSync(join(dir, 'node_modules/react/package.json'), 'utf8')) as { version: string }).version
    : process.env.FORMX_REACT === '18'
      ? '18.'
      : '19.';
  expect(version.startsWith(expected)).toBe(true);
  expect(domVersion).toBe(version);
  expect(IS_REACT_19).toBe(!version.startsWith('18.'));
});
