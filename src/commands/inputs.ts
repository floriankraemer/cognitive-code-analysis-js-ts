import { resolve } from 'node:path';
import { loadConfig } from '../config.ts';
import { type CoverageFormat, loadCoverage } from '../coverage/coverage.ts';
import { findSourceFiles } from '../files.ts';
import type { Config, CoverageReport } from '../types.ts';
import { UserError } from '../types.ts';
import type { SharedOptions } from './options.ts';
import type { Run } from './run.ts';

const COVERAGE_FORMATS: readonly CoverageFormat[] = ['clover', 'cobertura', 'lcov'];

interface CoverageSource {
  path: string;
  format: CoverageFormat;
}

/** What analyse and churn read before they print anything. */
export interface Inputs {
  config: Config;
  configSource: string | undefined;
  files: string[];
  coverage: (CoverageSource & { report: CoverageReport }) | undefined;
}

export function loadInputs(paths: string[], { options, io, timer }: Run): Inputs {
  const coverage = selectCoverage(options);
  const { config, source } = timer.time('Load configuration', () =>
    loadConfig(options.config, io.cwd),
  );
  const files = timer.time('Find files', () =>
    findSourceFiles(paths, config.excludeFilePatterns, io.cwd),
  );
  return {
    config,
    configSource: source,
    files,
    coverage: coverage && {
      ...coverage,
      report: timer.time('Load coverage', () =>
        loadCoverage(resolve(io.cwd, coverage.path), coverage.format),
      ),
    },
  };
}

function selectCoverage(options: SharedOptions): CoverageSource | undefined {
  const sources = COVERAGE_FORMATS.flatMap((format) => {
    const path = options[`coverage-${format}`];
    return path === undefined ? [] : [{ format, path }];
  });
  if (sources.length > 1) {
    throw new UserError('Only one coverage format can be specified at a time.');
  }
  return sources[0];
}
