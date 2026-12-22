import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, type TestContext, test } from 'node:test';
import {
  commit,
  git,
  json,
  order,
  statistic,
  tableRows,
  temporaryDirectory,
  temporaryRepository,
  tscca,
  write,
} from '../support/e2e.ts';

const HEADER = 'Config: built-in\nCache: enabled\n\n';

/** A function with six arguments scores ln(1 + (6 - 4)) = 1.099. */
const six = (name: string) => `export function ${name}(a, b, c, d, e, f) {}\n`;
const BOX = `export class Box {\n  fill(a, b, c, d, e, f) {}\n}\n${six('open')}`;

/**
 * | file          | commits | score | churn |
 * | src/order.ts  | 3       | 1.386 | 4.158 |
 * | src/box.ts    | 2       | 1.099 | 2.198 | for the class and for the module
 * | src/flat.ts   | 1       | 0     | 0     |
 * | src/new.ts    | 0       | 1.099 | 0     | untracked
 */
function project(t: TestContext, files: Record<string, string> = {}): string {
  const directory = temporaryRepository(t, {
    'src/order.ts': order.before,
    'src/box.ts': BOX,
    'src/flat.ts': 'export const one = () => 1;\n',
    ...files,
  });
  commit(directory, { 'src/order.ts': `${order.before}// 2\n`, 'src/box.ts': `${BOX}// 2\n` });
  commit(directory, { 'src/order.ts': `${order.before}// 3\n` }, '2024-09-01T12:00:00Z');
  write(directory, { 'src/new.ts': six('fresh') });
  return directory;
}

function churn(directory: string, ...options: string[]) {
  return tscca(['churn', 'src', ...options], directory);
}

const TABLE = [
  ['Class', 'File', 'Score', 'Churn', 'Times Changed'],
  ['Checkout', 'src/order.ts', '1.386', '4.158', '3'],
  ['(module)', 'src/box.ts', '1.099', '2.198', '2'],
  ['Box', 'src/box.ts', '1.099', '2.198', '2'],
];

const sorted = (rows: string[][]) => rows.map((row) => row.join(' ')).sort();

describe('churn table', () => {
  test('ranks classes and modules by commits and score', (t) => {
    const { status, stdout, stderr } = churn(project(t));

    assert.deepEqual({ status, stderr }, { status: 0, stderr: '' });
    assert.ok(stdout.startsWith(`${HEADER}Found 4 files. Starting analysis.\n\n┌`), stdout);
    const rows = tableRows(stdout);
    assert.deepEqual(rows.slice(0, 2), TABLE.slice(0, 2));
    assert.deepEqual(sorted(rows), sorted(TABLE));
  });

  test('from a subdirectory the files are named from there', (t) => {
    const { stdout } = tscca(['churn', '.'], join(project(t), 'src'));

    const [, first] = tableRows(stdout);
    assert.deepEqual(first, ['Checkout', 'order.ts', '1.386', '4.158', '3']);
  });

  const since = [
    { args: ['--since', '2024-07-01'], changed: '1' },
    { args: ['-s', '2024-09-01'], changed: '1' },
    { args: ['--since', 'August 1 2024'], changed: '1' },
    { args: ['--since', '1970-01-01'], changed: '3' },
    { args: ['--since', 'never'], changed: '3' },
  ];
  for (const { args, changed } of since) {
    test(args.join(' '), (t) => {
      const { status, stdout } = churn(project(t), ...args);

      assert.equal(status, 0);
      const row = tableRows(stdout).find(([name]) => name === 'Checkout');
      assert.equal(row?.[4], changed);
    });
  }

  test('an unknown date fails before the analysis', (t) => {
    const result = churn(project(t), '--since', 'soon');

    const message = 'Invalid date "soon": use YYYY-MM-DD or a phrase such as "2 weeks ago".\n';
    assert.deepEqual(result, { status: 1, stdout: '', stderr: message });
  });

  test('config excludes apply', (t) => {
    const config = { excludeFilePatterns: ['order'], excludePatterns: ['^Box::'] };
    const directory = project(t, { 'tscca.json': JSON.stringify({ cognitive: config }) });

    const { stdout } = churn(directory);

    assert.deepEqual(tableRows(stdout).slice(1), [TABLE[2]]);
  });

  const nothing = [
    {
      title: 'no commits since the date',
      args: ['--since', '2999-01-01'],
      files: { 'src/a.ts': six('a') },
      message: 'No analysed function is in a file with commits since 2999-01-01.\n',
    },
    {
      title: 'changed files without any complexity',
      args: [],
      files: { 'src/a.ts': 'export const one = () => 1;\n' },
      message: 'No churn: all changed classes and modules have a cognitive complexity of 0.\n',
    },
    {
      title: 'no functions',
      args: [],
      files: { 'src/a.ts': 'export const answer = 42;\n' },
      message: 'No functions found.\n',
    },
  ];
  for (const { title, args, files, message } of nothing) {
    test(title, (t) => {
      const result = churn(temporaryRepository(t, files), ...args);

      const stdout = `${HEADER}Found 1 file. Starting analysis.\n\n${message}`;
      assert.deepEqual(result, { status: 0, stdout, stderr: '' });
    });
  }

  test('a repository without commits has no changes', (t) => {
    const directory = temporaryDirectory(t, { 'src/a.ts': six('a') });
    git(directory, ['init', '--quiet']);

    const { status, stdout, stderr } = churn(directory);

    assert.deepEqual({ status, stderr }, { status: 0, stderr: '' });
    assert.match(stdout, /No analysed function is in a file with commits since 2000-01-01\.\n$/);
  });

  test('outside of a repository it fails', (t) => {
    const directory = temporaryDirectory(t, { 'src/a.ts': six('a') });

    const { status, stdout, stderr } = churn(directory);

    assert.deepEqual({ status, stdout }, { status: 1, stdout: '' });
    assert.match(stderr, /^Not a git repository: .+src\n$/);
  });

  test('without git it fails', (t) => {
    const result = tscca(['churn', 'src'], project(t), { PATH: '' });

    const message = 'Git is not installed; the churn command needs it.\n';
    assert.deepEqual(result, { status: 1, stdout: '', stderr: message });
  });

  test('a shallow clone is warned about', (t) => {
    const origin = project(t);
    const clone = temporaryDirectory(t);
    git(clone, ['clone', '--quiet', '--depth', '1', `file://${origin}`, '.']);

    const { status, stdout, stderr } = churn(clone);

    assert.equal(status, 0);
    assert.match(
      stderr,
      /^Warning: Shallow clone, so the change counts are incomplete: .+\. Fetch the full history, for example with "fetch-depth: 0"\.\n$/,
    );
    const row = tableRows(stdout).find(([name]) => name === 'Checkout');
    assert.equal(row?.[4], '1');
  });

  test('it shares the cache with analyse', (t) => {
    const directory = project(t);
    assert.equal(tscca(['analyse', 'src'], directory).status, 0);

    const { stdout } = churn(directory, '--debug');

    assert.equal(statistic(stdout, 'Files from cache'), 4);
    assert.match(stdout, /^ +Count changes: \d+\.\d{3}s$/m);
  });
});

/** One class per file with ten functions of 1.099, committed as often as its number says. */
const RISKS = [
  {
    name: 'Critical',
    commits: 3,
    covered: false,
    churn: '32.97',
    risk: '32.97',
    level: 'CRITICAL',
  },
  { name: 'High', commits: 2, covered: false, churn: '21.98', risk: '21.98', level: 'HIGH' },
  { name: 'Medium', commits: 1, covered: false, churn: '10.99', risk: '10.99', level: 'MEDIUM' },
  { name: 'Low', commits: 1, covered: true, churn: '10.99', risk: '0', level: 'LOW' },
];

const methods = Array.from({ length: 10 }, (_, index) => `  m${index}(a, b, c, d, e, f) {}\n`);
const source = (name: string) => `export class ${name} {\n${methods.join('')}}\n`;
const hits = (covered: boolean) => (covered ? 1 : 0);

const FORMATS = [
  {
    option: '--coverage-lcov',
    content: RISKS.map(
      ({ name, covered }) => `SF:src/${name}.ts\nDA:2,${hits(covered)}\nend_of_record\n`,
    ).join(''),
  },
  {
    option: '--coverage-clover',
    content: `<coverage><project>${RISKS.map(
      ({ name, covered }) =>
        `<file name="src/${name}.ts"><line num="2" type="stmt" count="${hits(covered)}"/></file>`,
    ).join('')}</project></coverage>`,
  },
  {
    option: '--coverage-cobertura',
    content: `<coverage><packages><package><classes>${RISKS.map(
      ({ name, covered }) =>
        `<class filename="src/${name}.ts"><lines><line number="2" hits="${hits(covered)}"/></lines></class>`,
    ).join('')}</classes></package></packages></coverage>`,
  },
];

describe('churn with coverage', () => {
  function risky(t: TestContext, coverage: string): string {
    const directory = temporaryRepository(t, { coverage });
    for (let round = 0; round < 3; round += 1) {
      const changed = RISKS.filter(({ commits }) => commits > round);
      const files = changed.map(({ name }) => [
        `src/${name}.ts`,
        source(name) + '\n'.repeat(round),
      ]);
      commit(directory, Object.fromEntries(files));
    }
    return directory;
  }

  for (const { option, content } of FORMATS) {
    test(`${option} adds the coverage and the risk level`, (t) => {
      const { status, stdout, stderr } = churn(risky(t, content), option, 'coverage');

      assert.deepEqual({ status, stderr }, { status: 0, stderr: '' });
      const expected = RISKS.map(({ name, commits, covered, churn, risk, level }) => {
        const coverage = covered ? '100.00%' : '0.00%';
        return [name, `src/${name}.ts`, '10.99', churn, risk, `${commits}`, coverage, level];
      });
      assert.deepEqual(sorted(tableRows(stdout).slice(1)), sorted(expected));
    });
  }
});

describe('churn reports', () => {
  const reports = [
    {
      type: 'json',
      check: (content: string) => {
        const { entries } = JSON.parse(content);
        assert.equal(entries.length, 5);
        assert.deepEqual(entries[0], {
          file: 'src/order.ts',
          class: 'Checkout',
          score: 1.386,
          timesChanged: 3,
          churn: 4.158,
          coverage: null,
          riskChurn: null,
          riskLevel: null,
        });
      },
    },
    {
      type: 'csv',
      check: (content: string) => {
        const lines = content.split('\n');
        assert.deepEqual(lines.slice(0, 2), [
          'Class,File,Score,Churn,Times Changed',
          'Checkout,src/order.ts,1.386,4.158,3',
        ]);
        assert.ok(lines.includes('src/new.ts,src/new.ts,1.099,0,0'), content);
        assert.equal(lines.length, 7);
      },
    },
    {
      type: 'html',
      check: (content: string) => {
        assert.match(content, /^<!DOCTYPE html>[\s\S]+<\/html>\n$/);
        assert.match(content, />5 entries, highest churn first\./);
        assert.match(content, />Checkout<[\s\S]+4\.158/);
      },
    },
    {
      type: 'markdown',
      check: (content: string) => {
        assert.match(content, /^\| Checkout \| src\/order\.ts \| 1\.386 \| 4\.158 \| 3 \|$/m);
        assert.doesNotMatch(content, /new\.ts|flat\.ts/);
      },
    },
    {
      type: 'svg-treemap',
      check: (content: string) => {
        assert.match(content, /<svg [\s\S]+<\/svg>\n$/);
        assert.equal(content.match(/<rect class="tile"/g)?.length, 3);
      },
    },
  ];
  for (const { type, check } of reports) {
    test(`${type} is written instead of the table`, (t) => {
      const directory = project(t);

      const result = churn(directory, '-r', type, '-f', 'out');

      const stdout = `${HEADER}Found 4 files. Starting analysis.\n\nReport written to out\n`;
      assert.deepEqual(result, { status: 0, stdout, stderr: '' });
      check(readFileSync(join(directory, 'out'), 'utf8'));
    });

    test(`${type} without source files needs no repository`, (t) => {
      const directory = temporaryDirectory(t, { 'src/types.d.ts': 'export {};\n' });

      const result = churn(directory, '-r', type, '-f', 'out');

      const stdout = `${HEADER}No source files found.\nReport written to out\n`;
      assert.deepEqual(result, { status: 0, stdout, stderr: '' });
      assert.ok(readdirSync(directory).includes('out'));
      assert.notEqual(readFileSync(join(directory, 'out'), 'utf8'), '');
    });
  }

  test('the report has the date filter applied', (t) => {
    const directory = project(t);

    churn(directory, '--since', '2024-07-01', '-r', 'json', '-f', 'out');

    const [first] = json(directory, 'out').entries;
    assert.deepEqual([first.class, first.timesChanged], ['Checkout', 1]);
  });
});
