import { basename, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import {
  applyBaseline,
  type Baseline,
  configHashWarning,
  createBaseline,
} from '../baseline/baseline.ts';
import { findLatestBaseline, loadBaseline, writeBaseline } from '../baseline/files.ts';
import { createColors } from '../console/colors.ts';
import { renderReport } from '../console/reporter.ts';
import { applyCoverage, coverageWarning } from '../coverage/coverage.ts';
import { displayPath } from '../files.ts';
import { COGNITIVE_REPORTERS } from '../report/select.ts';
import { SORT_FIELDS, sortMethods } from '../sort.ts';
import type { ScoredMethod } from '../types.ts';
import { analyseProject, analysisCounts, scoreMethods } from './analysis.ts';
import { type Io, parseCommandLine, parsePaths } from './command.ts';
import { type Inputs, loadInputs } from './inputs.ts';
import { SHARED_OPTIONS } from './options.ts';
import { createReport, prepareReport, readReportRequest } from './report-output.ts';
import { createTimer, printSummary, type Run, type Timer } from './run.ts';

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
  -r, --report-type <type>         Write a report of this type instead of the table
  -f, --report-file <file>         The file for the report; needed with --report-type
      --coverage-clover <file>     Show line coverage from a Clover report
      --coverage-cobertura <file>  Show line coverage from a Cobertura report
      --coverage-lcov <file>       Show line coverage from an LCOV report
      --clear-cache                Delete the cached results before the analysis
      --debug                      Print timings and counts
  -h, --help                       Show this help

Report types:
  json, csv, html, markdown, checkstyle, junit, sarif, gitlab-codequality,
  github-actions, and the custom reporters of the configuration

Sort fields:
  ${SORT_FIELDS.slice(0, 7).join(', ')},
  and every metric with and without "Weight", such as lineCount and lineCountWeight
`;

function parseOptions(args: string[]) {
  return parseCommandLine(
    {
      args,
      strict: true,
      allowPositionals: true,
      options: {
        ...SHARED_OPTIONS,
        'sort-by': { type: 'string', short: 's' },
        'sort-order': { type: 'string', default: 'asc' },
        baseline: { type: 'string', short: 'b' },
        'generate-baseline': { type: 'boolean', short: 'g', default: false },
      },
    },
    'analyse',
  );
}

type Options = ReturnType<typeof parseOptions>['values'];

interface LoadedBaseline {
  data: Baseline;
  /** Set when the file was not named on the command line. */
  detected: string | undefined;
}

type AnalyseInputs = Inputs & { baseline: LoadedBaseline | undefined };

export async function analyseCommand(args: string[], io: Io, version: string): Promise<number> {
  const { values, positionals } = parseOptions(args);
  if (values.help) {
    io.stdout(HELP);
    return 0;
  }
  const paths = parsePaths(positionals, 'analyse');
  await analyse(paths, values, { options: values, io, version, timer: createTimer() });
  return 0;
}

async function analyse(paths: string[], options: Options, run: Run): Promise<void> {
  const start = performance.now();
  const request = readReportRequest(options, 'analyse');
  const sort = createSorter(options);
  const inputs: AnalyseInputs = {
    ...loadInputs(paths, run),
    baseline: readBaseline(options.baseline, run.io.cwd, run.timer),
  };
  const report = await prepareReport(request, COGNITIVE_REPORTERS, inputs, run.io.cwd);
  const analysis = analyseProject(inputs, run);
  const scored = run.timer.time('Score and sort', () =>
    sort(enrich(scoreMethods(analysis.methods, inputs.config), inputs, run.io.cwd)),
  );
  printNotices(scored, inputs, run.io);
  if (report) {
    await createReport(report, scored, inputs, run);
  } else {
    run.timer.time('Render report', () => printTables(scored, inputs, run.io));
  }
  if (options['generate-baseline']) {
    generateBaseline(scored, inputs, analysis.failures, run);
  }
  if (options.debug) {
    printSummary(performance.now() - start, analysisCounts(inputs, analysis), run);
  }
}

/** Rejects a bad field or order before any time is spent on the analysis. */
function createSorter(options: Options): (methods: ScoredMethod[]) => ScoredMethod[] {
  const field = options['sort-by'];
  const order = options['sort-order'];
  sortMethods([], field ?? 'score', order);
  return (methods) => (field === undefined ? methods : sortMethods(methods, field, order));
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

/** Adds what the baseline and the coverage report know about the functions. */
function enrich(scored: ScoredMethod[], inputs: AnalyseInputs, cwd: string): ScoredMethod[] {
  const { baseline, coverage } = inputs;
  const compared = baseline ? applyBaseline(scored, baseline.data) : scored;
  return coverage ? applyCoverage(compared, coverage.report, cwd) : compared;
}

function printNotices(methods: ScoredMethod[], inputs: AnalyseInputs, io: Io): void {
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

function printTables(methods: ScoredMethod[], { files, config }: Inputs, io: Io): void {
  if (files.length === 0) {
    return;
  }
  const tables = renderReport(methods, config, createColors(io.colour));
  if (tables !== '') {
    io.stdout(tables);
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
  { io, timer }: Run,
): void {
  if (files.length === 0) {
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
