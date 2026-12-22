import { readFileSync } from 'node:fs';
import { type CoverageReport, type LineHits, type ScoredMethod, UserError } from '../types.ts';
import { errorMessage, hasCode } from '../util.ts';
import { parseClover } from './clover.ts';
import { parseCobertura } from './cobertura.ts';
import { parseLcov } from './lcov.ts';
import { lineFinder } from './matching.ts';

const PARSERS = { clover: parseClover, cobertura: parseCobertura, lcov: parseLcov };

export type CoverageFormat = keyof typeof PARSERS;

export function loadCoverage(path: string, format: CoverageFormat): CoverageReport {
  const content = readReport(path);
  try {
    return PARSERS[format](content);
  } catch (error) {
    throw invalid(path, error);
  }
}

/** Adds the share of covered lines to each method that the report knows. */
export function applyCoverage(
  methods: ScoredMethod[],
  report: CoverageReport,
  cwd: string,
): ScoredMethod[] {
  const find = lineFinder(report, cwd);
  return methods.map((method) => {
    const lines = find(method.file);
    const coverage = lines && coveredShare(lines, method.line, method.endLine);
    return coverage === undefined ? method : { ...method, coverage };
  });
}

export function coverageWarning(
  methods: ScoredMethod[],
  report: CoverageReport,
  path: string,
  cwd: string,
): string | undefined {
  const find = lineFinder(report, cwd);
  const files = [...new Set(methods.map((method) => method.file))];
  const matched = files.filter((file) => find(file) !== undefined).length;
  if (matched === files.length) {
    return undefined;
  }
  if (files.length === 1) {
    return `Coverage report ${path} does not match the analysed file.`;
  }
  const share = matched === 0 ? 'none of the' : `${matched} of`;
  return `Coverage report ${path} matched ${share} ${files.length} analysed files.`;
}

function coveredShare(lines: LineHits, first: number, last: number): number | undefined {
  let executable = 0;
  let covered = 0;
  for (let line = first; line <= last; line += 1) {
    const hits = lines.get(line);
    executable += hits === undefined ? 0 : 1;
    covered += hits ? 1 : 0;
  }
  return executable === 0 ? undefined : covered / executable;
}

function readReport(path: string): string {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (hasCode(error, 'ENOENT')) {
      throw new UserError(`Coverage file not found: ${path}`);
    }
    throw invalid(path, error);
  }
}

function invalid(path: string, error: unknown): UserError {
  const reason = errorMessage(error);
  return new UserError(`Invalid coverage file ${path}: ${reason}`);
}
