import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { UserError } from '../types.ts';
import { BASELINE_VERSION, type Baseline } from './baseline.ts';
import { describeProblems, isBaseline } from './validate.ts';

const DIRECTORY = ['.tscca', 'baseline'];
const FILE_NAME = /^baseline-(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})(?:-(\d+))?\.json$/;

/** Never replaces a file; returns the absolute path of the new one. */
export function writeBaseline(baseline: Baseline, cwd: string): string {
  const directory = resolve(cwd, ...DIRECTORY);
  mkdirSync(directory, { recursive: true });
  const timestamp = baseline.createdAt.replace(' ', '_').replaceAll(':', '-');
  const content = `${JSON.stringify(baseline, null, 2)}\n`;
  for (let suffix = 0; ; suffix++) {
    const name = suffix === 0 ? timestamp : `${timestamp}-${suffix}`;
    const file = join(directory, `baseline-${name}.json`);
    if (createFile(file, content)) {
      return file;
    }
  }
}

/** Newest by name, because git checkouts reset the modification times. */
export function findLatestBaseline(cwd: string): string | undefined {
  const directory = resolve(cwd, ...DIRECTORY);
  const latest = fileNames(directory)
    .flatMap((name) => {
      const [, timestamp, suffix = '0'] = FILE_NAME.exec(name) ?? [];
      return timestamp === undefined ? [] : [{ name, timestamp, suffix: Number(suffix) }];
    })
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp) || a.suffix - b.suffix)
    .at(-1);
  return latest && join(directory, latest.name);
}

export function loadBaseline(path: string): Baseline {
  const json = parseJson(readText(path), path);
  assertSupportedVersion(json, path);
  if (isBaseline(json)) {
    return json;
  }
  const problems = describeProblems(json).map((problem) => `  - ${problem}`);
  throw new UserError(`Invalid baseline file ${path}:\n${problems.join('\n')}`);
}

/** Another version has another layout, so listing its fields as problems would not help. */
function assertSupportedVersion(json: unknown, path: string): void {
  if (typeof json !== 'object' || json === null || !('version' in json)) {
    return;
  }
  if (json.version !== BASELINE_VERSION) {
    throw new UserError(
      `Unsupported baseline version ${JSON.stringify(json.version)} in ${path}; ` +
        `expected "${BASELINE_VERSION}".`,
    );
  }
}

function createFile(file: string, content: string): boolean {
  try {
    writeFileSync(file, content, { flag: 'wx' });
    return true;
  } catch (error) {
    if (hasCode(error, 'EEXIST')) {
      return false;
    }
    throw error;
  }
}

function fileNames(directory: string): string[] {
  try {
    return readdirSync(directory, { withFileTypes: true })
      .filter((entry) => !entry.isDirectory())
      .map((entry) => entry.name);
  } catch (error) {
    if (hasCode(error, 'ENOENT')) {
      return [];
    }
    throw error;
  }
}

function readText(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (hasCode(error, 'ENOENT')) {
      throw new UserError(`Baseline file does not exist: ${path}`);
    }
    throw new UserError(`Cannot read baseline file ${path}: ${reason(error)}`);
  }
}

function parseJson(content: string, path: string): unknown {
  try {
    return JSON.parse(content);
  } catch (error) {
    throw new UserError(`Invalid JSON in baseline file ${path}: ${reason(error)}`);
  }
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
