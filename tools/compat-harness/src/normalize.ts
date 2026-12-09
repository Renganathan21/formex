import type { JsonObject, JsonValue, Snapshot, SnapshotError } from './types.js';

/** Recursively sorts object keys so JSON output is stable across engines and runs. */
export function sortKeys(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const out: JsonObject = {};
    for (const key of Object.keys(value).sort()) out[key] = sortKeys(value[key] as JsonValue);
    return out;
  }
  return value;
}

/** Drops values JSON cannot represent (undefined, functions) the same way a submission POST would. */
export function toJson(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as JsonValue;
}

function compareErrors(a: SnapshotError, b: SnapshotError): number {
  return a.path.localeCompare(b.path) || a.ruleName.localeCompare(b.ruleName) || a.message.localeCompare(b.message);
}

export function normalizeSnapshot(raw: { data: unknown; errors: SnapshotError[]; visible: string[] }): Snapshot {
  const unique = new Map<string, SnapshotError>();
  for (const e of raw.errors) unique.set(`${e.path}\u0000${e.ruleName}\u0000${e.message}`, e);
  return {
    data: sortKeys(toJson(raw.data)) as JsonObject,
    errors: [...unique.values()].sort(compareErrors),
    visible: [...new Set(raw.visible)].sort(),
  };
}
