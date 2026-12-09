/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS setup file */
// Test setup for FORMX_REACT=18 (or FORMX_REACT_DIR): CommonJS libraries (Testing Library,
// use-sync-external-store…) load React with require(), which Vite's alias does not see. Send
// those to the same React.
const Module = require('node:module');
const path = require('node:path');
const fs = require('node:fs');

const dir = process.env.FORMX_REACT_DIR ? path.join(fs.realpathSync.native(path.resolve(process.env.FORMX_REACT_DIR)), 'node_modules') : path.join(__dirname, 'node_modules');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  const m = /^(react|react-dom)(\/.*)?$/.exec(request);
  return resolve.call(this, m ? path.join(dir, m[1], m[2] ?? '') : request, ...rest);
};
