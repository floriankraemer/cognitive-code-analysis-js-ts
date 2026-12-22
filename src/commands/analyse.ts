import { readFileSync } from 'node:fs';
import { basename, isAbsolute, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { analyseSource } from '../analysis/analyse-source.ts';
import {
  applyBaseline,
  type Baseline,
  configHashWarning,
  createBaseline,
} from '../baseline/baseline.ts';
import { findLatestBaseline, loadBaseline, writeBaseline } from '../baseline/files.ts';
import { clearCache, NO_CACHE, openCache, type ResultCache } from '../cache.ts';
import { isExcluded, loadConfig } from '../config.ts';
import { createColors } from '../console/colors.ts';
import { renderReport } from '../console/reporter.ts';
import {
  applyCoverage,
  type CoverageFormat,
  coverageWarning,
  loadCoverage,
} from '../coverage/coverage.ts';
import { displayPath, findSourceFiles } from '../files.ts';
import { scoreMethod } from '../score.ts';
import { SORT_FIELDS, sortMethods } from '../sort.ts';
import type { Config, CoverageReport, MethodMetrics, ScoredMethod } from '../types.ts';
import { UserError } from '../types.ts';
import { errorMessage } from '../util.ts';
import { type Io, parseCommandLine, usageError } from './command.ts';

const HELP = `Usage: tscca analyse <path>... [options]

Analyse the functions and print the metrics.
<path> is a file or directory; separate several with commas or spaces.
"analyze" is an alias.

Options:
  -c, --config <file>              Configuration file (default: ./tscca.json, if present)
  -s, --sort-by <field>            Sort the functions by this field
      --sort-order <order>         asc or desc (default: asc)
  -b, --baseline <file>            Compare with this baseline (default: latest in .tscca/baseline)
  -g, --generate-baseline          Write the results as a new baseline to .tscca/baseline
      --coverage-clover <file>     Show line coverage from a Clover report
      --coverage-cobertura <file>  Show line coverage from a Cobertura report
      --coverage-lcov <file>       Show line coverage from an LCOV report
      --clear-cache                Delete the cached results before the analysis
      --debug                      Print timings and counts
  -h, --help                       Show this help

Sort fields:
  ${SORT_FIELDS.slice(0, 7).join(', ')},
  and every metric with and without "Weight", such as lineCount and lineCountWeight
`;

const CLEAR_LINE = '\r\x1b[2K';
const COVERAGE_FORMATS: readonly CoverageFormat[] = ['clover', 'cobertura', 'lcov'];

function parseOptions(args: string[]) {
  return parseCommandLine(
    {
      args,
      strict: true,
      allowPositionals: true,
      options: {
        config: { type: 'string', short: 'c' },
        'sort-by': { type: 'string', short: 's' },
        'sort-order': { type: 'string', default: 'asc' },
        baseline: { type: 'string', short: 'b' },
        'generate-baseline': { type: 'boolean', short: 'g', default: false },
        'coverage-clover': { type: 'string' },
        'coverage-cobertura': { type: 'string' },
        'coverage-lcov': { type: 'string' },
        'clear-cache': { type: 'boolean', default: false },
        debug: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    },
    'analyse',
  );
}

type Options = ReturnType<typeof parseOptions>['values'];

interface Timer {
  timings: Map<string, number>;
  time<Result>(stage: string, work: () => Result): Result;
}

interface Run {
  options: Options;
  io: Io;
  version: string;
  timer: Timer;
}

interface CoverageSource {
  path: string;
  format: CoverageFormat;
}

interface LoadedBaseline {
  data: Baseline;
  /** Set when the file was not named on the command line. */
  detected: string | undefined;
}

/** Everything that can be wrong on the command line, read before anything is printed. */
interface Inputs {
  config: Config;
  configSource: string | undefined;
  files: string[];
  coverage: (CoverageSource & { report: CoverageReport }) | undefined;
  baseline: LoadedBaseline | undefined;
}

interface Analysis {
  methods: MethodMetrics[];
  failures: number;
  cached: number;
}

export function analyseCommand(args: string[], io: Io, version: string): number {
  const { values, positionals } = parseOptions(args);
  if (values.help) {
    io.stdout(HELP);
    return 0;
  }
  const paths = positionals
    .flatMap((argument) => argument.split(','))
    .filter((path) => path !== '');
  if (paths.length === 0) {
    throw usageError('Missing path to analyse', 'analyse');
  }
  analyse(paths, { options: values, io, version, timer: createTimer() });
  return 0;
}

function createTimer(): Timer {
  const timings = new Map<string, number>();
  return {
    timings,
    time(stage, work) {
      const start = performance.now();
      const result = work();
      timings.set(stage, performance.now() - start);
      return result;
    },
  };
}

function analyse(paths: string[], run: Run): void {
  const start = performance.now();
  const sort = createSorter(run.options);
  const inputs = loadInputs(paths, run);
  const cache = prepareCache(inputs, run);
  printHeader(inputs, run);
  const { time } = run.timer;
  const analysis = time('Analyse files', () => analyseFiles(inputs.files, cache, run.io));
  warnAboutCache(cache, run.io);
  const scored = time('Score and sort', () => sort(enrich(analysis.methods, inputs, run.io.cwd)));
  printNotices(scored, inputs, run.io);
  time('Render report', () => printReport(scored, inputs, run.io));
  generateBaseline(scored, inputs, analysis.failures, run);
  if (run.options.debug) {
    printSummary(performance.now() - start, inputs, analysis, run);
  }
}

/** Rejects a bad field or order before any time is spent on the analysis. */
function createSorter(options: Options): (methods: ScoredMethod[]) => ScoredMethod[] {
  const field = options['sort-by'];
  const order = options['sort-order'];
  sortMethods([], field ?? 'score', order);
  return (methods) => (field === undefined ? methods : sortMethods(methods, field, order));
}

function loadInputs(paths: string[], { options, io, timer }: Run): Inputs {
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
    baseline: readBaseline(options.baseline, io.cwd, timer),
  };
}

function selectCoverage(options: Options): CoverageSource | undefined {
  const sources = COVERAGE_FORMATS.flatMap((format) => {
    const path = options[`coverage-${format}`];
    return path === undefined ? [] : [{ format, path }];
  });
  if (sources.length > 1) {
    throw new UserError('Only one coverage format can be specified at a time.');
  }
  return sources[0];
}

function readBaseline(
  named: string | undefined,
  cwd: string,
  timer: Timer,
): LoadedBaseline | undefined {
  const detected = named === undefined ? findLatestBaseline(cwd) : undefined;
  const path = named === undefined ? detected : resolve(cwd, named);
  if (path === undefined) {
    return undefined;
  }
  return { data: timer.time('Load baseline', () => loadBaseline(path)), detected };
}

function prepareCache({ config }: Inputs, { options, io, version }: Run): ResultCache {
  const directory = resolve(io.cwd, config.cache.directory);
  if (options['clear-cache'] && !clearCache(directory)) {
    io.stderr(`Warning: The cache could not be cleared completely: ${directory}\n`);
  }
  return config.cache.enabled ? openCache(directory, version) : NO_CACHE;
}

function printHeader({ config, configSource, files }: Inputs, { options, io }: Run): void {
  const state = config.cache.enabled ? 'enabled' : 'disabled';
  const cleared = options['clear-cache'] ? ' (cleared)' : '';
  io.stdout(`Config: ${configLabel(configSource, io.cwd)}\nCache: ${state}${cleared}\n\n`);
  io.stdout(fileCountLine(files.length));
}

function configLabel(source: string | undefined, cwd: string): string {
  if (source === undefined) {
    return 'built-in';
  }
  const path = displayPath(source, cwd);
  return isAbsolute(path) ? path : `./${path}`;
}

function fileCountLine(count: number): string {
  if (count === 0) {
    return 'No source files found.\n';
  }
  return `Found ${count} ${count === 1 ? 'file' : 'files'}. Starting analysis.\n\n`;
}

function analyseFiles(files: string[], cache: ResultCache, io: Io): Analysis {
  const analysis: Analysis = { methods: [], failures: 0, cached: 0 };
  const clear = () => {
    if (io.progress) {
      io.stdout(CLEAR_LINE);
    }
  };
  for (const [index, file] of files.entries()) {
    if (io.progress) {
      io.stdout(`${CLEAR_LINE}Analysing file ${index + 1}/${files.length}`);
    }
    const name = displayPath(file, io.cwd);
    try {
      const { methods, cached } = analyseFile({ path: file, displayPath: name }, cache);
      analysis.methods.push(...methods);
      analysis.cached += Number(cached);
    } catch (error) {
      analysis.failures += 1;
      clear();
      io.stderr(`${name}: ${errorMessage(error)}\n`);
    }
  }
  clear();
  return analysis;
}

/** A file that cannot be parsed throws before it is cached. */
function analyseFile(
  source: { path: string; displayPath: string },
  cache: ResultCache,
): { methods: MethodMetrics[]; cached: boolean } {
  const code = readFileSync(source.path, 'utf8');
  const hit = cache.get(source, code);
  if (hit !== undefined) {
    return { methods: hit, cached: true };
  }
  const methods = analyseSource(code, source.displayPath);
  cache.set(source, code, methods);
  return { methods, cached: false };
}

function warnAboutCache(cache: ResultCache, io: Io): void {
  if (cache.failure !== undefined) {
    io.stderr(`Warning: The cache could not be written: ${cache.failure}\n`);
  }
}

/** Scores the functions and adds what the baseline and the coverage report know about them. */
function enrich(methods: MethodMetrics[], inputs: Inputs, cwd: string): ScoredMethod[] {
  const { config, baseline, coverage } = inputs;
  const scored = methods
    .filter((method) => !isExcluded(method, config.excludePatterns))
    .map((method) => scoreMethod(method, config));
  const compared = baseline ? applyBaseline(scored, baseline.data) : scored;
  return coverage ? applyCoverage(compared, coverage.report, cwd) : compared;
}

function printNotices(methods: ScoredMethod[], inputs: Inputs, io: Io): void {
  const { files, config, baseline, coverage } = inputs;
  if (files.length === 0) {
    return;
  }
  if (baseline?.detected !== undefined) {
    io.stdout(`Auto-detected latest baseline file: ${basename(baseline.detected)}\n\n`);
  }
  const warnings = [
    baseline && configHashWarning(baseline.data, config),
    coverage && coverageWarning(methods, coverage.report, coverage.path, io.cwd),
  ];
  for (const warning of warnings.filter((text) => text !== undefined)) {
    io.stderr(`${warning}\n`);
  }
}

function printReport(methods: ScoredMethod[], { files, config }: Inputs, io: Io): void {
  if (files.length === 0) {
    return;
  }
  const report = renderReport(methods, config, createColors(io.colour));
  if (report !== '') {
    io.stdout(report);
    return;
  }
  const reason =
    methods.length === 0
      ? 'No functions found.'
      : `No function exceeds the score threshold of ${config.scoreThreshold}.`;
  io.stdout(`${reason}\n`);
}

/** An empty baseline would hide the previous one, so none is written without source files. */
function generateBaseline(
  methods: ScoredMethod[],
  { files, config }: Inputs,
  failures: number,
  { options, io, timer }: Run,
): void {
  if (!options['generate-baseline'] || files.length === 0) {
    return;
  }
  if (failures > 0) {
    const noun = failures === 1 ? 'file' : 'files';
    io.stderr(
      `Warning: The baseline lacks the functions of ${failures} ${noun} that failed to analyse.\n`,
    );
  }
  const path = timer.time('Generate baseline', () =>
    writeBaseline(createBaseline(methods, config, new Date()), io.cwd),
  );
  io.stdout(`Baseline file generated: ${displayPath(path, io.cwd)}\n`);
}

function printSummary(total: number, { files }: Inputs, analysis: Analysis, run: Run): void {
  const { info } = createColors(run.io.colour);
  const seconds = (milliseconds: number) => `${(milliseconds / 1000).toFixed(3)}s`;
  const counts = {
    'Files found': files.length,
    'Files from cache': analysis.cached,
    'Files failed': analysis.failures,
    'Functions measured': analysis.methods.length,
  };
  const lines = [
    info('Execution Summary:'),
    `  Total execution time: ${seconds(total)}`,
    info('Stage timings:'),
    ...[...run.timer.timings].map(([stage, duration]) => `    ${stage}: ${seconds(duration)}`),
    info('Statistics:'),
    ...Object.entries(counts).map(([name, count]) => `    ${name}: ${count}`),
  ];
  run.io.stdout(lines.map((line) => `${line}\n`).join(''));
}
