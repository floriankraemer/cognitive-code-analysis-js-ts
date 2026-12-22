import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import {
  bin,
  environment,
  expected,
  project,
  repository,
  temporaryDirectory,
  tscca,
} from '../support/e2e.ts';

const HINT = 'Run "tscca --help" for usage.\n';

describe('help and version', () => {
  for (const flag of ['-h', '--help']) {
    test(`${flag} prints the usage`, () => {
      const { status, stdout, stderr } = tscca([flag], project('ts'));

      assert.equal(status, 0);
      assert.equal(stderr, '');
      assert.match(stdout, /^Usage: tscca analyse <path>\.\.\. \[options\]\n/);
      for (const option of ['--config', '--sort-by', '--sort-order', '--debug', '--version']) {
        assert.ok(stdout.includes(option), option);
      }
    });
  }

  for (const flag of ['-V', '--version']) {
    test(`${flag} prints the version of package.json`, () => {
      const { version } = JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8'));

      const result = tscca([flag], project('ts'));

      assert.deepEqual(result, { status: 0, stdout: `tscca ${version}\n`, stderr: '' });
    });
  }

  test('no command prints the usage and fails', () => {
    const { status, stdout, stderr } = tscca([], project('ts'));

    assert.equal(status, 1);
    assert.equal(stderr, '');
    assert.equal(stdout, tscca(['--help'], project('ts')).stdout);
  });
});

describe('wrong usage fails with a message on stderr and no output', () => {
  const cases = [
    { args: ['frob'], message: `Unknown command "frob"\n${HINT}` },
    { args: ['analyse'], message: `Missing path to analyse\n${HINT}` },
    { args: ['analyse', ','], message: `Missing path to analyse\n${HINT}` },
    { args: ['analyse', '--nope'], message: `Unknown option '--nope'\n${HINT}` },
    { args: ['analyse', 'src', '--config'], message: /^Option .*--config.* argument missing\n/ },
    { args: ['analyse', 'src', '--sort-by', 'nah'], message: /^Invalid sort field "nah"\. / },
    {
      args: ['analyse', 'src', '--sort-order', 'up'],
      message: 'Invalid sort order "up". Available orders: asc, desc\n',
    },
  ];
  for (const { args, message } of cases) {
    test(args.join(' '), () => {
      const { status, stdout, stderr } = tscca(args, project('ts'));

      assert.equal(status, 1);
      assert.equal(stdout, '');
      if (typeof message === 'string') {
        assert.equal(stderr, message);
        return;
      }
      assert.match(stderr, message);
    });
  }
});

describe('paths', () => {
  const same = [
    { title: 'analyze is an alias', args: ['analyze', 'src'] },
    {
      title: 'a comma list',
      args: ['analyse', 'src/checkout.ts,src/badge.tsx,,src/flags.mts,src/legacy.cts'],
    },
    {
      title: 'several paths, some given twice',
      args: ['analyse', 'src', './src/checkout.ts', 'src/badge.tsx'],
    },
  ];
  for (const { title, args } of same) {
    test(title, () => {
      const result = tscca(args, project('ts'));

      assert.deepEqual(result, { status: 0, stdout: expected('ts'), stderr: '' });
    });
  }

  const rejected = [
    { path: 'nowhere', message: 'Path does not exist: nowhere\n' },
    { path: 'notes.txt', message: 'Unsupported file type: notes.txt\n' },
  ];
  for (const { path, message } of rejected) {
    test(message.trim(), (t) => {
      const directory = temporaryDirectory(t, { 'notes.txt': 'notes' });

      const { status, stderr } = tscca(['analyse', path], directory);

      assert.equal(status, 1);
      assert.equal(stderr, message);
    });
  }
});

describe('nothing to report', () => {
  const cases = [
    {
      title: 'no source files',
      files: { 'src/types.d.ts': 'export {};\n' },
      output: 'Config: built-in\n\nNo source files found.\n',
    },
    {
      title: 'no functions',
      files: { 'src/constants.ts': 'export const answer = 42;\n' },
      output: 'Config: built-in\n\nFound 1 file. Starting analysis.\n\nNo functions found.\n',
    },
    {
      title: 'nothing above the threshold',
      files: { 'src/one.ts': 'export const one = () => 1;\n' },
      output:
        'Config: built-in\n\nFound 1 file. Starting analysis.\n\n' +
        'No function exceeds the score threshold of 0.5.\n',
    },
  ];
  for (const { title, files, output } of cases) {
    test(title, (t) => {
      const result = tscca(['analyse', 'src'], temporaryDirectory(t, files));

      assert.deepEqual(result, { status: 0, stdout: output, stderr: '' });
    });
  }
});

describe('configuration', () => {
  for (const flag of ['-c', '--config']) {
    test(`${flag} takes precedence over tscca.json`, (t) => {
      const directory = temporaryDirectory(t, {
        'tscca.json': '{',
        'other.json': '{ "cognitive": { "scoreThreshold": 7 } }',
        'one.ts': 'export const one = () => 1;\n',
      });

      const { status, stdout } = tscca(['analyse', 'one.ts', flag, 'other.json'], directory);

      assert.equal(status, 0);
      assert.match(stdout, /^Config: \.\/other\.json\n/);
      assert.match(stdout, /threshold of 7\.\n$/);
    });
  }

  const invalid = [
    { title: 'broken JSON', json: '{', message: /^Invalid JSON in config file .*tscca\.json: / },
    {
      title: 'an unknown key',
      json: '{ "cognitive": { "nope": true } }',
      message: /^Invalid config: unknown key "cognitive\.nope"\.\n$/,
    },
    {
      title: 'a scale of 0',
      json: '{ "cognitive": { "metrics": { "ifCount": { "scale": 0 } } } }',
      message: /^Invalid config: "cognitive\.metrics\.ifCount\.scale" must be greater than 0\.\n$/,
    },
  ];
  for (const { title, json, message } of invalid) {
    test(`${title} is rejected`, (t) => {
      const directory = temporaryDirectory(t, { 'tscca.json': json });

      const { status, stdout, stderr } = tscca(['analyse', '.'], directory);

      assert.equal(status, 1);
      assert.equal(stdout, '');
      assert.match(stderr, message);
    });
  }

  test('a missing config file is rejected', () => {
    const { status, stderr } = tscca(['analyse', 'src', '-c', 'none.json'], project('ts'));

    assert.equal(status, 1);
    assert.match(stderr, /^Cannot read config file .*none\.json: /);
  });
});

describe('sorting', () => {
  const methods = (stdout: string) =>
    [...stdout.matchAll(/^│ \S+ +│ (total|combine) /gm)].map((match) => match[1]);
  const cases = [
    { args: [], order: ['total', 'combine'] },
    { args: ['--sort-by', 'score'], order: ['combine', 'total'] },
    { args: ['-s', 'score', '--sort-order', 'DESC'], order: ['total', 'combine'] },
    { args: ['--sort-by', 'method'], order: ['combine', 'total'] },
    { args: ['--sort-by', 'argCount', '--sort-order', 'desc'], order: ['combine', 'total'] },
  ];
  for (const { args, order } of cases) {
    test(args.join(' ') || 'file order by default', () => {
      const { status, stdout } = tscca(['analyse', '.', ...args], project('single-table'));

      assert.equal(status, 0);
      assert.deepEqual(methods(stdout), order);
    });
  }
});

test('--debug appends timings and counts to the report', () => {
  const { status, stdout, stderr } = tscca(['analyse', '.', '--debug'], project('broken'));
  const report = expected('broken');

  assert.equal(status, 0);
  assert.match(stderr, /^broken\.ts: /);
  assert.equal(stdout.slice(0, report.length), report);
  assert.equal(
    stdout.slice(report.length).replace(/\d+\.\d{3}s$/gm, '<time>'),
    [
      'Execution Summary:',
      '  Total execution time: <time>',
      'Stage timings:',
      '    Load configuration: <time>',
      '    Find files: <time>',
      '    Analyse files: <time>',
      '    Score and sort: <time>',
      '    Render report: <time>',
      'Statistics:',
      '    Files found: 2',
      '    Files failed: 1',
      '    Functions measured: 1',
      '',
    ].join('\n'),
  );
});

test('a reader that closes the pipe early causes no error', async () => {
  const child = spawn(process.execPath, [bin, 'analyse', 'src'], {
    cwd: project('ts'),
    env: environment(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.destroy();
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (chunk) => {
    stderr += chunk;
  });

  const [status] = await once(child, 'close');

  assert.equal(status, 0);
  assert.equal(stderr, '');
});
