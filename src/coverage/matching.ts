import { existsSync } from 'node:fs';
import { posix } from 'node:path';
import type { CoverageReport, LineHits } from '../types.ts';

/** Finds the report entry of an analysed file, given as it is displayed relative to `cwd`. */
export type LineFinder = (file: string) => LineHits | undefined;

interface Entry {
  path: string;
  lines: LineHits;
}

interface Index {
  byPath: Map<string, LineHits>;
  byName: Map<string, Entry[]>;
}

const DRIVE = /^[a-z]:\//i;

export function lineFinder(report: CoverageReport, cwd: string): LineFinder {
  const index = indexReport(report, cwd);
  const found = new Map<string, LineHits | undefined>();
  return (file) => {
    if (!found.has(file)) {
      const exact = index.byPath.get(absolutePath(file, cwd));
      found.set(file, exact ?? findBySuffix(index, file));
    }
    return found.get(file);
  };
}

/** A portable form, so that reports from Windows can be read anywhere. */
function absolutePath(path: string, base: string): string {
  const forward = path.replaceAll('\\', '/');
  const absolute =
    forward.startsWith('/') || DRIVE.test(forward)
      ? forward
      : `${base.replaceAll('\\', '/')}/${forward}`;
  const normalised = posix.normalize(absolute);
  return DRIVE.test(normalised)
    ? normalised.charAt(0).toLowerCase() + normalised.slice(1)
    : normalised;
}

function indexReport(report: CoverageReport, cwd: string): Index {
  const bases = [...report.roots.map((root) => absolutePath(root, cwd)), cwd];
  const index: Index = { byPath: new Map(), byName: new Map() };
  for (const [path, lines] of report.files) {
    addEntry(index, new Set(bases.map((base) => absolutePath(path, base))), lines);
  }
  return index;
}

function addEntry(index: Index, paths: Set<string>, lines: LineHits): void {
  for (const path of paths) {
    if (!index.byPath.has(path)) {
      index.byPath.set(path, lines);
    }
    const name = posix.basename(path);
    const sameName = index.byName.get(name) ?? [];
    sameName.push({ path, lines });
    index.byName.set(name, sameName);
  }
}

/** For reports from another machine, where only the end of a path is the same. */
function findBySuffix(index: Index, file: string): LineHits | undefined {
  const sameName = index.byName.get(posix.basename(file)) ?? [];
  // An entry of a file that exists here describes that file and no other one.
  const local = new Set(
    sameName.filter((entry) => existsSync(entry.path)).map((entry) => entry.lines),
  );
  const matches = new Set(
    sameName
      .filter((entry) => entry.path.endsWith(`/${file}`) && !local.has(entry.lines))
      .map((entry) => entry.lines),
  );
  const [only] = matches;
  return matches.size === 1 ? only : undefined;
}
