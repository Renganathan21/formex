import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CaseEdit, CaseOptions, HarnessCase, JsonObject, Snapshot } from './types.js';

/**
 * Fixture layout (one folder per case, any depth under fixtures/):
 *
 *   fixtures/seed/calc-basic/
 *     form.json                        required: the Form.io form JSON, unedited
 *     submission.json                  optional: { "data": { ... } }
 *     case.json                        optional: { description, edits, options, tags }
 *     formio-5.2.5.snapshot.json       golden output recorded from stock Form.io
 *
 * fixtures/private/ is git-ignored: drop real schemas there before anonymising them.
 */

const here = dirname(fileURLToPath(import.meta.url));
export const FIXTURES_ROOT = resolve(here, '../../../fixtures');

interface CaseFile {
  description?: string;
  edits?: CaseEdit[];
  options?: CaseOptions;
  tags?: string[];
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

function findCaseDirs(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  if (existsSync(join(dir, 'form.json'))) out.push(dir);
  for (const name of readdirSync(dir).sort()) {
    const child = join(dir, name);
    if (statSync(child).isDirectory()) findCaseDirs(child, out);
  }
  return out;
}

export function caseDir(id: string): string {
  return join(FIXTURES_ROOT, ...id.split('/'));
}

export function loadCases(filter?: string): HarnessCase[] {
  return findCaseDirs(FIXTURES_ROOT)
    .map((dir): HarnessCase => {
      const id = relative(FIXTURES_ROOT, dir).split(sep).join('/');
      const meta = existsSync(join(dir, 'case.json')) ? readJson<CaseFile>(join(dir, 'case.json')) : {};
      const submissionFile = join(dir, 'submission.json');
      const testCase: HarnessCase = {
        id,
        description: meta.description ?? id,
        form: readJson<JsonObject>(join(dir, 'form.json')),
        edits: meta.edits ?? [],
        options: meta.options ?? {},
        tags: meta.tags ?? [],
      };
      if (existsSync(submissionFile)) testCase.submission = readJson<{ data: JsonObject }>(submissionFile);
      return testCase;
    })
    .filter((c) => !filter || c.id.includes(filter) || c.tags.includes(filter));
}

function goldenFile(id: string, engine: string): string {
  return join(caseDir(id), `${engine}.snapshot.json`);
}

export function readGolden(id: string, engine: string): Snapshot | undefined {
  const file = goldenFile(id, engine);
  return existsSync(file) ? readJson<Snapshot>(file) : undefined;
}

export function writeGolden(id: string, engine: string, snapshot: Snapshot): void {
  writeFileSync(goldenFile(id, engine), JSON.stringify(snapshot, null, 2) + '\n');
}
