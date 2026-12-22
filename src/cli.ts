import { readFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { analyseSource } from './analysis/analyse-source.ts';
import { isExcluded, loadConfig } from './config.ts';
import { createColors } from './console/colors.ts';
import { renderReport } from './console/reporter.ts';
import { displayPath, findSourceFiles } from './files.ts';
import { scoreMethod } from './score.ts';
import { SORT_FIELDS, sortMethods } from './sort.ts';
import type { Config, MethodMetrics, ScoredMethod } from './types.ts';
import { UserError } from './types.ts';

export interface Io {
  cwd: string;
  stdout(text: string): void;
  stderr(text: string): void;
  colour: boolean;
  /** Whether a progress line may be redrawn in place, which only a terminal can do. */
  progress: boolean;
}

const HELP = `Usage: tscca analyse <path>... [options]

Cognitive code analysis for TypeScript and JavaScript.
<path> is a file or directory; separate several with commas or spaces.

Commands:
  analyse, analyze         Analyse the functions and print the metrics

Options:
  -c, --config <file>      Configuration file (default: ./tscca.json, if present)
  -s, --sort-by <field>    Sort the functions by this field
      --sort-order <order> asc or desc (default: asc)
      --debug              Print timings and counts
  -h, --help               Show this help
  -V, --version            Show the version

Sort fields:
  ${SORT_FIELDS.slice(0, 7).join(', ')},
  and every metric with and without "Weight", such as lineCount and lineCountWeight
`;

const HINT = 'Run "tscca --help" for usage.';
const CLEAR_LINE = '\r\x1b[2K';

export function wantsColour(env: Record<string, string | undefined>, isTty: boolean): boolean {
  if (env.FORCE_COLOR) {
    return env.FORCE_COLOR !== '0';
  }
  return isTty && !env.NO_COLOR;
}

/** Returns the exit code. */
export function run(args: string[], io: Io): number {
  try {
    return dispatch(args, io);
  } catch (error) {
    if (!isExpected(error)) {
      throw error;
    }
    io.stderr(`${error.message}\n`);
    return 1;
  }
}

/** System errors, such as an unreadable directory, are for the user to fix, too. */
function isExpected(error: unknown): error is Error {
  return error instanceof UserError || (error instanceof Error && 'syscall' in error);
}

function usageError(message: string): UserError {
  return new UserError(`${message}\n${HINT}`);
}

function parseCommandLine(args: string[]) {
  try {
    return parseArgs({
      args,
      strict: true,
      allowPositionals: true,
      options: {
        config: { type: 'string', short: 'c' },
        'sort-by': { type: 'string', short: 's' },
        'sort-order': { type: 'string', default: 'asc' },
        debug: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'V', default: false },
      },
    });
  } catch (error) {
    // Only the first sentence: the rest is advice about Node's own syntax.
    const [summary = ''] = error instanceof Error ? error.message.split(/\.\s/) : [];
    throw usageError(summary);
  }
}

type Options = ReturnType<typeof parseCommandLine>['values'];

function dispatch(args: string[], io: Io): number {
  const { values, positionals } = parseCommandLine(args);
  const [command, ...rest] = positionals;
  if (values.version) {
    io.stdout(`tscca ${readVersion()}\n`);
    return 0;
  }
  if (values.help || command === undefined) {
    io.stdout(HELP);
    return values.help ? 0 : 1;
  }
  if (command !== 'analyse' && command !== 'analyze') {
    throw usageError(`Unknown command "${command}"`);
  }
  const paths = rest.flatMap((argument) => argument.split(',')).filter((path) => path !== '');
  if (paths.length === 0) {
    throw usageError('Missing path to analyse');
  }
  analyse(paths, values, io);
  return 0;
}

/** package.json is one level above both src/ and dist/. */
function readVersion(): string {
  const manifest = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
  const { version }: { version: string } = JSON.parse(manifest);
  return version;
}

type Timer = <Result>(stage: string, work: () => Result) => Result;

function createTimer(timings: Map<string, number>): Timer {
  return (stage, work) => {
    const start = performance.now();
    const result = work();
    timings.set(stage, performance.now() - start);
    return result;
  };
}

function analyse(paths: string[], options: Options, io: Io): void {
  const start = performance.now();
  const timings = new Map<string, number>();
  const time = createTimer(timings);
  const sort = createSorter(options);

  const { config, source } = time('Load configuration', () => loadConfig(options.config, io.cwd));
  io.stdout(`Config: ${configLabel(source, io.cwd)}\n\n`);
  const files = time('Find files', () =>
    findSourceFiles(paths, config.excludeFilePatterns, io.cwd),
  );
  io.stdout(fileCountLine(files.length));
  const { methods, failures } = time('Analyse files', () => analyseFiles(files, io));
  const scored = time('Score and sort', () => sort(scoreAll(methods, config)));
  time('Render report', () => printReport(scored, files.length, config, io));

  if (options.debug) {
    printSummary(
      performance.now() - start,
      timings,
      {
        'Files found': files.length,
        'Files failed': failures,
        'Functions measured': methods.length,
      },
      io,
    );
  }
}

/** Rejects a bad field or order before any time is spent on the analysis. */
function createSorter(options: Options): (methods: ScoredMethod[]) => ScoredMethod[] {
  const field = options['sort-by'];
  const order = options['sort-order'];
  sortMethods([], field ?? 'score', order);
  return (methods) => (field === undefined ? methods : sortMethods(methods, field, order));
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

function analyseFiles(files: string[], io: Io): { methods: MethodMetrics[]; failures: number } {
  const methods: MethodMetrics[] = [];
  let failures = 0;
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
      methods.push(...analyseSource(readFileSync(file, 'utf8'), name));
    } catch (error) {
      failures += 1;
      clear();
      io.stderr(`${name}: ${error instanceof Error ? error.message : String(error)}\n`);
    }
  }
  clear();
  return { methods, failures };
}

function scoreAll(methods: MethodMetrics[], config: Config): ScoredMethod[] {
  return methods
    .filter((method) => !isExcluded(method, config.excludePatterns))
    .map((method) => scoreMethod(method, config));
}

function printReport(methods: ScoredMethod[], files: number, config: Config, io: Io): void {
  if (files === 0) {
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

function printSummary(
  total: number,
  timings: Map<string, number>,
  counts: Record<string, number>,
  io: Io,
): void {
  const { info } = createColors(io.colour);
  const seconds = (milliseconds: number) => `${(milliseconds / 1000).toFixed(3)}s`;
  const lines = [
    info('Execution Summary:'),
    `  Total execution time: ${seconds(total)}`,
    info('Stage timings:'),
    ...[...timings].map(([stage, duration]) => `    ${stage}: ${seconds(duration)}`),
    info('Statistics:'),
    ...Object.entries(counts).map(([name, count]) => `    ${name}: ${count}`),
  ];
  io.stdout(lines.map((line) => `${line}\n`).join(''));
}
