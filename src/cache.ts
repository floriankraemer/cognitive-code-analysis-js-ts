import { createHash } from 'node:crypto';
import {
  type Dirent,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { MethodMetrics, RatedComplexity, RiskLevel, Scope } from './types.ts';
import { METRIC_NAMES } from './types.ts';

/** Raise when the shape or the meaning of an entry changes. */
const FORMAT = 1;
const SHARD_DIRECTORY = /^[0-9a-f]{2}$/;
/** Entries, and the temporary files that a killed run may have left behind. */
const CACHE_FILE = /^[0-9a-f]{32}\.cache(\.\d+\.tmp)?$/;
const RISK_LEVELS: readonly RiskLevel[] = ['low', 'medium', 'high', 'very_high'];

export interface CachedSource {
  /** Absolute path; identifies the entry. */
  path: string;
  /** The path as the report shows it. It depends on the working directory, so it is not stored. */
  displayPath: string;
}

export interface ResultCache {
  get(source: CachedSource, code: string): MethodMetrics[] | undefined;
  set(source: CachedSource, code: string, metrics: readonly MethodMetrics[]): void;
  /** Why the cache could not be written; set after the first failure, for one warning. */
  readonly failure: string | undefined;
}

export const NO_CACHE: ResultCache = {
  get: () => undefined,
  set: () => {},
  failure: undefined,
};

export function openCache(directory: string, version: string): ResultCache {
  let failure: string | undefined;
  const entryFile = (path: string): string => {
    const key = sha256(resolve(path)).slice(0, 32);
    return join(directory, key.slice(0, 2), `${key}.cache`);
  };
  const header = (code: string) => ({ format: FORMAT, version, hash: sha256(code) });

  return {
    get(source, code) {
      const methods = readMethods(entryFile(source.path), header(code));
      return methods?.map((method) => ({ ...method, file: source.displayPath }));
    },
    set(source, code, metrics) {
      if (failure !== undefined) {
        return;
      }
      const methods = metrics.map(({ file: _, ...method }) => method);
      try {
        replaceFile(entryFile(source.path), JSON.stringify({ ...header(code), methods }));
      } catch (error) {
        failure = error instanceof Error ? error.message : String(error);
      }
    },
    get failure() {
      return failure;
    },
  };
}

/** Writes through a temporary file, so that parallel runs never see half a file. */
function replaceFile(file: string, content: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(temporary, content);
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

/**
 * Deletes only what the cache itself writes and then empty directories, because a wrongly
 * configured directory such as "." must never lose other files. Symbolic links are not followed.
 * Returns false when something of the cache could not be deleted.
 */
export function clearCache(directory: string): boolean {
  try {
    const stats = lstatSync(directory, { throwIfNoEntry: false });
    if (stats === undefined || !stats.isDirectory()) {
      return !stats?.isSymbolicLink();
    }
    const cleared = entries(directory)
      .filter((entry) => entry.isDirectory() && SHARD_DIRECTORY.test(entry.name))
      .map((entry) => clearShard(join(directory, entry.name)));
    removeIfEmpty(directory);
    return cleared.every(Boolean);
  } catch {
    return false;
  }
}

function clearShard(shard: string): boolean {
  const deleted = entries(shard)
    .filter((entry) => entry.isFile() && CACHE_FILE.test(entry.name))
    .map((entry) => remove(join(shard, entry.name)));
  removeIfEmpty(shard);
  return deleted.every(Boolean);
}

function entries(directory: string): Dirent[] {
  return readdirSync(directory, { withFileTypes: true });
}

function remove(file: string): boolean {
  try {
    rmSync(file, { force: true });
    return true;
  } catch {
    return false;
  }
}

function removeIfEmpty(directory: string): void {
  try {
    rmdirSync(directory);
  } catch {
    // Not empty or not removable: either way it stays, and no cache entry is left behind.
  }
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

type StoredMethod = Omit<MethodMetrics, 'file'>;
type Header = { format: number; version: string; hash: string };

/** Anything unreadable, damaged or outdated is a miss. */
function readMethods(file: string, expected: Header): StoredMethod[] | undefined {
  try {
    const entry: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return isCurrent(entry, expected) ? entry.methods : undefined;
  } catch {
    return undefined;
  }
}

function isCurrent(entry: unknown, expected: Header): entry is { methods: StoredMethod[] } {
  return (
    isObject(entry) &&
    Object.entries(expected).every(([key, value]) => entry[key] === value) &&
    Array.isArray(entry.methods) &&
    entry.methods.every(isStoredMethod)
  );
}

function isStoredMethod(value: unknown): value is StoredMethod {
  return (
    isObject(value) &&
    isScope(value.scope) &&
    typeof value.method === 'string' &&
    hasNumbers(value, ['line', 'endLine']) &&
    hasNumbers(value.counts, METRIC_NAMES) &&
    hasNumbers(value.halstead, ['volume', 'difficulty', 'effort']) &&
    isRated(value.cyclomatic) &&
    isRated(value.understandability)
  );
}

function isScope(value: unknown): value is Scope {
  if (!isObject(value)) {
    return false;
  }
  return value.kind === 'module' || (value.kind === 'class' && typeof value.name === 'string');
}

function isRated(value: unknown): value is RatedComplexity {
  return (
    isObject(value) &&
    typeof value.complexity === 'number' &&
    RISK_LEVELS.some((level) => level === value.riskLevel)
  );
}

function hasNumbers(value: unknown, keys: readonly string[]): boolean {
  return isObject(value) && keys.every((key) => typeof value[key] === 'number');
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
