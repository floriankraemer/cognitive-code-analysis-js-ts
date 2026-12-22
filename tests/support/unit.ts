import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { TestContext } from 'node:test';

import { analyseSource } from '../../src/analysis/analyse-source.ts';
import { defaultConfig } from '../../src/config.ts';
import { scoreMethod } from '../../src/score.ts';
import type { CoverageReport, MethodMetrics, ScoredMethod } from '../../src/types.ts';

export function methods(code: string, file = 'src/a.ts'): MethodMetrics[] {
  return analyseSource(code, file);
}

/** The only function of a snippet. */
export function single(code: string, file = 'src/a.ts'): MethodMetrics {
  const [first, ...rest] = methods(code, file);
  if (!first || rest.length > 0) {
    throw new Error(`Expected exactly one function in: ${code}`);
  }
  return first;
}

/** `Class::method` for class members, the plain name otherwise. */
export function names(code: string, file = 'src/a.ts'): string[] {
  return methods(code, file).map(({ scope, method }) =>
    scope.kind === 'class' ? `${scope.name}::${method}` : method,
  );
}

export function scored(overrides: Partial<ScoredMethod> = {}): ScoredMethod {
  const base = scoreMethod(single('function f() {}'), defaultConfig());
  return { ...base, ...overrides };
}

/** A directory with the given files that is removed after the test. */
export function tempDir(t: TestContext, files: Record<string, string> = {}): string {
  const directory = mkdtempSync(join(tmpdir(), 'tscca-unit-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(directory, name)), { recursive: true });
    writeFileSync(join(directory, name), content);
  }
  return directory;
}

export function coverageReport(
  files: Record<string, number[][]>,
  roots: string[] = [],
): CoverageReport {
  const entries = Object.entries(files).map(
    ([path, lines]) => [path, new Map(lines as [number, number][])] as const,
  );
  return { files: new Map(entries), roots };
}

/** A report as plain data, for comparisons. */
export function plainFiles({ files }: CoverageReport): Record<string, number[][]> {
  return Object.fromEntries([...files].map(([path, lines]) => [path, [...lines]]));
}

export function methodAt(file: string, line: number, endLine: number): ScoredMethod {
  return scored({ file, line, endLine });
}
