import { performance } from 'node:perf_hooks';
import { type ChangeCounts, countChanges } from '../churn/changes.ts';
import { calculateChurn } from '../churn/churn.ts';
import { renderChurn } from '../churn/console.ts';
import { createColors } from '../console/colors.ts';
import { coverageWarning } from '../coverage/coverage.ts';
import { displayPath } from '../files.ts';
import { CHURN_REPORTERS } from '../report/select.ts';
import type { ChurnMetrics, ScoredMethod } from '../types.ts';
import { analyseProject, analysisCounts, scoreMethods } from './analysis.ts';
import { type Io, parseCommandLine, parsePaths } from './command.ts';
import { type Inputs, loadInputs } from './inputs.ts';
import { SHARED_OPTIONS } from './options.ts';
import { createReport, prepareReport, readReportRequest } from './report-output.ts';
import { createTimer, printSummary, type Run } from './run.ts';

/** The default of the PHP tool; practically the whole history. */
const DEFAULT_SINCE = '2000-01-01';

const HELP = `Usage: tscca churn <path>... [options]

Rank classes and modules by how often their file changed in git and how complex they are.
<path> is a file or directory; separate several with commas or spaces.

Options:
  -c, --config <file>              Configuration file (default: ./tscca.json, if present)
  -s, --since <date>               Count commits since this date (default: ${DEFAULT_SINCE})
  -r, --report-type <type>         Write a report of this type instead of the table
  -f, --report-file <file>         The file for the report; needed with --report-type
      --coverage-clover <file>     Add line coverage and risk from a Clover report
      --coverage-cobertura <file>  Add line coverage and risk from a Cobertura report
      --coverage-lcov <file>       Add line coverage and risk from an LCOV report
      --clear-cache                Delete the cached results before the analysis
      --debug                      Print timings and counts
  -h, --help                       Show this help

Report types:
  json, csv, html, markdown, svg-treemap, and the custom reporters of the configuration
`;

function parseOptions(args: string[]) {
  return parseCommandLine(
    {
      args,
      strict: true,
      allowPositionals: true,
      options: {
        ...SHARED_OPTIONS,
        since: { type: 'string', short: 's', default: DEFAULT_SINCE },
      },
    },
    'churn',
  );
}

export async function churnCommand(args: string[], io: Io, version: string): Promise<number> {
  const { values, positionals } = parseOptions(args);
  if (values.help) {
    io.stdout(HELP);
    return 0;
  }
  const paths = parsePaths(positionals, 'churn');
  await churn(paths, values.since, { options: values, io, version, timer: createTimer() });
  return 0;
}

async function churn(paths: string[], since: string, run: Run): Promise<void> {
  const start = performance.now();
  const request = readReportRequest(run.options, 'churn');
  const inputs = loadInputs(paths, run);
  const report = await prepareReport(request, CHURN_REPORTERS, inputs, run.io.cwd);
  // Before the analysis, so that a bad date or a missing repository fails at once.
  const counted = await run.timer.timeAsync('Count changes', () => changesOf(inputs.files, since));
  const analysis = analyseProject(inputs, run);
  const methods = scoreMethods(analysis.methods, inputs.config);
  printWarnings(methods, counted, inputs, run.io);
  const entries = run.timer.time('Calculate churn', () =>
    rank(methods, counted, inputs, run.io.cwd),
  );
  if (report) {
    await createReport(report, entries, inputs, run);
  } else {
    run.timer.time('Render report', () => printTable(entries, since, inputs, run.io));
  }
  if (run.options.debug) {
    printSummary(performance.now() - start, analysisCounts(inputs, analysis), run);
  }
}

/** Without files git is not asked, which also works outside a repository. */
async function changesOf(files: string[], since: string): Promise<ChangeCounts> {
  if (files.length === 0) {
    return { changes: new Map(), shallowRepositories: [] };
  }
  return countChanges(files, since);
}

function rank(
  methods: ScoredMethod[],
  { changes }: ChangeCounts,
  { coverage }: Inputs,
  cwd: string,
): ChurnMetrics[] {
  const byName = new Map(
    [...changes].map(([file, count]) => [displayPath(file, cwd), count] as const),
  );
  return calculateChurn(
    methods,
    (file) => byName.get(file) ?? 0,
    coverage && { report: coverage.report, cwd },
  );
}

function printWarnings(
  methods: ScoredMethod[],
  { shallowRepositories }: ChangeCounts,
  { coverage, files }: Inputs,
  io: Io,
): void {
  if (shallowRepositories.length > 0) {
    io.stderr(
      `Warning: Shallow clone, so the change counts are incomplete: ${shallowRepositories.join(', ')}. Fetch the full history, for example with "fetch-depth: 0".\n`,
    );
  }
  const warning =
    coverage && files.length > 0
      ? coverageWarning(methods, coverage.report, coverage.path, io.cwd)
      : undefined;
  if (warning !== undefined) {
    io.stderr(`${warning}\n`);
  }
}

function printTable(entries: ChurnMetrics[], since: string, { files }: Inputs, io: Io): void {
  if (files.length === 0) {
    return;
  }
  if (entries.some((entry) => entry.churn > 0)) {
    io.stdout(renderChurn(entries, createColors(io.colour)));
    return;
  }
  io.stdout(`${nothingToShow(entries, since)}\n`);
}

function nothingToShow(entries: ChurnMetrics[], since: string): string {
  if (entries.length === 0) {
    return 'No functions found.';
  }
  if (entries.every((entry) => entry.timesChanged === 0)) {
    return `No analysed function is in a file with commits since ${since}.`;
  }
  return 'No churn: all changed classes and modules have a cognitive complexity of 0.';
}
