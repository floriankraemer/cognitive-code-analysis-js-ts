import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, type TestContext, test } from 'node:test';
import { json, order, statistic, temporaryDirectory, tscca, write } from '../support/e2e.ts';

const HEADER = 'Config: built-in\nCache: enabled\n\n';
const SIX = 'export function six(a, b, c, d, e, f) {}\n';

const read = (directory: string, file: string) => readFileSync(join(directory, file), 'utf8');

const project = (t: TestContext, files: Record<string, string> = {}) =>
  temporaryDirectory(t, { 'src/order.ts': order.before, ...files });

function report(directory: string, type: string, ...options: string[]) {
  const args = ['analyse', 'src', '--report-type', type, '--report-file', 'out', ...options];
  return tscca(args, directory);
}

const python = spawnSync('python3', ['-I', '-c', 'import xml.dom.minidom']).status === 0;

function assertWellFormedXml(content: string): void {
  if (!python) {
    return;
  }
  const parse = 'import sys, xml.dom.minidom; xml.dom.minidom.parseString(sys.stdin.buffer.read())';
  const { status, stderr } = spawnSync('python3', ['-I', '-c', parse], {
    input: content,
    encoding: 'utf8',
  });
  assert.equal(status, 0, stderr);
}

/** `Checkout.total` scores 1.386 in line 8, which is more than twice the threshold of 0.5. */
const TYPES: { type: string; full: (content: string) => void; empty: (content: string) => void }[] =
  [
    {
      type: 'json',
      full: (content) => {
        const [entry] = JSON.parse(content).functions;
        assert.deepEqual(
          [entry.file, entry.class, entry.method, entry.line, entry.endLine, entry.score],
          ['src/order.ts', 'Checkout', 'total', 8, 22, 1.386],
        );
      },
      empty: (content) => assert.deepEqual(JSON.parse(content).functions, []),
    },
    {
      type: 'csv',
      full: (content) => assert.match(content, /^Checkout,total,15,.*,1\.386,src\/order\.ts,8,$/m),
      empty: (content) => assert.match(content, /^Class,Method,[^\n]+,Coverage\n$/),
    },
    {
      type: 'html',
      full: (content) => {
        assert.match(content, /^<!doctype html>[\s\S]+<\/html>\n$/);
        assert.match(content, />total<[\s\S]+1\.386/);
      },
      empty: (content) => assert.match(content, /^<!doctype html>[\s\S]+<\/html>\n$/),
    },
    {
      type: 'markdown',
      full: (content) => assert.match(content, /^\| total \| .+ \| 1\.386 \|$/m),
      empty: (content) => assert.match(content, /^# Cognitive Metrics Report\n/),
    },
    {
      type: 'checkstyle',
      full: (content) => {
        assertWellFormedXml(content);
        assert.match(content, /<error line="8" column="1" severity="error" message="[^"]+1\.386/);
      },
      empty: (content) => {
        assertWellFormedXml(content);
        assert.doesNotMatch(content, /<error/);
      },
    },
    {
      type: 'junit',
      full: (content) => {
        assertWellFormedXml(content);
        assert.match(content, /tests="1" failures="1"/);
      },
      empty: (content) => {
        assertWellFormedXml(content);
        assert.match(content, /tests="0" failures="0"/);
      },
    },
    {
      type: 'sarif',
      full: (content) => {
        const [result] = JSON.parse(content).runs[0].results;
        assert.equal(result.level, 'error');
        assert.equal(result.locations[0].physicalLocation.region.startLine, 8);
      },
      empty: (content) => assert.deepEqual(JSON.parse(content).runs[0].results, []),
    },
    {
      type: 'gitlab-codequality',
      full: (content) => {
        const [issue] = JSON.parse(content);
        assert.equal(issue.severity, 'critical');
        assert.deepEqual(issue.location, { path: 'src/order.ts', lines: { begin: 8, end: 22 } });
      },
      empty: (content) => assert.deepEqual(JSON.parse(content), []),
    },
    {
      type: 'github-actions',
      full: (content) =>
        assert.match(content, /^::error file=src\/order\.ts,line=8,endLine=22,.+1\.386.+\n$/),
      empty: (content) => assert.equal(content, ''),
    },
  ];

describe('analyse with a report', () => {
  for (const { type, full, empty } of TYPES) {
    test(`${type} is written instead of the table`, (t) => {
      const directory = project(t);

      const result = report(directory, type);

      const stdout = `${HEADER}Found 1 file. Starting analysis.\n\nReport written to out\n`;
      assert.deepEqual(result, { status: 0, stdout, stderr: '' });
      full(read(directory, 'out'));
    });

    test(`${type} without source files is still valid`, (t) => {
      const directory = temporaryDirectory(t, { 'src/types.d.ts': 'export {};\n' });

      const result = report(directory, type);

      const stdout = `${HEADER}No source files found.\nReport written to out\n`;
      assert.deepEqual(result, { status: 0, stdout, stderr: '' });
      empty(read(directory, 'out'));
    });
  }

  test('the short options work and an existing file is replaced', (t) => {
    const directory = project(t, { 'out.json': 'old' });

    const { status } = tscca(['analyse', 'src', '-r', 'json', '-f', 'out.json'], directory);

    assert.equal(status, 0);
    assert.equal(json(directory, 'out.json').functions.length, 1);
    assert.deepEqual(readdirSync(directory).sort(), ['.tscca.cache', 'out.json', 'src']);
  });

  test('it contains the baseline changes and the coverage', (t) => {
    const lines = ['DA:9,1', 'DA:10,1', 'DA:11,1', 'DA:12,0'];
    const directory = project(t, {
      'lcov.info': `SF:src/order.ts\n${lines.join('\n')}\nend_of_record\n`,
    });
    assert.equal(tscca(['analyse', 'src', '-g'], directory).status, 0);
    write(directory, { 'src/order.ts': order.after });

    const { status, stdout, stderr } = report(directory, 'json', '--coverage-lcov', 'lcov.info');

    assert.deepEqual({ status, stderr }, { status: 0, stderr: '' });
    assert.match(stdout, /^Auto-detected latest baseline file: baseline-.+\.json$/m);
    const [entry] = json(directory, 'out').functions;
    assert.deepEqual([entry.score, entry.deltas.score, entry.coverage], [1.792, 0.406, 0.75]);
  });

  const orders = [
    { order: 'asc', methods: ['six', 'total'] },
    { order: 'desc', methods: ['total', 'six'] },
  ];
  for (const { order: direction, methods } of orders) {
    test(`the functions are sorted ${direction}`, (t) => {
      const directory = project(t, { 'src/six.ts': SIX });

      report(directory, 'json', '--sort-by', 'score', '--sort-order', direction);

      const { functions } = json(directory, 'out');
      assert.deepEqual(
        functions.map((entry: { method: string }) => entry.method),
        methods,
      );
    });
  }

  test('-g writes the baseline after the report', (t) => {
    const directory = project(t);

    const { status, stdout } = report(directory, 'json', '-g');

    assert.equal(status, 0);
    assert.match(stdout, /Report written to out\nBaseline file generated: \.tscca\/baseline\//);
    assert.equal(readdirSync(join(directory, '.tscca/baseline')).length, 1);
  });

  test('a file that cannot be parsed is reported and the report has the others', (t) => {
    const directory = project(t, { 'src/broken.ts': 'export function (\n' });

    const { status, stderr } = report(directory, 'json');

    assert.equal(status, 0);
    assert.match(stderr, /^src\/broken\.ts: .+\n$/);
    assert.equal(json(directory, 'out').functions.length, 1);
  });

  test('--debug times the report', (t) => {
    const { status, stdout } = report(project(t), 'json', '--debug');

    assert.equal(status, 0);
    assert.match(stdout, /^ +Write report: \d+\.\d{3}s$/m);
    assert.doesNotMatch(stdout, /Render report/);
    assert.equal(statistic(stdout, 'Functions measured'), 1);
  });
});

describe('a report that cannot be written stops before the analysis', () => {
  for (const command of ['analyse', 'churn']) {
    const run = (t: TestContext, ...options: string[]) => {
      const directory = project(t, { file: '' });
      mkdirSync(join(directory, 'taken'));
      return { directory, ...tscca([command, 'src', ...options], directory) };
    };

    for (const option of [
      ['--report-type', 'json'],
      ['--report-file', 'out'],
    ]) {
      test(`${command} with only ${option[0]}`, (t) => {
        const { status, stdout, stderr } = run(t, ...option);

        assert.deepEqual({ status, stdout }, { status: 1, stdout: '' });
        assert.equal(
          stderr,
          `Both --report-type and --report-file must be given\nRun "tscca ${command} --help" for usage.\n`,
        );
      });
    }

    const targets = [
      { file: 'nowhere/out', reason: (dir: string) => `${join(dir, 'nowhere')} does not exist` },
      { file: 'file/out', reason: (dir: string) => `${join(dir, 'file')} is not a directory` },
      { file: 'taken', reason: () => 'it is a directory' },
    ];
    for (const { file, reason } of targets) {
      test(`${command} with the report file ${file}`, (t) => {
        const { directory, status, stdout, stderr } = run(t, '-r', 'json', '-f', file);

        assert.deepEqual({ status, stdout }, { status: 1, stdout: '' });
        const target = join(directory, file);
        assert.equal(stderr, `Cannot write report file ${target}: ${reason(directory)}\n`);
      });
    }

    const types = {
      analyse:
        'json, csv, html, markdown, checkstyle, junit, sarif, gitlab-codequality, github-actions',
      churn: 'json, csv, html, markdown, svg-treemap',
    };
    test(`${command} with an unknown type lists the types`, (t) => {
      const { status, stdout, stderr } = run(t, '-r', 'pdf', '-f', 'out');

      assert.deepEqual({ status, stdout }, { status: 1, stdout: '' });
      const available = types[command as keyof typeof types];
      assert.equal(stderr, `Unknown report type "pdf". Available types: ${available}\n`);
    });
  }
});
