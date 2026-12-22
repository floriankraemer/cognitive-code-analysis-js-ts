import assert from 'node:assert/strict';
import { readdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { describe, type TestContext, test } from 'node:test';
import { run } from '../../src/cli.ts';
import { expected, order, recordingIo, temporaryDirectory, tscca, write } from '../support/e2e.ts';

const BASELINES = '.tscca/baseline';
const NAME = 'baseline-2026-01-31_10-00-00.json';
const DETECTED = /^Auto-detected latest baseline file: (.+)$/m;
const SCORE_DELTA = 'Δ +0.406';

const baselines = (directory: string) => readdirSync(join(directory, BASELINES)).sort();

/** A project with one baseline under a fixed name, whose source has changed since. */
function changedProject(t: TestContext): string {
  const directory = temporaryDirectory(t, { 'src/order.ts': order.before });
  assert.equal(tscca(['analyse', 'src', '-g'], directory).status, 0);
  const [generated = ''] = baselines(directory);
  renameSync(join(directory, BASELINES, generated), join(directory, BASELINES, NAME));
  write(directory, { 'src/order.ts': order.after });
  return directory;
}

describe('baseline', () => {
  test('--generate-baseline writes every function after the report', (t) => {
    const directory = temporaryDirectory(t, {
      'src/order.ts': order.before,
      'src/one.ts': 'export const one = () => 1;\n',
    });

    const { status, stdout, stderr } = tscca(['analyse', 'src', '--generate-baseline'], directory);

    assert.deepEqual({ status, stderr }, { status: 0, stderr: '' });
    const [name = ''] = baselines(directory);
    assert.match(name, /^baseline-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.json$/);
    assert.ok(stdout.endsWith(`┘\n\nBaseline file generated: ${BASELINES}/${name}\n`), stdout);
    const { metrics } = JSON.parse(readFileSync(join(directory, BASELINES, name), 'utf8'));
    assert.deepEqual(
      metrics.map((metric: { method: string; score: number }) => [metric.method, metric.score]),
      [
        ['one', 0],
        ['total', 1.386],
      ],
    );
  });

  test('the latest baseline is found and the changes are shown', (t) => {
    const directory = changedProject(t);

    const result = tscca(['analyse', 'src'], directory);

    assert.deepEqual(result, { status: 0, stdout: expected('baseline'), stderr: '' });
  });

  for (const flag of ['-b', '--baseline']) {
    test(`${flag} names the file and prints no notice`, (t) => {
      const directory = changedProject(t);
      renameSync(join(directory, BASELINES, NAME), join(directory, 'saved.json'));

      const { status, stdout, stderr } = tscca(['analyse', 'src', flag, 'saved.json'], directory);

      assert.deepEqual({ status, stderr }, { status: 0, stderr: '' });
      assert.doesNotMatch(stdout, DETECTED);
      assert.ok(stdout.includes(SCORE_DELTA));
    });
  }

  test('with both options it compares first and then writes the new file', (t) => {
    const directory = changedProject(t);

    const { stdout } = tscca(['analyse', 'src', '-b', `${BASELINES}/${NAME}`, '-g'], directory);
    const next = tscca(['analyse', 'src'], directory);

    assert.ok(stdout.includes(SCORE_DELTA));
    assert.equal(baselines(directory).length, 2);
    assert.notEqual(DETECTED.exec(next.stdout)?.[1], NAME);
    assert.doesNotMatch(next.stdout, /Δ/);
  });

  test('two baselines of the same second are both kept, and the second is the latest', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 31, 10) });
    const directory = temporaryDirectory(t, { 'src/order.ts': order.before });
    const analyse = async () => {
      const { io, written } = recordingIo(directory);
      assert.equal(await run(['analyse', 'src', '-g'], io), 0);
      return written.stdout;
    };

    await analyse();
    write(directory, { 'src/order.ts': order.after });
    const second = await analyse();
    const third = await analyse();

    assert.ok(second.includes(`Baseline file generated: ${BASELINES}/${NAME.slice(0, -5)}-1.json`));
    assert.equal(DETECTED.exec(third)?.[1], `${NAME.slice(0, -5)}-1.json`);
    assert.doesNotMatch(third, /Δ/);
  });

  const configurations = [
    { title: 'other metric settings', config: { metrics: { ifCount: { threshold: 9 } } } },
    { title: 'another score threshold', config: { scoreThreshold: 1 }, silent: true },
  ];
  for (const { title, config, silent } of configurations) {
    test(`${title} since the baseline ${silent ? 'is no reason to warn' : 'is warned about'}`, (t) => {
      const directory = changedProject(t);
      write(directory, { 'tscca.json': JSON.stringify({ cognitive: config }) });

      const { status, stdout, stderr } = tscca(['analyse', 'src'], directory);

      assert.equal(status, 0);
      assert.ok(stdout.includes(SCORE_DELTA));
      if (silent) {
        assert.equal(stderr, '');
        return;
      }
      assert.match(
        stderr,
        /^Warning: Baseline config hash \([0-9a-f]{64}\) does not match current config hash \([0-9a-f]{64}\)\. Metrics comparison may not be accurate\.\n$/,
      );
    });
  }

  const invalid = [
    {
      title: 'a missing file',
      content: undefined,
      message: /^Baseline file does not exist: .+\n$/,
    },
    { title: 'broken JSON', content: '{', message: /^Invalid JSON in baseline file .+\n$/ },
    {
      title: 'another version',
      content: '{ "version": "9" }',
      message: /^Unsupported baseline version "9" in .+; expected "1\.0"\.\n$/,
    },
    {
      title: 'missing fields',
      content: '{ "version": "1.0" }',
      message: /^Invalid baseline file .+:\n {2}- "createdAt" is missing\n/,
    },
  ];
  for (const { title, content, message } of invalid) {
    test(`${title} fails before anything is printed`, (t) => {
      const directory = temporaryDirectory(t, {
        'src/order.ts': order.before,
        ...(content !== undefined && { 'saved.json': content }),
      });

      const result = tscca(['analyse', 'src', '-b', 'saved.json', '-g'], directory);

      assert.deepEqual({ ...result, stderr: '' }, { status: 1, stdout: '', stderr: '' });
      assert.match(result.stderr, message);
      assert.deepEqual(readdirSync(directory).includes('.tscca'), false);
    });
  }

  test('an invalid latest baseline also fails, without --baseline', (t) => {
    const directory = temporaryDirectory(t, {
      'src/order.ts': order.before,
      [`${BASELINES}/${NAME}`]: '{',
    });

    const { status, stdout, stderr } = tscca(['analyse', 'src'], directory);

    assert.deepEqual({ status, stdout }, { status: 1, stdout: '' });
    assert.ok(stderr.startsWith('Invalid JSON in baseline file '), stderr);
  });

  test('no baseline is written without source files', (t) => {
    const directory = temporaryDirectory(t, { 'src/types.d.ts': 'export {};\n' });

    const { status, stdout } = tscca(['analyse', 'src', '-g'], directory);

    assert.equal(status, 0);
    assert.ok(stdout.endsWith('No source files found.\n'), stdout);
    assert.equal(readdirSync(directory).includes('.tscca'), false);
  });

  const failures = [
    { broken: ['a.ts'], lacks: '1 file' },
    { broken: ['a.ts', 'b.ts'], lacks: '2 files' },
  ];
  for (const { broken, lacks } of failures) {
    test(`the new baseline is warned about when ${lacks} cannot be analysed`, (t) => {
      const directory = temporaryDirectory(t, {
        'src/order.ts': order.before,
        ...Object.fromEntries(broken.map((name) => [`src/${name}`, 'export function (\n'])),
      });

      const { status, stdout, stderr } = tscca(['analyse', 'src', '-g'], directory);

      assert.equal(status, 0);
      assert.ok(
        stderr.endsWith(
          `Warning: The baseline lacks the functions of ${lacks} that failed to analyse.\n`,
        ),
        stderr,
      );
      assert.match(stdout, /Baseline file generated: /);
    });
  }
});
