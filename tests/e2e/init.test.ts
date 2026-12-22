import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { run } from '../../src/cli.ts';
import {
  order,
  recordingIo,
  temporaryDirectory,
  tscca,
  tsccaOnTerminal,
  withoutPseudoTerminal,
} from '../support/e2e.ts';

const config = (directory: string, name = 'tscca.json') =>
  JSON.parse(readFileSync(join(directory, name), 'utf8')).cognitive;

/** The questions in order; each entry is what the prompt is recognised by. */
const QUESTIONS = [
  'Score threshold [0.5]',
  'exceeding the threshold? (yes/no) [yes]',
  'Halstead complexity metrics? (yes/no) [no]',
  'cyclomatic complexity metrics? (yes/no) [no]',
  'Show understandability? (yes/no) [no]',
  'detailed cognitive metrics? (yes/no) [yes]',
  'Group results by class? (yes/no) [yes]',
];

const answers = (values: string[]): [string, string][] =>
  QUESTIONS.map((question, index) => [question, `${values[index] ?? ''}\n`]);

describe('init without questions', () => {
  const ways = [
    { title: '--silent', args: ['--silent'] },
    { title: 'no terminal', args: [] },
  ];
  for (const { title, args } of ways) {
    test(`${title} writes the default settings`, (t) => {
      const directory = temporaryDirectory(t);

      const result = tscca(['init', ...args], directory);

      const created = `Created config at: ${join(directory, 'tscca.json')}\n`;
      assert.deepEqual(result, { status: 0, stdout: created, stderr: '' });
      assert.equal(config(directory).scoreThreshold, 0.5);
      assert.equal(config(directory).showOnlyMethodsExceedingThreshold, true);
    });
  }

  for (const flag of ['-p', '--path']) {
    test(`${flag} names the file and creates its directory`, (t) => {
      const directory = temporaryDirectory(t);

      const { status } = tscca(['init', flag, 'config/cca.json'], directory);

      assert.equal(status, 0);
      assert.deepEqual(readdirSync(directory), ['config']);
      assert.equal(config(directory, 'config/cca.json').groupByClass, true);
    });
  }

  test('an existing file is kept', (t) => {
    const directory = temporaryDirectory(t, { 'tscca.json': 'mine' });

    const { status, stdout, stderr } = tscca(['init', '--silent'], directory);

    assert.deepEqual({ status, stdout }, { status: 1, stdout: '' });
    const file = join(directory, 'tscca.json');
    assert.equal(stderr, `Config file already exists at ${file}. Use --force to overwrite.\n`);
    assert.equal(readFileSync(file, 'utf8'), 'mine');
  });

  for (const flag of ['-f', '--force']) {
    test(`${flag} overwrites an existing file`, (t) => {
      const directory = temporaryDirectory(t, { 'tscca.json': 'mine' });

      const { status } = tscca(['init', flag], directory);

      assert.equal(status, 0);
      assert.equal(config(directory).scoreThreshold, 0.5);
    });
  }

  for (const args of [[], ['--force']]) {
    test(`a directory as --path is refused${args.length ? ' also with --force' : ''}`, (t) => {
      const directory = temporaryDirectory(t);

      const result = tscca(['init', '--path', '.', ...args], directory);

      const message = `Cannot create the config file, ${directory} is a directory.\n`;
      assert.deepEqual(result, { status: 1, stdout: '', stderr: message });
    });
  }

  test('a path below a file is an error without a stack trace', (t) => {
    const directory = temporaryDirectory(t, { file: '' });

    const { status, stdout, stderr } = tscca(['init', '--path', 'file/tscca.json'], directory);

    assert.deepEqual({ status, stdout }, { status: 1, stdout: '' });
    const file = join(directory, 'file/tscca.json');
    assert.equal(stderr, `Cannot create the config file ${file}: a file is in the way.\n`);
  });

  test('analyse accepts the written file and reports the same as without it', (t) => {
    const directory = temporaryDirectory(t, { 'src/order.ts': order.before });
    const builtIn = tscca(['analyse', 'src'], directory);
    tscca(['init', '--silent'], directory);

    const result = tscca(['analyse', 'src'], directory);

    const stdout = builtIn.stdout.replace('Config: built-in', 'Config: ./tscca.json');
    assert.deepEqual(result, { ...builtIn, stdout });
  });
});

describe('init with questions', () => {
  test('the answers are written and invalid ones are asked again', async (t) => {
    const directory = temporaryDirectory(t);
    const typed = ['soon', '-1', ' 2 ', 'maybe', 'n', 'YES', 'y', '', 'no', 'No'];
    const asked: string[] = [];
    const { io, written } = recordingIo(directory, {
      prompt: async (question) => {
        asked.push(question);
        return typed.shift() ?? '';
      },
    });

    assert.equal(await run(['init'], io), 0);

    assert.equal(asked.length, 10);
    for (const problem of [
      'Score threshold must be a number.',
      'Score threshold must be greater than 0.',
      'Please answer yes or no.',
    ]) {
      assert.ok(written.stdout.includes(problem), problem);
    }
    assert.equal(written.stderr, '');
    const {
      scoreThreshold,
      showOnlyMethodsExceedingThreshold,
      showHalsteadComplexity,
      showCyclomaticComplexity,
      showUnderstandability,
      showDetailedCognitiveMetrics,
      groupByClass,
    } = config(directory);
    assert.deepEqual(
      [
        scoreThreshold,
        showOnlyMethodsExceedingThreshold,
        showHalsteadComplexity,
        showCyclomaticComplexity,
        showUnderstandability,
        showDetailedCognitiveMetrics,
        groupByClass,
      ],
      [2, false, true, true, false, false, false],
    );
  });

  test('an input that ends writes nothing', async (t) => {
    const directory = temporaryDirectory(t);
    const { io, written } = recordingIo(directory, {
      prompt: () => Promise.reject(new Error('closed')),
    });

    assert.equal(await run(['init'], io), 1);

    assert.equal(written.stderr, 'Init aborted, nothing was written.\n');
    assert.equal(existsSync(join(directory, 'tscca.json')), false);
  });
});

describe('init on a real terminal', { skip: withoutPseudoTerminal }, () => {
  const plain = { NO_COLOR: '1' };

  test('each setting is asked and the answers are written', (t) => {
    const directory = temporaryDirectory(t);
    const steps = answers(['3', '', 'yes']);

    const { status, output } = tsccaOnTerminal(['init'], directory, steps, plain);

    assert.equal(status, 0, output);
    assert.match(output, /Created config at: .+tscca\.json\n$/);
    assert.equal(config(directory).scoreThreshold, 3);
    assert.equal(config(directory).showOnlyMethodsExceedingThreshold, true);
    assert.equal(config(directory).showHalsteadComplexity, true);
  });

  test('answers that are typed ahead are not lost', (t) => {
    const directory = temporaryDirectory(t);
    const typedAhead: [string, string] = ['Score threshold', '4\nn\ny\ny\ny\nn\nn\n'];

    const { status, output } = tsccaOnTerminal(['init'], directory, [typedAhead], plain);

    assert.equal(status, 0, output);
    assert.equal(config(directory).scoreThreshold, 4);
    assert.equal(config(directory).groupByClass, false);
  });

  const aborts = [
    { key: 'Ctrl-C', code: '\x03' },
    { key: 'Ctrl-D', code: '\x04' },
  ];
  for (const { key, code } of aborts) {
    test(`${key} stops without writing a file`, (t) => {
      const directory = temporaryDirectory(t);

      const { status, output } = tsccaOnTerminal(
        ['init'],
        directory,
        [['Score threshold [0.5]', code]],
        plain,
      );

      assert.equal(status, 1, output);
      assert.match(output, /\nInit aborted, nothing was written\.\n$/);
      assert.deepEqual(readdirSync(directory), []);
    });
  }

  test('--silent asks nothing', (t) => {
    const directory = temporaryDirectory(t);

    const { status, output } = tsccaOnTerminal(['init', '--silent'], directory, [], plain);

    assert.equal(status, 0);
    assert.match(output, /^Created config at: .+\n$/);
  });
});
