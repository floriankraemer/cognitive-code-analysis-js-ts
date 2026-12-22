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

Not ported yet:

- report files (JSON, CSV, HTML and others) and custom reporters
- churn analysis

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
