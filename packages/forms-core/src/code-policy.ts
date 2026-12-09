/**
 * Code blocks (spec 15.3 and 15.9): what a block is, its hash, and whether it may run.
 *
 * A block is stored with its source and, for JSX, the code the builder compiled at save time.
 * The hash covers everything that decides what runs (markup, styles, compiled code, the data it
 * may read and write, the events it may send, its sandbox). Outside preview a block runs only
 * when an approver approved exactly that hash (Q12: approvers are org admins).
 */
import type { ComponentSchema } from './types.js';

export type CodeSandbox = 'iframe' | 'trusted';

export interface CodeApproval {
  status: 'draft' | 'approved';
  /** Who approved (the builder's permissions.user). */
  by?: string;
  /** The hash that was approved. */
  hash?: string;
  /** ISO date of the approval. */
  at?: string;
}

/** The code settings of a formxCode / formxReact component (Form.io-style top-level keys). */
export interface CodeBlockSchema extends ComponentSchema {
  type: 'formxCode' | 'formxReact';
  /** formxCode: HTML ({{ }} templates, sanitised). */
  html?: string;
  /** Scoped to the block. */
  css?: string;
  /** formxCode: JavaScript with mount(el, ctx) (a plain function, or exported), which may return a cleanup function. */
  js?: string;
  /** formxReact: JSX / TSX with a default export component. */
  source?: string;
  /** Values passed to the block: { "amount": { "bind": "data.amount" }, "title": "{{ data.name }}" }. */
  props?: Record<string, unknown>;
  /** Data the block may read ("data.amount", "page.payment"). Nothing else reaches it. */
  reads?: string[];
  /** Data the block may write with ctx.setValue. Other writes are refused and logged. */
  writes?: string[];
  /** Events the block may send with ctx.emit. */
  emits?: string[];
  /** Modules a formxReact block imports (from the host's allowlist). */
  imports?: string[];
  sandbox?: CodeSandbox;
  /** What the builder compiled at save (formxReact). */
  compiled?: { js: string; hash: string; compiler: string };
  approval?: CodeApproval;
}

export interface CodeOptions {
  /** Run code blocks at all. Off unless the app turns it on. */
  enabled?: boolean;
  /** Preview (the builder): unapproved code runs, marked as a preview. */
  preview?: boolean;
  /** Allows sandbox "trusted" (same page, no isolation). Org admins' forms only. */
  trusted?: boolean;
  /** Script with React for formxReact blocks in the iframe (@formx/forms-pages/sandbox-runtime.js, served by the app). */
  runtimeUrl?: string;
  /** How long a block may take to start, in ms (default 5000). */
  startTimeoutMs?: number;
  /** Most data writes, events and calls a block may make per second (default 30). */
  rateLimit?: number;
}

/** Plain literals only at module level: unused, this module adds nothing to a bundle. */
export const CODE_TYPES: readonly string[] = ['formxCode', 'formxReact'];

/** The parts of a block that decide what runs, in a fixed order. */
export function codeFingerprint(c: CodeBlockSchema): string {
  return JSON.stringify([
    c.type,
    c.html ?? '',
    c.css ?? '',
    runnableJs(c),
    c.props ?? {},
    [...(c.reads ?? [])].sort(),
    [...(c.writes ?? [])].sort(),
    [...(c.emits ?? [])].sort(),
    [...(c.imports ?? [])].sort(),
    c.sandbox ?? 'iframe',
  ]);
}

/** The code that runs: what the builder compiled, or a formxCode block's plain script. */
export function runnableJs(c: CodeBlockSchema): string {
  return c.compiled?.js ?? (c.type === 'formxCode' ? (c.js ?? '') : '');
}

/** "sha256-<base64>" of the block's fingerprint. */
export function codeHash(c: CodeBlockSchema): string {
  const digest = sha256(new TextEncoder().encode(codeFingerprint(c)));
  let bin = '';
  for (const b of digest) bin += String.fromCharCode(b);
  return `sha256-${btoa(bin)}`;
}

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/**
 * SHA-256 (FIPS 180-4) in plain code: the hash must be the same in the builder, on the server and
 * on any page, and Web Crypto is missing outside secure contexts (plain http).
 */
export function sha256(data: Uint8Array): Uint8Array {
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const bitLen = data.length * 8;
  const padded = new Uint8Array(((data.length + 9 + 63) >> 6) << 6);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000));
  view.setUint32(padded.length - 4, bitLen >>> 0);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15]!;
      const b = w[i - 2]!;
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h as unknown as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0]! + a) >>> 0;
    h[1] = (h[1]! + b) >>> 0;
    h[2] = (h[2]! + c) >>> 0;
    h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0;
    h[5] = (h[5]! + f) >>> 0;
    h[6] = (h[6]! + g) >>> 0;
    h[7] = (h[7]! + hh) >>> 0;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) ov.setUint32(i * 4, h[i]!);
  return out;
}

export type CodeVerdict = { run: true; preview: boolean } | { run: false; reason: string };

/** Whether a block may run here (hash already computed). */
export function codeVerdict(c: CodeBlockSchema, hash: string, options: CodeOptions | undefined): CodeVerdict {
  if (!options?.enabled) return { run: false, reason: 'Code blocks are turned off in this app.' };
  if ((c.sandbox ?? 'iframe') === 'trusted' && !options.trusted) return { run: false, reason: 'This block asks to run outside the sandbox, which this app does not allow.' };
  if (c.type === 'formxReact' && !c.compiled?.js) return { run: false, reason: 'This block has not been compiled. Open it in the builder and save it.' };
  const approved = c.approval?.status === 'approved' && c.approval.hash === hash;
  if (approved) return { run: true, preview: false };
  if (options.preview) return { run: true, preview: true };
  return { run: false, reason: c.approval?.status === 'approved' ? 'This block changed after it was approved; it needs approval again.' : 'This block is waiting for approval.' };
}

/** Whether a path is inside one of the allowed paths ("data.a" allows "data.a.b"). */
export function pathAllowed(path: string, allowed: readonly string[] | undefined): boolean {
  const p = normalizeCodePath(path);
  return (allowed ?? []).some((a) => {
    const x = normalizeCodePath(a);
    return p === x || p.startsWith(`${x}.`) || p.startsWith(`${x}[`);
  });
}

/** "amount" and "data.amount" are the same path; "page.x" stays as it is. */
export function normalizeCodePath(path: string): string {
  const p = path.trim();
  return p.startsWith('data.') || p.startsWith('page.') || p === 'page' ? p : `data.${p}`;
}
