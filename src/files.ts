import { type Dirent, readdirSync, type Stats, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileErrorReason } from './file-system.ts';
import { UserError } from './types.ts';
import { hasCode } from './util.ts';

const SOURCE_FILE = /\.([mc]?[jt]s|[jt]sx)$/;
const DECLARATION_FILE = /\.d\.[mc]?ts$/;
const SKIPPED_DIRECTORIES = new Set(['node_modules', '.git']);

/** Returns absolute paths; `exclude` is matched against each path as displayed relative to `cwd`. */
export function findSourceFiles(paths: string[], exclude: RegExp[], cwd: string): string[] {
  const found = paths
    .flatMap((path) => filesIn(path, cwd))
    .filter((file) => !DECLARATION_FILE.test(file))
    .filter((file) => !exclude.some((pattern) => pattern.test(displayPath(file, cwd))));
  return [...new Set(found)].sort();
}

export function displayPath(file: string, cwd: string): string {
  const absolute = resolve(cwd, file);
  const fromCwd = relative(cwd, absolute);
  const outside = fromCwd === '..' || fromCwd.startsWith(`..${sep}`) || isAbsolute(fromCwd);
  return forwardSlashes(outside ? absolute : fromCwd);
}

function forwardSlashes(path: string): string {
  return path.replaceAll(sep, '/');
}

function filesIn(path: string, cwd: string): string[] {
  const absolute = resolve(cwd, path);
  const stats = statNamedPath(absolute, path);
  if (stats.isDirectory()) {
    return scanDirectory(absolute);
  }
  if (!SOURCE_FILE.test(path)) {
    throw new UserError(`Unsupported file type: ${path}`);
  }
  return [absolute];
}

function statNamedPath(absolute: string, path: string): Stats {
  try {
    return statSync(absolute);
  } catch (error) {
    if (hasCode(error, 'ENOENT') || hasCode(error, 'ENOTDIR')) {
      throw new UserError(`Path does not exist: ${path}`);
    }
    throw new UserError(`Cannot read ${path}: ${fileErrorReason(error)}`);
  }
}

function scanDirectory(directory: string): string[] {
  return entriesOf(directory).flatMap((entry) => filesAt(entry, join(directory, entry.name)));
}

function entriesOf(directory: string): Dirent[] {
  try {
    return readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    throw new UserError(`Cannot read directory ${directory}: ${fileErrorReason(error)}`);
  }
}

function filesAt(entry: Dirent, path: string): string[] {
  if (entry.isDirectory()) {
    return SKIPPED_DIRECTORIES.has(entry.name) ? [] : scanDirectory(path);
  }
  if (!SOURCE_FILE.test(entry.name)) {
    return [];
  }
  // A link to a directory is not a file here, so links cannot cause cycles.
  const isFile = entry.isFile() || (entry.isSymbolicLink() && statOrUndefined(path)?.isFile());
  return isFile ? [path] : [];
}

function statOrUndefined(path: string): Stats | undefined {
  try {
    return statSync(path);
  } catch {
    return undefined;
  }
}
