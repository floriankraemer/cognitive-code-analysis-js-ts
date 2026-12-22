import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, it, type TestContext } from 'node:test';

import { type Baseline, createBaseline } from '../../src/baseline/baseline.ts';
import { findLatestBaseline, loadBaseline, writeBaseline } from '../../src/baseline/files.ts';
import { describeProblems, isBaseline } from '../../src/baseline/validate.ts';
import { defaultConfig } from '../../src/config.ts';
import { UserError } from '../../src/types.ts';
import { scored, tempDir } from '../support/unit.ts';

const NOW = new Date('2026-03-04T05:06:07Z');
const FIRST = 'baseline-2026-03-04_05-06-07.json';

function baseline(): Baseline {
  const methods = [scored({ scope: { kind: 'class', name: 'A' }, score: 1.386 }), scored()];
  return createBaseline(methods, defaultConfig(), NOW);
}

function row(): Record<string, unknown> {
  return { ...baseline().metrics[0] };
}

function without(object: object, key: string): object {
  return Object.fromEntries(Object.entries(object).filter(([name]) => name !== key));
}

function latestOf(t: TestContext, names: string[]): string | undefined {
  const files = Object.fromEntries(names.map((name) => [`.tscca/baseline/${name}`, '']));
  const latest = findLatestBaseline(tempDir(t, files));
  return latest && basename(latest);
}

function rejects(t: TestContext, content: string, message: string): void {
  const cwd = tempDir(t, { 'b.json': content });
  assert.throws(
    () => loadBaseline(join(cwd, 'b.json')),
    (error: Error) => error instanceof UserError && error.message.includes(message),
  );
}

describe('writeBaseline', () => {
  it('writes a file that loads as the same baseline', (t) => {
    const cwd = tempDir(t);
    const data = baseline();
    const path = writeBaseline(data, cwd);
    assert.equal(path, join(cwd, '.tscca/baseline', FIRST));
    assert.deepEqual(loadBaseline(path), data);
    assert.equal(readFileSync(path, 'utf8').at(-1), '\n');
  });

  it('adds a suffix instead of replacing a file', (t) => {
    const cwd = tempDir(t, { [`.tscca/baseline/${FIRST}`]: 'keep' });
    const names = [1, 2].map(() => basename(writeBaseline(baseline(), cwd)));
    assert.deepEqual(names, [
      'baseline-2026-03-04_05-06-07-1.json',
      'baseline-2026-03-04_05-06-07-2.json',
    ]);
    assert.equal(readFileSync(join(cwd, '.tscca/baseline', FIRST), 'utf8'), 'keep');
  });

  it('fails when the directory cannot be created', (t) => {
    const cwd = tempDir(t, { '.tscca': '' });
    assert.throws(() => writeBaseline(baseline(), cwd), /ENOTDIR|EEXIST/);
  });
});

describe('writeBaseline in a read-only directory', () => {
  it('passes the error on', { skip: process.getuid?.() === 0 }, (t) => {
    const cwd = tempDir(t);
    const directory = join(cwd, '.tscca/baseline');
    mkdirSync(directory, { recursive: true });
    chmodSync(directory, 0o500);
    try {
      assert.throws(() => writeBaseline(baseline(), cwd), { code: 'EACCES' });
    } finally {
      chmodSync(directory, 0o755);
    }
  });
});

describe('findLatestBaseline', () => {
  it('finds nothing without a directory or a baseline', (t) => {
    assert.equal(findLatestBaseline(tempDir(t)), undefined);
    assert.equal(latestOf(t, ['notes.txt']), undefined);
  });

  const cases: [name: string, names: string[], latest: string][] = [
    [
      'the latest date and time',
      ['baseline-2026-12-31_23-59-59.json', 'baseline-2027-01-01_00-00-00.json'],
      'baseline-2027-01-01_00-00-00.json',
    ],
    [
      'the higher suffix, compared as a number',
      ['baseline-2026-03-04_05-06-07-10.json', 'baseline-2026-03-04_05-06-07-2.json', FIRST],
      'baseline-2026-03-04_05-06-07-10.json',
    ],
    [
      'a later time over a higher suffix',
      ['baseline-2026-03-04_05-06-07-9.json', 'baseline-2026-03-04_05-06-08.json'],
      'baseline-2026-03-04_05-06-08.json',
    ],
    [
      'only names it writes itself',
      [
        FIRST,
        'baseline-9999.json',
        'zz.json',
        `${FIRST}.bak`,
        'x-baseline-2030-01-01_00-00-00.json',
      ],
      FIRST,
    ],
  ];
  for (const [name, names, latest] of cases) {
    it(`takes ${name}`, (t) => assert.equal(latestOf(t, names), latest));
  }

  it('ignores a directory with a matching name', (t) => {
    const cwd = tempDir(t);
    mkdirSync(join(cwd, '.tscca/baseline', FIRST), { recursive: true });
    assert.equal(findLatestBaseline(cwd), undefined);
  });

  it('does not hide other errors', (t) => {
    const cwd = tempDir(t, { '.tscca/baseline': '' });
    assert.throws(() => findLatestBaseline(cwd), { code: 'ENOTDIR' });
  });
});

describe('loadBaseline', () => {
  it('reports a missing file', (t) => {
    assert.throws(
      () => loadBaseline(join(tempDir(t), 'no.json')),
      (error: Error) =>
        error instanceof UserError && error.message.startsWith('Baseline file does not exist: '),
    );
  });

  it('reports an unreadable path', (t) => {
    assert.throws(() => loadBaseline(tempDir(t)), /Cannot read baseline file/);
  });

  it('reports invalid JSON', (t) => rejects(t, '{', 'Invalid JSON in baseline file'));

  for (const version of ['2.0', 1, null]) {
    const json = JSON.stringify(version);
    it(`reports version ${json} without listing fields`, (t) => {
      rejects(t, JSON.stringify({ version }), `Unsupported baseline version ${json}`);
    });
  }

  for (const content of ['[]', 'null', '1']) {
    it(`requires an object, not ${content}`, (t) => {
      rejects(t, content, '- the content must be a JSON object');
    });
  }

  it('lists the problems of a file without a version', (t) => {
    rejects(t, JSON.stringify(without(baseline(), 'version')), '  - "version" is missing');
  });
});

describe('baseline validation', () => {
  const createdAt = '"createdAt" must be a "YYYY-MM-DD HH:MM:SS" timestamp';
  const configHash = '"configHash" must be a SHA-256 hex digest';
  const invalidRoot: [change: object, problem: string][] = [
    [{ version: '9' }, '"version" must be "1.0"'],
    [{ createdAt: '2026-03-04T05:06:07Z' }, createdAt],
    [{ createdAt: 1 }, createdAt],
    [{ configHash: 'abc' }, configHash],
    [{ configHash: null }, configHash],
    [{ metrics: {} }, '"metrics" must be an array'],
    [{ extra: 1 }, 'unknown key "extra"'],
    [{ metrics: [1] }, '"metrics[0]" must be an object'],
  ];
  for (const [change, problem] of invalidRoot) {
    it(`reports ${problem} for ${JSON.stringify(change)}`, () => {
      assert.deepEqual(describeProblems({ ...baseline(), ...change }), [problem]);
    });
  }

  const invalidRow: [key: string, value: unknown, expected: string][] = [
    ['file', '', 'a non-empty string'],
    ['method', 3, 'a non-empty string'],
    ['class', '', 'a non-empty string or null'],
    ['line', 0, 'a positive integer'],
    ['line', 1.5, 'a positive integer'],
    ['ifCount', -1, 'a non-negative integer'],
    ['ifCount', '1', 'a non-negative integer'],
    ['score', -0.1, 'a non-negative number'],
    ['score', Number.POSITIVE_INFINITY, 'a non-negative number'],
    ['halsteadEffort', Number.NaN, 'a non-negative number'],
  ];
  for (const [key, value, expected] of invalidRow) {
    it(`rejects ${key} = ${String(value)}`, () => {
      const data = { ...baseline(), metrics: [{ ...row(), [key]: value }] };
      assert.equal(isBaseline(data), false);
      assert.deepEqual(describeProblems(data), [`"metrics[0].${key}" must be ${expected}`]);
    });
  }

  it('reports missing and unknown keys of a row', () => {
    const data = { ...baseline(), metrics: [row(), { ...without(row(), 'line'), extra: 1 }] };
    assert.deepEqual(describeProblems(data), [
      '"metrics[1].line" is missing',
      'unknown key "metrics[1].extra"',
    ]);
  });

  const unknownKeys = (count: number) => ({
    ...baseline(),
    ...Object.fromEntries(Array.from({ length: count }, (_, i) => [`k${i}`, 1])),
  });

  it('lists ten problems without a rest', () => {
    assert.equal(describeProblems(unknownKeys(10)).length, 10);
    assert.equal(describeProblems(unknownKeys(10)).at(-1), 'unknown key "k9"');
  });

  it('counts the problems after the tenth', () => {
    const problems = describeProblems(unknownKeys(13));
    assert.equal(problems.length, 11);
    assert.equal(problems.at(-1), 'and 3 more');
  });
});
