# tscca

tscca measures how hard the functions in TypeScript and JavaScript code are to understand.
It prints one table per class or module in the console.

It is a port of [cognitive-code-analysis](https://github.com/Phauthentic/cognitive-code-analysis) for PHP.
There are also versions for [C#](https://github.com/floriankraemer/csharp-cognitive-code-analysis) and [Java](https://github.com/floriankraemer/cognitive-code-analysis-java).

## Requirements

Node.js `^22.18` or `>=24.11`.

## Installation

tscca is not published to npm.
Install the tarball of a [GitHub release](https://github.com/floriankraemer/cognitive-code-analysis-js-ts/releases):

```bash
npm install --save-dev https://github.com/floriankraemer/cognitive-code-analysis-js-ts/releases/download/<version>/tscca-<version>.tgz
```

## Quick start

```bash
npx tscca init
npx tscca analyse src
```

`tscca init` creates a `tscca.json` configuration file and is optional.
On a terminal, it asks for each setting.

For this file in `src/order.ts`:

```ts
interface Item {
  price: number;
  quantity: number;
  active: boolean;
}

export class Checkout {
  total(items: Item[], coupon: number, member: boolean): number {
    let total = 0;
    for (const item of items) {
      if (item.active) {
        if (member && item.quantity > 10) {
          total += item.price * item.quantity * 0.9;
        } else if (coupon > 0) {
          total += item.price * item.quantity - coupon;
        } else {
          total += item.price * item.quantity;
        }
      }
    }
    return total;
  }
}
```

tscca prints:

```txt
Config: built-in
Cache: enabled

Found 1 file. Starting analysis.

Class: Checkout
File: src/order.ts
┌─────────────┬────────┬───────────┬─────────┬───────────┬──────────┬───────┬────────────┬───────────┬────────────┐
│ Method Name │ Lines  │ Arguments │ Returns │ Variables │ Property │ If    │ If Nesting │ Else      │ Cognitive  │
│             │        │           │         │           │ Accesses │       │ Level      │           │ Complexity │
├─────────────┼────────┼───────────┼─────────┼───────────┼──────────┼───────┼────────────┼───────────┼────────────┤
│ total       │ 15 (0) │ 3 (0)     │ 1 (0)   │ 2 (0)     │ 3 (0)    │ 2 (0) │ 2 (0.693)  │ 2 (0.693) │ 1.386      │
└─────────────┴────────┴───────────┴─────────┴───────────┴──────────┴───────┴────────────┴───────────┴────────────┘
```

Each cell shows the counted value and, in parentheses, its weight in the score.
By default, only functions with a score above the threshold are listed.

## Usage

```bash
tscca analyse <path>... [options]
tscca churn <path>... [options]
tscca init [options]
```

`tscca --help` lists the commands, and `tscca <command> --help` shows the options of a command.
`tscca --version` shows the version.

### `analyse`

`analyze` is an alias of `analyse`.
A path is a file or a directory.
You can give several paths, separated by spaces or commas.

tscca reads `.js`, `.jsx`, `.mjs`, `.cjs`, `.ts`, `.tsx`, `.mts` and `.cts` files.
It skips declaration files such as `.d.ts`, and the `node_modules` and `.git` directories.
It does not skip build output such as `dist`, so analyse your source directory or exclude those files.

| Option                        | Description                                                                                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-c`, `--config <file>`       | Configuration file. The default is `./tscca.json`, if it exists.                                                                                                          |
| `-s`, `--sort-by <field>`     | Sort functions by `score`, `halstead`, `cyclomatic`, `understandability`, `class`, `method`, `file`, a metric such as `lineCount`, or a weight such as `lineCountWeight`. |
| `--sort-order <order>`        | `asc` (default) or `desc`.                                                                                                                                                |
| `-b`, `--baseline <file>`     | Compare with this [baseline](#baseline). The default is the latest file in `.tscca/baseline`.                                                                             |
| `-g`, `--generate-baseline`   | Write the results as a new baseline.                                                                                                                                      |
| `-r`, `--report-type <type>`  | Write a [report](#reports) of this type instead of the table.                                                                                                             |
| `-f`, `--report-file <file>`  | The file for the report. Needed with `--report-type`, and the other way round.                                                                                            |
| `--coverage-clover <file>`    | Show [line coverage](#coverage) from a Clover report.                                                                                                                     |
| `--coverage-cobertura <file>` | Show line coverage from a Cobertura report.                                                                                                                               |
| `--coverage-lcov <file>`      | Show line coverage from an LCOV report.                                                                                                                                   |
| `--clear-cache`               | Delete the cached results before the analysis.                                                                                                                            |
| `--debug`                     | Print total time, time per stage, and the number of files, cached files and functions.                                                                                    |
| `-h`, `--help`                | Show help.                                                                                                                                                                |

With `groupByClass` enabled, sorting applies inside each table, and the order of the tables does not change.

The exit code is 0 when the analysis runs, even if functions exceed the threshold.
A file that cannot be read or parsed is reported on stderr, and the analysis continues with exit code 0.
The exit code is 1 for wrong arguments, an invalid configuration, baseline or coverage report, or a path that does not exist.
It is also 1 when a report cannot be written or a custom reporter fails.

### `churn`

`tscca churn` takes the same paths as `analyse`.
[Churn](#churn) describes its options and results.

### `init`

| Option                | Description                                                   |
| --------------------- | ------------------------------------------------------------- |
| `-p`, `--path <file>` | File to create. The default is `./tscca.json`.                |
| `--silent`            | Write the default settings without asking.                    |
| `-f`, `--force`       | Overwrite an existing file. Without it, `init` stops instead. |
| `-h`, `--help`        | Show help.                                                    |

`init` asks questions only when input and output are a terminal, and writes the default settings otherwise.
An empty answer keeps the default.
Ctrl-C or Ctrl-D stops `init` without writing a file.

### Colour

Colour is used on a terminal.
A non-empty `NO_COLOR` turns it off.
`FORCE_COLOR` forces it on, and `FORCE_COLOR=0` turns it off.

## Configuration

This `tscca.json` shows all settings with their default values:

```json
{
  "cognitive": {
    "excludeFilePatterns": [],
    "excludePatterns": [],
    "scoreThreshold": 0.5,
    "showOnlyMethodsExceedingThreshold": true,
    "showHalsteadComplexity": false,
    "showCyclomaticComplexity": false,
    "showUnderstandability": false,
    "showDetailedCognitiveMetrics": true,
    "groupByClass": true,
    "cache": { "enabled": true, "directory": "./.tscca.cache" },
    "customReporters": { "cognitive": {}, "churn": {} },
    "metrics": {
      "lineCount": { "threshold": 60, "scale": 25, "enabled": true },
      "argCount": { "threshold": 4, "scale": 1, "enabled": true },
      "returnCount": { "threshold": 2, "scale": 5, "enabled": true },
      "variableCount": { "threshold": 4, "scale": 5, "enabled": true },
      "propertyCallCount": { "threshold": 4, "scale": 15, "enabled": true },
      "ifCount": { "threshold": 3, "scale": 1, "enabled": true },
      "ifNestingLevel": { "threshold": 1, "scale": 1, "enabled": true },
      "elseCount": { "threshold": 1, "scale": 1, "enabled": true }
    }
  }
}
```

Every setting is optional.
Unknown keys are an error.

| Setting                             | Meaning                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| `excludeFilePatterns`               | Regular expressions for files to skip.                                                            |
| `excludePatterns`                   | Regular expressions for functions to leave out.                                                   |
| `scoreThreshold`                    | A score above this value is highlighted.                                                          |
| `showOnlyMethodsExceedingThreshold` | List only functions with a score above the threshold.                                             |
| `showHalsteadComplexity`            | Add the Halstead columns.                                                                         |
| `showCyclomaticComplexity`          | Add the cyclomatic complexity column.                                                             |
| `showUnderstandability`             | Add the understandability column.                                                                 |
| `showDetailedCognitiveMetrics`      | Show the columns for the single metrics.                                                          |
| `groupByClass`                      | One table per class or module. If disabled, there is one table for all functions.                 |
| `cache.enabled`                     | Reuse the results of unchanged files.                                                             |
| `cache.directory`                   | Directory of the cache, relative to the current directory.                                        |
| `customReporters`                   | Your own [report types](#custom-reporters), for `analyse` (`cognitive`) and `churn`.              |
| `metrics`                           | Threshold, scale and on/off switch of each metric in the score. The scale must be greater than 0. |

### Cache

tscca stores the measured values of each file and reuses them while the content of the file and the version of tscca stay the same.
Files that cannot be parsed are not cached.
`--clear-cache` deletes only the files that the cache wrote.

Add `.tscca.cache/` to your `.gitignore`.
Commit `.tscca/baseline/`, so that everyone compares with the same baseline.

### Exclude patterns

`excludeFilePatterns` are matched against the file path as tscca prints it, relative to the current directory and with forward slashes.

`excludePatterns` are matched against `Class::method` for class members and `path/to/file.ts::function` for other functions.

```json
{
  "cognitive": {
    "excludeFilePatterns": ["\\.test\\.ts$", "^dist/"],
    "excludePatterns": ["::constructor$", "Repository::"]
  }
}
```

### `@cca-ignore`

A comment that contains `@cca-ignore` directly before a function, class or class member leaves it out.
On a class, it leaves out all of its members.

```ts
// @cca-ignore
export function generated() {}
```

## Baseline

A baseline is a saved result that later runs compare with.

```bash
npx tscca analyse src --generate-baseline
```

This writes `.tscca/baseline/baseline-<date>_<time>.json` (UTC) after the report.
It contains all analysed functions, also those below the threshold.
It never replaces an existing file.
Without `--baseline`, the next run compares with the latest file in that directory, judged by the date and time in the file name.

After a change to the example above, `npx tscca analyse src --coverage-lcov lcov.info` prints:

```txt
Config: built-in
Cache: enabled

Found 1 file. Starting analysis.

Auto-detected latest baseline file: baseline-2026-12-22_16-34-49.json

Class: Checkout
File: src/order.ts
┌─────────────┬────────┬───────────┬─────────┬───────────┬──────────┬───────┬────────────┬───────────┬────────────┬──────────┐
│ Method Name │ Lines  │ Arguments │ Returns │ Variables │ Property │ If    │ If Nesting │ Else      │ Cognitive  │ Line     │
│             │        │           │         │           │ Accesses │       │ Level      │           │ Complexity │ Coverage │
├─────────────┼────────┼───────────┼─────────┼───────────┼──────────┼───────┼────────────┼───────────┼────────────┼──────────┤
│ total       │ 18 (0) │ 3 (0)     │ 1 (0)   │ 2 (0)     │ 3 (0)    │ 3 (0) │ 3 (1.099)  │ 2 (0.693) │ 1.792      │ 72.22%   │
│             │        │           │         │           │          │       │ Δ +0.405   │           │ Δ +0.406   │          │
└─────────────┴────────┴───────────┴─────────┴───────────┴──────────┴───────┴────────────┴───────────┴────────────┴──────────┘
```

A line with `Δ` shows the change of a value's weight or score since the baseline.
Functions that the baseline does not know have no such line.
Functions are matched by file path, class and name, and functions with the same name in one file are paired in source order.
File paths are stored relative to the current directory, so run tscca from the same directory each time.

With both `--baseline` and `--generate-baseline`, tscca compares first and then writes the new file.
If some files cannot be analysed, the new baseline lacks their functions, and tscca warns about it.
No baseline is written when no source files are found.
A warning also appears when the baseline was made with other `metrics` settings.

The format is described in [`schemas/baseline.json`](schemas/baseline.json).

## Coverage

With a coverage report, tscca adds a column with the share of covered lines of each function.
It reads Clover, Cobertura and LCOV reports, and you can give only one of them per run.

Create a report with your test runner:

| Tool                | Command                                                                                               | Report               |
| ------------------- | ----------------------------------------------------------------------------------------------------- | -------------------- |
| Vitest              | `npx vitest run --coverage --coverage.reporter=lcov`                                                  | `coverage/lcov.info` |
| Jest                | `npx jest --coverage --coverageReporters=lcov`                                                        | `coverage/lcov.info` |
| c8                  | `npx c8 --reporter=lcov npm test`                                                                     | `coverage/lcov.info` |
| nyc                 | `npx nyc --reporter=lcov npm test`                                                                    | `coverage/lcov.info` |
| Node.js test runner | `node --test --experimental-test-coverage --test-reporter=lcov --test-reporter-destination=lcov.info` | `lcov.info`          |

Vitest, Jest, c8 and nyc also write `clover` and `cobertura` reports when you name that reporter instead of `lcov`.

```bash
npx tscca analyse src --coverage-lcov coverage/lcov.info
```

A file of the report is matched by its path.
Relative paths are resolved against the source directories that a Cobertura report names, and against the current directory.
If no path is equal, for example because the report was made on another machine, tscca takes the entry whose path ends with the path of the analysed file.
It does so only if exactly one entry fits, and ignores entries for files that exist at their own path.

The coverage of a function is the share of its executable lines, from its first to its last line, that ran at least once.
`N/A` means that the report does not know the file or has no executable line in the function.
tscca warns when some analysed files are not in the report.
If no function has a value, the column is left out.

## Reports

A report is a file with the results, for people or for other tools.
Give both `--report-type` and `--report-file`:

```bash
npx tscca analyse src --report-type json --report-file report.json
```

| Type                 | Use                                                  | Functions in the report         |
| -------------------- | ---------------------------------------------------- | ------------------------------- |
| `json`               | Read the results with your own scripts.              | All                             |
| `csv`                | Open the results in a spreadsheet.                   | All                             |
| `html`               | Read the results in a browser. One file, no scripts. | As in the console               |
| `markdown`           | Post the results in a pull request or a job summary. | As in the console               |
| `checkstyle`         | Tools that read Checkstyle XML.                      | Above the threshold             |
| `junit`              | Test result views of CI systems.                     | All, failed above the threshold |
| `sarif`              | GitHub code scanning and other SARIF viewers.        | Above the threshold             |
| `gitlab-codequality` | GitLab Code Quality.                                 | Above the threshold             |
| `github-actions`     | Annotations in GitHub Actions.                       | Above the threshold             |

"As in the console" means that `showOnlyMethodsExceedingThreshold` applies.
The order follows `--sort-by`, and the values contain the [baseline](#baseline) changes and the [coverage](#coverage) when you use them.

`checkstyle`, `sarif` and `github-actions` rate a function as `warning`, and as `error` from twice the threshold on.
`gitlab-codequality` uses `minor`, `major` from 1.5 times the threshold, `critical` from 2 times and `blocker` from 3 times.

### What the console shows

With a report, tscca does not print the table.
It still prints the header, parse errors, warnings and baseline messages, and then the path of the report:

```txt
Config: built-in
Cache: enabled

Found 2 files. Starting analysis.

Report written to report.json
```

The directory of the report file must exist.
An existing file is replaced.
tscca checks the type and the file before the analysis starts.
If the content cannot be created, the file stays as it was.
If no source files are found, tscca writes an empty report that is still valid, because CI steps expect the file.

### JSON

The report of `analyse` is an object with `createdAt`, `version`, `scoreThreshold` and a flat list `functions`.
One entry, with some values left out here:

```json
{
  "file": "src/order.ts",
  "class": "Checkout",
  "method": "total",
  "line": 8,
  "endLine": 22,
  "score": 1.386,
  "counts": { "lineCount": 15, "argCount": 3 },
  "weights": { "lineCount": 0, "argCount": 0 },
  "cyclomatic": { "complexity": 6, "riskLevel": "medium" },
  "halstead": { "volume": 125.815, "difficulty": 7.813, "effort": 982.929 },
  "understandability": { "complexity": 9, "riskLevel": "medium" },
  "coverage": null,
  "deltas": null
}
```

`class` is `null` for a function outside of a class.
`coverage` is a share from 0 to 1, or `null`.
`deltas` is `null` without a baseline value, and otherwise has `score`, `cyclomatic`, `understandability`, `halstead` and `weights`.

The report of `churn` is an object with `createdAt`, `version` and a list `entries`:

```json
{
  "file": "src/order.ts",
  "class": "Checkout",
  "score": 1.386,
  "timesChanged": 12,
  "churn": 16.632,
  "coverage": 0.867,
  "riskChurn": 2.218,
  "riskLevel": "low"
}
```

`coverage`, `riskChurn` and `riskLevel` are `null` without a coverage report.

### CSV

The files use commas, have a header line, and quote cells that contain a comma, a quote or a line break.
The `Class` column holds the file path for functions outside of classes.
Coverage is a share from 0 to 1, and a value that is not known is an empty cell.
Names are written as they are in the code, so do not open a CSV file of untrusted code in a spreadsheet that runs formulas.

## Churn

Churn shows where complex code changes often, which is usually the best place to start refactoring.

```bash
npx tscca churn src
npx tscca churn src --coverage-lcov coverage/lcov.info
```

The second command prints, for example:

```txt
Config: built-in
Cache: enabled

Found 3 files. Starting analysis.

┌───────────┬──────────────────┬───────┬────────┬────────────┬───────────────┬──────────┬────────────┐
│ Class     │ File             │ Score │ Churn  │ Risk Churn │ Times Changed │ Coverage │ Risk Level │
├───────────┼──────────────────┼───────┼────────┼────────────┼───────────────┼──────────┼────────────┤
│ Checkout  │ src/order.ts     │ 1.386 │ 16.632 │ 2.218      │ 12            │ 86.67%   │ LOW        │
│ Paginator │ src/paginator.ts │ 2.662 │ 10.648 │ 10.648     │ 4             │ 0.00%    │ MEDIUM     │
└───────────┴──────────────────┴───────┴────────┴────────────┴───────────────┴──────────┴────────────┘
```

Without a coverage report, the columns `Risk Churn`, `Coverage` and `Risk Level` are missing.

### How it is calculated

- `Score` is the sum of the cognitive complexity scores of the functions.
- `Times Changed` is the number of commits since `--since` that changed the file.
  Merge commits are not counted.
  A renamed file starts again at its new name, and uncommitted changes and untracked files count 0.
- `Churn` is `Times Changed` × `Score`.
- `Risk Churn` is `Churn` × (1 − coverage).
  Code that the coverage report does not know counts as not covered.

The risk level uses `Churn` and coverage:

| Level      | Churn        | Coverage  |
| ---------- | ------------ | --------- |
| `CRITICAL` | more than 30 | below 50% |
| `HIGH`     | more than 20 | below 70% |
| `MEDIUM`   | more than 10 | below 80% |
| `LOW`      | all other    |           |

### Classes and modules

Each class is one entry.
The functions of a file that are outside of classes are one more entry, a module, shown as `(module)`.
git counts changes per file, so all entries of one file have the same `Times Changed`.

The table and the Markdown report leave out entries with a churn of 0.
The JSON, CSV and HTML reports contain all entries, and the SVG treemap shows those with churn.

### Options

| Option                        | Description                                                                                               |
| ----------------------------- | --------------------------------------------------------------------------------------------------------- |
| `-c`, `--config <file>`       | Configuration file, as for `analyse`. `excludeFilePatterns` and `excludePatterns` apply.                  |
| `-s`, `--since <date>`        | Count commits since this date, as `YYYY-MM-DD` or a phrase such as `"6 months ago"`. Default: 2000-01-01. |
| `-r`, `--report-type <type>`  | `json`, `csv`, `html`, `markdown`, `svg-treemap` or a custom type.                                        |
| `-f`, `--report-file <file>`  | The file for the report.                                                                                  |
| `--coverage-clover <file>`    | Add coverage and risk from a Clover report.                                                               |
| `--coverage-cobertura <file>` | Add coverage and risk from a Cobertura report.                                                            |
| `--coverage-lcov <file>`      | Add coverage and risk from an LCOV report.                                                                |
| `--clear-cache`               | Delete the cached results before the analysis.                                                            |
| `--debug`                     | Print timings and counts.                                                                                 |
| `-h`, `--help`                | Show help.                                                                                                |

Churn needs git and the history of the repository.
In a shallow clone the counts are too low, and tscca warns about it.
In CI, fetch the full history, for example with `fetch-depth: 0`.

## Custom reporters

A custom reporter is a module of your own that creates the content of a report.
Name it in the configuration, under `cognitive` for `analyse` or under `churn`:

```json
{
  "cognitive": {
    "customReporters": {
      "cognitive": { "worst": "./tools/worst.ts" }
    }
  }
}
```

```bash
npx tscca analyse src --report-type worst --report-file worst.txt
```

The path of the module is relative to the configuration file.
A custom type must not have the name of a built-in type.
The module is loaded only when you ask for its type.

**Security: tscca executes the configured module with your permissions.**
Check the configuration of code that you do not trust, for example in a pull request from a fork, before you run tscca with a custom type.

The default export is a function that gets the items and a context, and returns a string or a promise of a string:

```ts
type Reporter<Item> = (items: readonly Item[], context: ReportContext) => string | Promise<string>;

interface ReportContext {
  config: object; // the settings of the configuration, with the defaults filled in
  version: string; // version of tscca
  createdAt: Date;
}

type Scope = { kind: 'class'; name: string } | { kind: 'module' };

// The items of `analyse`
interface ScoredMethod {
  file: string;
  scope: Scope;
  method: string;
  line: number;
  endLine: number;
  counts: Record<MetricName, number>;
  weights: Record<MetricName, number>;
  score: number;
  cyclomatic: { complexity: number; riskLevel: RiskLevel };
  halstead: { volume: number; difficulty: number; effort: number };
  understandability: { complexity: number; riskLevel: RiskLevel };
  coverage?: number; // 0 to 1
  deltas?: {
    score: number;
    cyclomatic: number;
    understandability: number;
    halstead: { volume: number; difficulty: number; effort: number };
    weights: Record<MetricName, number>;
  };
}

// The items of `churn`
interface ChurnMetrics {
  file: string;
  scope: Scope;
  score: number;
  timesChanged: number;
  churn: number;
  risk?: { coverage: number; churn: number; level: 'low' | 'medium' | 'high' | 'critical' };
}

type RiskLevel = 'low' | 'medium' | 'high' | 'very_high';
```

`MetricName` is one of the keys of `metrics` in the [configuration](#configuration), such as `lineCount`.
`analyse` passes all functions after sorting, so apply `scoreThreshold` yourself.
`churn` passes all classes and modules, highest churn first.

This is `tools/worst.ts`, which lists the ten most complex functions:

```ts
interface Item {
  file: string;
  scope: { kind: 'class'; name: string } | { kind: 'module' };
  method: string;
  line: number;
  score: number;
}

interface Context {
  config: { scoreThreshold: number };
  version: string;
  createdAt: Date;
}

export default function worstFunctions(items: readonly Item[], context: Context): string {
  const { scoreThreshold } = context.config;
  const rows = items
    .filter((item) => item.score > scoreThreshold)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, 10)
    .map((item) => {
      const name = item.scope.kind === 'class' ? `${item.scope.name}.${item.method}` : item.method;
      return `${item.score}\t${name}\t${item.file}:${item.line}`;
    });
  return [`Functions above ${scoreThreshold}:`, ...rows, ''].join('\n');
}
```

For the example in [Quick start](#quick-start), `worst.txt` contains:

```txt
Functions above 0.5:
1.386	Checkout.total	src/order.ts:8
```

The module can be a `.js`, `.mjs`, `.cjs`, `.ts`, `.mts` or `.cts` file.
Node.js runs TypeScript by removing the types, so enums, namespaces with code, parameter properties and `tsconfig.json` path aliases do not work.
Import types with `import type`.

## CI integration

tscca always exits with 0 when functions exceed the threshold.
To fail a job, check a report, as in the first example.

### GitHub Actions

This workflow shows annotations, uploads the results to code scanning and writes a job summary.
Replace `<version>` with a [release](https://github.com/floriankraemer/cognitive-code-analysis-js-ts/releases) of tscca.

```yaml
name: Cognitive complexity

on: pull_request

permissions:
  contents: read
  security-events: write

jobs:
  tscca:
    runs-on: ubuntu-latest
    env:
      TSCCA_VERSION: "<version>"
    steps:
      - uses: actions/checkout@v7

      - uses: actions/setup-node@v7
        with:
          node-version: "24"

      - name: Install tscca
        run: npm install --no-save "https://github.com/floriankraemer/cognitive-code-analysis-js-ts/releases/download/$TSCCA_VERSION/tscca-$TSCCA_VERSION.tgz"

      - name: Annotations
        run: |
          npx tscca analyse src --report-type github-actions --report-file annotations.txt
          cat annotations.txt

      - name: SARIF report
        run: npx tscca analyse src --report-type sarif --report-file tscca.sarif

      - uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: tscca.sarif

      - name: Job summary
        run: |
          npx tscca analyse src --report-type markdown --report-file tscca.md
          cat tscca.md >> "$GITHUB_STEP_SUMMARY"

      # Optional: fails the job when a function exceeds the threshold.
      - name: Check the threshold
        run: test ! -s annotations.txt
```

GitHub shows only a limited number of annotations per step.
Code scanning is free for public repositories and needs GitHub Code Security for private ones.

To post the Markdown report as a comment instead, add `pull-requests: write` to the permissions and this step.
It does not work for pull requests from forks, whose token cannot write.

```yaml
- name: Comment on the pull request
  env:
    GH_TOKEN: ${{ github.token }}
    PR: ${{ github.event.pull_request.number }}
  run: gh pr comment "$PR" --body-file tscca.md
```

### Only changed files

Fetch the history with `fetch-depth: 0` in the checkout step, and pass the changed files to tscca:

```yaml
- uses: actions/checkout@v7
  with:
    fetch-depth: 0

# ... set up Node and install tscca as above

- name: Analyse the changed files
  env:
    BASE: ${{ github.base_ref }}
  run: |
    mapfile -d '' files < <(git diff -z --name-only --diff-filter=d "origin/$BASE...HEAD" -- \
      '*.ts' '*.tsx' '*.mts' '*.cts' '*.js' '*.jsx' '*.mjs' '*.cjs')
    if (( ${#files[@]} == 0 )); then exit 0; fi
    npx tscca analyse --report-type github-actions --report-file annotations.txt -- "${files[@]}"
    cat annotations.txt
```

The array keeps paths with spaces in one piece, and `--` keeps a path that starts with `-` from being read as an option.
tscca splits each argument at commas, so a file with a comma in its name does not work this way.

### Churn in CI

```yaml
- uses: actions/checkout@v7
  with:
    fetch-depth: 0

# ... set up Node and install tscca as above

- run: npx tscca churn src --report-type html --report-file churn.html

- uses: actions/upload-artifact@v7
  with:
    name: churn
    path: churn.html
```

### GitLab Code Quality

```yaml
code_quality:
  image: node:24
  variables:
    TSCCA_VERSION: "<version>"
  script:
    - npm install --no-save "https://github.com/floriankraemer/cognitive-code-analysis-js-ts/releases/download/$TSCCA_VERSION/tscca-$TSCCA_VERSION.tgz"
    - npx tscca analyse src --report-type gitlab-codequality --report-file gl-code-quality-report.json
  artifacts:
    reports:
      codequality: gl-code-quality-report.json
```

For `churn` in GitLab CI, set the variable `GIT_DEPTH: 0`.

## Score

For each enabled metric whose value is above its threshold, the weight is:

```txt
ln(1 + (value - threshold) / scale)
```

A value at or below the threshold has the weight 0.
The cognitive complexity score is the sum of the weights, rounded to three decimal places.

## Which functions are measured

Each of these gets its own row:

- function declarations
- functions and arrow functions bound to a variable, an assignment or an object property
- object methods, getters and setters, named with their path, such as `api.get`
- class methods, constructors, getters, setters, private methods and class fields that hold a function
- a function passed to a call whose result is bound, such as `const View = memo(() => null)`, named `View`
- an anonymous default export, named `default`
- named function expressions

Functions inside a TypeScript namespace are prefixed with its name.

A function that is nested inside a measured function, such as a callback, has no row of its own.
It counts towards the outer function.

Not measured:

- code at the top level of a module
- anonymous functions that nothing gives a name, such as a callback passed directly to `app.get()` or an immediately invoked function (functions declared inside them are measured)
- classes declared inside a function, which also do not count towards that function
- anonymous classes that nothing gives a name
- class static blocks
- declarations without a body, such as overload signatures and abstract methods

TypeScript types are never counted.

## Metrics

### Metrics of the score

| Column            | Counting rule                                                                                                                                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lines             | Lines from the first to the last line of the function, including the decorators of a method.                                                                                                                      |
| Arguments         | Parameters, without a TypeScript `this` parameter.                                                                                                                                                                |
| Returns           | `return` statements, including those of nested functions. The expression body of an arrow function is not a return.                                                                                               |
| Variables         | Distinct names declared inside the function: variables, `catch` bindings, and names and parameters of nested functions. `this` counts as one if used. Names equal to a parameter of the function are not counted. |
| Property Accesses | Distinct property names read or written with a dot, such as `a.b`. A called method (`a.b()`) and computed access (`a[b]`) do not count.                                                                           |
| If                | `if` statements. An `else if` is not counted here.                                                                                                                                                                |
| If Nesting Level  | The deepest nesting of `if` statements. An `else if` does not add a level.                                                                                                                                        |
| Else              | Every `else` and every `else if`.                                                                                                                                                                                 |

Ternaries, `switch`, loops and logical operators do not affect the score.

### Cyclomatic complexity

The value starts at 1.
Each `if`, `for`, `for...in`, `for...of`, `while`, `do`, `switch`, `case`, `catch`, ternary, `&&` and `||` adds 1.
`default` and `??` add nothing.

### Understandability

This follows the idea of Sonar's cognitive complexity.

- `if`, ternary, `switch`, loops and `catch` add 1 plus the current nesting level, and nest their content one level deeper.
- Nested functions add nothing, but nest their content one level deeper.
- `else` and `else if` add 1.
- A sequence of the same logical operator (`&&` or `||`) adds 1.
- A `break` or `continue` with a label adds 1.
- Recursion adds 1, once. Only calls such as `name()` and `this.name()` are detected.

Cyclomatic complexity and understandability are rated `low` up to 5, `medium` up to 10, `high` up to 15 and `very_high` above.

### Halstead

- Operators: binary and logical operators, `=` (also in a variable declaration with a value), function calls and method calls.
  Each operator symbol is one distinct operator, all function calls are one, and all method calls are one.
- Operands: variable names, `this`, strings, numbers, big integers and template literals without placeholders.
  Property names, names of called functions, class names after `new` and labels are not operands.
- Not counted: unary, update and compound assignment operators, ternaries, `new`, keywords, `true`, `false`, `null` and regular expressions.

With `N` as all operators and operands, `n` as the distinct ones, `n1` as distinct operators, `n2` as distinct operands and `N2` as all operands:

```txt
volume     = N * log2(n)
difficulty = (n1 / 2) * (N2 / n2)
effort     = difficulty * volume
```

## Differences to the PHP version

- tscca also measures functions outside of classes.
- Variables are counted by their declaration.
  A variable from an outer scope or an import that the function only reads is not counted.
- A constant or static member read as `Foo.BAR` counts as a property access, while PHP does not count `Foo::BAR`.
  Such functions can score slightly higher than in PHP.
- The configuration is JSON (`tscca.json`), not YAML.
- File paths are printed relative to the current directory.
- Baseline files have their own format and cannot be exchanged with the PHP version.
- The latest baseline is chosen by the date and time in its name, not by the modification time of the file.
- The cache recognises a file by its content, not by its modification time.
- LCOV coverage reports are supported.
- The coverage of a function is calculated from the lines in the report.
- `init` writes the default settings of tscca, which list only functions above the threshold, while the `init` of the PHP version turns that filter off.
  It also asks about understandability.
- A file without a class is shown as a module table.
- Reports have their own layouts, and the JSON report is a flat list of functions.
- Custom reporters are JavaScript or TypeScript modules that export one function.
- `churn` has no `--vcs` option, because only git is supported.
  It also reads LCOV coverage reports, and it has module entries for functions outside of classes.

Not ported on purpose:

- the performance settings of the PHP version
- `csvAppendIfCountColumns`
- `skipHiddenMetrics`, because calculating the hidden metrics takes no measurable time in tscca

## Development

```bash
npm ci
node src/bin.ts analyse src
npm run check
```

Node.js runs the TypeScript sources directly.

| Script                 | Description                                                       |
| ---------------------- | ----------------------------------------------------------------- |
| `npm run check`        | Lint, type check, build and test with coverage.                   |
| `npm run lint`         | Check formatting and lint rules, including complexity limits.     |
| `npm run format`       | Fix formatting and safe lint findings.                            |
| `npm run typecheck`    | Check types.                                                      |
| `npm run build`        | Compile to `dist`.                                                |
| `npm test`             | Run the tests.                                                    |
| `npm run coverage`     | Run the tests and require 85% line, branch and function coverage. |
| `npm run test:package` | Pack the tarball, install it into an empty project and run it.    |

## Releasing

Push a version tag without a `v` prefix:

```bash
git tag 0.1.0
git push origin 0.1.0
```

The workflow in `.github/workflows/release.yml` runs the CI checks and creates a draft GitHub release with the tarball.
A maintainer publishes the draft.
Nothing is published to npm.

## License

[GPL-3.0-only](LICENSE)
