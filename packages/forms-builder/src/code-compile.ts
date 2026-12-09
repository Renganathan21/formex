/**
 * Compiling code blocks at save (spec 15.3): JSX / TSX / ES modules → plain JavaScript with
 * require() of allowlisted modules, never at run time in production. Then the block is hashed;
 * a block whose hash changed goes back to draft and needs approval again. Loaded on demand (the
 * compiler only ships with the builder's code editor).
 */
import { transform } from 'sucrase';
import type { CodeBlockSchema } from '@formx/forms-core';
import { codeHash } from '@formx/forms-core/code';

/** Modules a block may import (the sandbox runtime provides exactly these). */
export const ALLOWED_IMPORTS = ['react', 'react/jsx-runtime', 'react-dom/client', 'motion'];
export const COMPILER = 'sucrase@3.35.1';

export interface Prepared {
  block: CodeBlockSchema;
  hash: string;
}

/** Compiles (when needed), lists the imports, hashes, and resets a stale approval. */
export async function prepareCodeBlock(c: CodeBlockSchema): Promise<Prepared> {
  let next: CodeBlockSchema = { ...c };
  const source = c.type === 'formxReact' ? (c.source ?? '') : (c.js ?? '');
  const isModule = c.type === 'formxReact' || /^\s*(import|export)\s/m.test(source);
  if (isModule && source.trim()) {
    let js: string;
    try {
      js = transform(source, {
        transforms: c.type === 'formxReact' ? ['jsx', 'typescript', 'imports'] : ['typescript', 'imports'],
        jsxRuntime: 'automatic',
        production: true,
        filePath: c.type === 'formxReact' ? 'block.tsx' : 'block.ts',
      }).code;
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : String(err), { cause: err });
    }
    syntaxCheck(js);
    const imports = [...new Set([...js.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]!))];
    const bad = imports.filter((m) => !ALLOWED_IMPORTS.includes(m));
    if (bad.length) throw new Error(`Not allowed in a code block: import from ${bad.map((b) => `"${b}"`).join(', ')}. Allowed: ${ALLOWED_IMPORTS.join(', ')}.`);
    next = { ...next, imports, compiled: { js, hash: '', compiler: COMPILER } };
  } else {
    const { compiled: _old, ...rest } = next;
    next = rest as CodeBlockSchema;
  }
  const hash = codeHash(next);
  if (next.compiled) next = { ...next, compiled: { ...next.compiled, hash } };
  // Edits create a new hash in draft (spec 15.9).
  if (next.approval?.status === 'approved' && next.approval.hash !== hash) next = { ...next, approval: { status: 'draft' } };
  if (!next.approval) next = { ...next, approval: { status: 'draft' } };
  return { block: next, hash };
}

/**
 * Sucrase only transforms; it does not check syntax. Building a Function parses the code without
 * running it. Where the builder page's CSP forbids that, the check is skipped (the block's frame
 * reports the error when it runs).
 */
function syntaxCheck(js: string): void {
  try {
    new Function('module', 'exports', 'require', js);
  } catch (err) {
    if (err instanceof SyntaxError) throw new Error(err.message, { cause: err });
  }
}

/** Marks the block approved for exactly its current hash (approvers only: the builder checks). */
export async function approveCodeBlock(c: CodeBlockSchema, by: string): Promise<CodeBlockSchema> {
  const { block, hash } = await prepareCodeBlock(c);
  return { ...block, approval: { status: 'approved', by, hash, at: new Date().toISOString() } };
}
