import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, type TestContext } from 'node:test';
import { stripVTControlCharacters } from 'node:util';

import { defaultConfig, loadConfig } from '../../src/config.ts';
import { type InitIo, type InitOptions, runInit } from '../../src/init.ts';
import { tempDir } from '../support/unit.ts';

interface Setup {
  files?: Record<string, string>;
  options?: Partial<InitOptions>;
  /** Answers in order; missing ones are empty. Absent means not interactive. */
  answers?: string[];
  prompt?: (cwd: string) => NonNullable<InitIo['prompt']>;
  colour?: boolean;
}

async function init(t: TestContext, setup: Setup = {}) {
  const cwd = tempDir(t, setup.files);
  const written = { stdout: '', stderr: '' };
  const questions: string[] = [];
  const answers = [...(setup.answers ?? [])];
  const scripted = async (question: string) => {
    questions.push(question);
    return answers.shift() ?? '';
  };
  const io: InitIo = {
    cwd,
    colour: setup.colour ?? false,
    stdout: (text) => {
      written.stdout += text;
    },
    stderr: (text) => {
      written.stderr += text;
    },
  };
  const prompt = setup.prompt?.(cwd) ?? (setup.answers && scripted);
  if (prompt) {
    io.prompt = prompt;
  }
  const status = await runInit({ silent: false, force: false, ...setup.options }, io);
  const config = () => loadConfig(undefined, cwd).config;
  return { cwd, status, questions, config, ...written };
}

describe('runInit', () => {
  const unattended: [name: string, setup: Setup][] = [
    ['without a terminal', {}],
    ['with --silent', { options: { silent: true }, answers: ['9'] }],
  ];
  for (const [name, setup] of unattended) {
    it(`writes the defaults ${name}`, async (t) => {
      const result = await init(t, setup);
      assert.equal(result.status, 0);
      assert.deepEqual(result.config(), defaultConfig());
      assert.deepEqual(result.questions, []);
      assert.equal(result.stdout, `Created config at: ${join(result.cwd, 'tscca.json')}\n`);
    });
  }

  it('asks every question with its default and keeps it on an empty answer', async (t) => {
    const result = await init(t, { answers: [] });
    assert.deepEqual(result.questions, [
      'Score threshold [0.5]: ',
      'Show only methods exceeding the threshold? (yes/no) [yes]: ',
      'Show Halstead complexity metrics? (yes/no) [no]: ',
      'Show cyclomatic complexity metrics? (yes/no) [no]: ',
      'Show understandability? (yes/no) [no]: ',
      'Show detailed cognitive metrics? (yes/no) [yes]: ',
      'Group results by class? (yes/no) [yes]: ',
    ]);
    assert.deepEqual(result.config(), defaultConfig());
  });

  it('writes the answers', async (t) => {
    const result = await init(t, { answers: [' 2.5 ', 'n', 'YES', 'y', 'Yes', 'No', 'no'] });
    assert.deepEqual(result.config(), {
      ...defaultConfig(),
      scoreThreshold: 2.5,
      showOnlyMethodsExceedingThreshold: false,
      showHalsteadComplexity: true,
      showCyclomaticComplexity: true,
      showUnderstandability: true,
      showDetailedCognitiveMetrics: false,
      groupByClass: false,
    });
  });

  it('explains an invalid answer and asks again', async (t) => {
    const result = await init(t, { answers: ['abc', '0', '-1', 'Infinity', '3', 'maybe', 'n'] });
    assert.equal(result.config().scoreThreshold, 3);
    assert.equal(result.config().showOnlyMethodsExceedingThreshold, false);
    assert.equal(result.questions.length, 12);
    assert.equal(result.stdout.match(/Score threshold must be a number\./g)?.length, 2);
    assert.equal(result.stdout.match(/Score threshold must be greater than 0\./g)?.length, 2);
    assert.equal(result.stdout.match(/Please answer yes or no\./g)?.length, 1);
  });

  it('writes nothing when the input ends', async (t) => {
    const result = await init(t, { prompt: () => () => Promise.reject(new Error('closed')) });
    assert.equal(result.status, 1);
    assert.equal(result.stderr, 'Init aborted, nothing was written.\n');
    assert.ok(result.stdout.endsWith('\n'));
    assert.equal(existsSync(join(result.cwd, 'tscca.json')), false);
  });

  it('stops at an existing file before asking', async (t) => {
    const result = await init(t, { files: { 'tscca.json': 'mine' }, answers: [] });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /^Config file already exists at .*tscca\.json\. Use --force/);
    assert.deepEqual(result.questions, []);
    assert.equal(readFileSync(join(result.cwd, 'tscca.json'), 'utf8'), 'mine');
  });

  it('overwrites with --force', async (t) => {
    const result = await init(t, { files: { 'tscca.json': 'mine' }, options: { force: true } });
    assert.equal(result.status, 0);
    assert.deepEqual(result.config(), defaultConfig());
  });

  it('keeps a file that appeared while it was asking', async (t) => {
    const result = await init(t, {
      prompt: (cwd) => async () => {
        writeFileSync(join(cwd, 'tscca.json'), 'theirs');
        return '';
      },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /already exists/);
    assert.equal(readFileSync(join(result.cwd, 'tscca.json'), 'utf8'), 'theirs');
  });

  for (const force of [false, true]) {
    it(`refuses a directory as the target ${force ? 'with' : 'without'} --force`, async (t) => {
      const result = await init(t, { options: { path: '.', force }, answers: [] });
      assert.equal(result.status, 1);
      assert.match(result.stderr, /is a directory/);
      assert.deepEqual(result.questions, []);
    });
  }

  it('creates the directories of --path', async (t) => {
    const result = await init(t, { options: { path: 'conf/deep/x.json' } });
    assert.equal(result.status, 0);
    assert.deepEqual(loadConfig('conf/deep/x.json', result.cwd).config, defaultConfig());
  });

  it('reports a path that cannot be written', async (t) => {
    const result = await init(t, { files: { file: '' }, options: { path: 'file/x.json' } });
    assert.equal(result.status, 1);
    assert.match(
      result.stderr,
      /: (a part of the path is a file, not a directory|a file is in the way)\.\n$/,
    );
    assert.equal(result.stdout, '');
  });

  it('does not swallow programming errors', async (t) => {
    const path = 1 as unknown as string;
    await assert.rejects(init(t, { options: { path } }), TypeError);
  });

  it('colours messages only when asked to', async (t) => {
    const coloured = await init(t, { colour: true });
    assert.notEqual(coloured.stdout, stripVTControlCharacters(coloured.stdout));
    const plain = await init(t);
    assert.equal(plain.stdout, stripVTControlCharacters(plain.stdout));
  });
});
