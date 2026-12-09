import { describe, expect, it } from 'vitest';
import { extractStyles, scopeCss } from '../src/css-scope.js';

const S = '.formx-scope-f1';
const run = (css: string) => scopeCss(css, { scope: S, id: 'f1' });
const flat = (css: string) => run(css).css.replace(/\s+/g, ' ').trim();

describe('scopeCss', () => {
  it('prefixes every selector in a list, keeps declarations as written', () => {
    expect(flat('.panel-first h3, .btn:hover { color: red; }')).toBe(`${S} .panel-first h3, ${S} .btn:hover { color: red; }`);
    expect(flat('input[type="text"] , a[href*=","] { x: 1 }')).toBe(`${S} input[type="text"], ${S} a[href*=","] { x: 1 }`);
  });

  it('html, body, :root and the form class mean the form itself', () => {
    expect(flat('body { font-size: 13px }')).toBe(`${S} { font-size: 13px }`);
    expect(flat('html body .x { a: b }')).toBe(`${S} .x { a: b }`);
    expect(flat(':root { --v-color-primary: #c00 }')).toBe(`${S} { --v-color-primary: #c00 }`);
    expect(flat('.formio-form .card, .formio-form.dark > .x, body.rtl p { a: b }')).toBe(`${S} .card, ${S}.dark > .x, ${S}.rtl p { a: b }`);
    expect(flat('& .x { a: b }')).toBe(`${S} .x { a: b }`);
    // A class that merely starts with "body" is an ordinary class.
    expect(flat('.bodyText, bodyish { a: b }')).toBe(`${S} .bodyText, ${S} bodyish { a: b }`);
  });

  it('scopes inside @media / @supports, renames keyframes and their uses, keeps @font-face', () => {
    const out = flat('@media (max-width: 600px) { .a { b: c } } @keyframes fade { from { opacity: 0 } } .x { animation: fade 1s ease; } @font-face { font-family: X; src: url(x.woff2) }');
    expect(out).toContain(`@media (max-width: 600px) { ${S} .a { b: c } }`);
    expect(out).toContain('@keyframes fade-f1 { from { opacity: 0 } }');
    expect(out).toContain(`${S} .x { animation: fade-f1 1s ease; }`);
    expect(out).toContain('@font-face { font-family: X; src: url(x.woff2) }');
  });

  it('drops what would reach outside the form, and says so', () => {
    const r = run('@import url(evil.css); @page { margin: 0 } .ok { a: b } /* note { } */ color: red;');
    expect(r.css.replace(/\s+/g, ' ').trim()).toBe(`${S} .ok { a: b }`);
    expect(r.notes.join(' ')).toMatch(/@import/);
    expect(r.notes.join(' ')).toMatch(/@page/);
    expect(r.notes.length).toBe(3);
  });

  it('nested rules stay relative to their (scoped) parent; comments and strings with braces do not break parsing', () => {
    expect(flat('.card { color: red; & .t { x: "}" } } /* } */ .z { content: "{" }')).toBe(`${S} .card { color: red; & .t { x: "}" } } ${S} .z { content: "{" }`);
  });
});

describe('extractStyles', () => {
  it('takes <style> blocks out of HTML and drops stylesheet links', () => {
    const r = extractStyles('<style>.a{b:c}</style><p>Hi</p><link rel="stylesheet" href="x.css"><STYLE media="x">.d{e:f}</STYLE>');
    expect(r.html).toBe('<p>Hi</p>');
    expect(r.css).toBe('.a{b:c}\n.d{e:f}');
    expect(r.notes).toHaveLength(1);
    expect(extractStyles('<p>no styles</p>').html).toBe('<p>no styles</p>');
  });
});
