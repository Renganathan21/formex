import type { JsonValue, Snapshot } from './types.js';

export interface DiffEntry {
  /** Where the difference is: "data.lines[1].amt", "errors", "visible". */
  at: string;
  expected: JsonValue | undefined;
  actual: JsonValue | undefined;
}

function isObject(v: unknown): v is Record<string, JsonValue> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function childPath(base: string, key: string | number): string {
  if (typeof key === 'number') return `${base}[${key}]`;
  return /^[A-Za-z_$][\w$]*$/.test(key) ? `${base}.${key}` : `${base}[${JSON.stringify(key)}]`;
}

/** Structural diff of two JSON values. Reports the deepest differing paths. */
export function diffValues(expected: JsonValue | undefined, actual: JsonValue | undefined, at: string, out: DiffEntry[] = []): DiffEntry[] {
  if (Object.is(expected, actual)) return out;
  if (Array.isArray(expected) && Array.isArray(actual)) {
    const n = Math.max(expected.length, actual.length);
    for (let i = 0; i < n; i++) diffValues(expected[i], actual[i], childPath(at, i), out);
    return out;
  }
  if (isObject(expected) && isObject(actual)) {
    const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
    for (const k of [...keys].sort()) diffValues(expected[k], actual[k], childPath(at, k), out);
    return out;
  }
  out.push({ at, expected, actual });
  return out;
}

/** Set difference for the sorted string lists (visible paths), reported as missing / extra. */
function diffSets(name: string, expected: string[], actual: string[]): DiffEntry[] {
  const e = new Set(expected);
  const a = new Set(actual);
  const out: DiffEntry[] = [];
  for (const p of expected) if (!a.has(p)) out.push({ at: `${name}:${p}`, expected: 'visible', actual: 'not visible' });
  for (const p of actual) if (!e.has(p)) out.push({ at: `${name}:${p}`, expected: 'not visible', actual: 'visible' });
  return out;
}

export function diffSnapshots(expected: Snapshot, actual: Snapshot): DiffEntry[] {
  const errorsAsJson = (s: Snapshot) => s.errors.map((e) => ({ path: e.path, ruleName: e.ruleName, message: e.message }));
  return [
    ...diffValues(expected.data, actual.data, 'data'),
    ...diffValues(errorsAsJson(expected), errorsAsJson(actual), 'errors'),
    ...diffSets('visible', expected.visible, actual.visible),
  ];
}

export function formatDiff(entries: DiffEntry[], limit = 20): string {
  const lines = entries.slice(0, limit).map((d) => `  ${d.at}: expected ${JSON.stringify(d.expected)}, got ${JSON.stringify(d.actual)}`);
  if (entries.length > limit) lines.push(`  … ${entries.length - limit} more`);
  return lines.join('\n');
}
