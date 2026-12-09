/**
 * Form.io interpolation templates, compatible with lodash `_.template` as Form.io configures it:
 *   {{ expr }}     the value (null / undefined print nothing)
 *   {{{ expr }}}   the value, HTML-escaped
 *   {% code %}     JavaScript (loops, ifs, print(...))
 * The context's properties are variables (lodash's `with (obj)`). Replaces lodash/template so
 * the core does not ship lodash.
 */

const TOKENS = /\{\{\{([\s\S]+?)\}\}\}|\{\{([\s\S]+?)\}\}|\{%([\s\S]+?)%\}/g;
const QUOTE: Record<string, string> = { '\\': '\\\\', "'": "\\'", '\n': '\\n', '\r': '\\r', '\u2028': '\\u2028', '\u2029': '\\u2029' };
const HTML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

const escapeHtml = (v: unknown): string => (v === null || v === undefined ? '' : String(v).replace(/[&<>"']/g, (c) => HTML[c]!));

export type TemplateFn = (context: Record<string, unknown>) => string;

export function compileTemplate(text: string): TemplateFn {
  let src = "var __t,__p='',__j=Array.prototype.join;function print(){__p+=__j.call(arguments,'')}\nwith(obj){\n__p+='";
  let last = 0;
  text.replace(TOKENS, (match, escaped: string | undefined, value: string | undefined, code: string | undefined, offset: number) => {
    src += text.slice(last, offset).replace(/[\\'\n\r\u2028\u2029]/g, (c) => QUOTE[c]!);
    if (escaped) src += "'+\n__e(" + escaped + ")+\n'";
    else if (value) src += "'+\n((__t=(" + value + "))==null?'':__t)+\n'";
    else if (code) src += "';\n" + code + "\n__p+='";
    last = offset + match.length;
    return match;
  });
  src += text.slice(last).replace(/[\\'\n\r\u2028\u2029]/g, (c) => QUOTE[c]!) + "';\n}\nreturn __p;";
  // Sloppy-mode function: `with` is what lets templates name context properties directly.
  const fn = new Function('obj', '__e', src) as (obj: Record<string, unknown>, e: typeof escapeHtml) => string;
  return (context) => fn(context, escapeHtml);
}
