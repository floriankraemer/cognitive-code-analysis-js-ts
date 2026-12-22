import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { stripVTControlCharacters } from 'node:util';
import { run, wantsColour } from '../../src/cli.ts';
import { expected, project, recordingIo, temporaryDirectory, tscca } from '../support/e2e.ts';

const ESCAPE = '\x1b[';
const CLEAR_LINE = `\r${ESCAPE}2K`;
const green = (text: string) => `${ESCAPE}32m${text}${ESCAPE}39m`;
const whiteOnRed = (text: string) => `${ESCAPE}37m${ESCAPE}41m${text}${ESCAPE}49m${ESCAPE}39m`;

describe('colour', () => {
  const plain = [
    { title: 'piped output', env: {} },
    { title: 'NO_COLOR', env: { NO_COLOR: '1' } },
    { title: 'FORCE_COLOR=0', env: { FORCE_COLOR: '0' } },
  ];
  for (const { title, env } of plain) {
    test(`${title} has no escape codes`, () => {
      const { stdout } = tscca(['analyse', 'src'], project('ts'), env);

      assert.equal(stdout, expected('ts'));
    });
  }

  test('FORCE_COLOR=1 colours titles and marks scores above the threshold white on red', () => {
    const { stdout } = tscca(['analyse', 'src'], project('ts'), { FORCE_COLOR: '1' });

    assert.ok(stdout.includes(green('Class: Checkout')));
    assert.ok(stdout.includes(whiteOnRed('1.386')));
    assert.equal(stripVTControlCharacters(stdout), expected('ts'));
  });

  test('a score at or below the threshold is green', (t) => {
    const directory = temporaryDirectory(t, {
      'tscca.json': '{ "cognitive": { "showOnlyMethodsExceedingThreshold": false } }',
      'one.ts': 'export const one = () => 1;\n',
    });

    const { stdout } = tscca(['analyse', '.'], directory, { FORCE_COLOR: '1' });

    assert.ok(stdout.includes(green('0')));
  });

  const decisions = [
    { env: {}, isTty: true, colour: true },
    { env: {}, isTty: false, colour: false },
    { env: { NO_COLOR: '1' }, isTty: true, colour: false },
    { env: { NO_COLOR: '' }, isTty: true, colour: true },
    { env: { FORCE_COLOR: '1' }, isTty: false, colour: true },
    { env: { FORCE_COLOR: '1', NO_COLOR: '1' }, isTty: false, colour: true },
    { env: { FORCE_COLOR: '0' }, isTty: true, colour: false },
  ];
  for (const { env, isTty, colour } of decisions) {
    test(`${JSON.stringify(env)} on ${isTty ? 'a terminal' : 'a pipe'}: ${colour}`, () => {
      assert.equal(wantsColour(env, isTty), colour);
    });
  }
});

describe('progress on a terminal', () => {
  test('the line is redrawn for each file and removed before the report', () => {
    const { io, written } = recordingIo(project('single-table'), { progress: true });

    const status = run(['analyse', '.'], io);

    const progress = [1, 2].map((file) => `${CLEAR_LINE}Analysing file ${file}/2`).join('');
    assert.equal(status, 0);
    assert.equal(
      written.stdout,
      expected('single-table').replace('analysis.\n\n', `analysis.\n\n${progress}${CLEAR_LINE}`),
    );
  });

  test('the line is removed before a parse error is printed', () => {
    const events: string[] = [];
    const { io } = recordingIo(project('broken'), {
      progress: true,
      stdout: (text) => events.push(text),
      stderr: (text) => events.push(text),
    });

    run(['analyse', '.'], io);

    const error = events.findIndex((text) => text.startsWith('broken.ts: '));
    assert.equal(events[error - 1], CLEAR_LINE);
  });

  test('the colour setting reaches the debug summary', () => {
    const { io, written } = recordingIo(project('single-table'), { colour: true });

    run(['analyse', '.', '--debug'], io);

    assert.ok(written.stdout.includes(green('Execution Summary:')));
  });
});

test('an error that the user cannot fix is not swallowed', () => {
  const { io } = recordingIo(project('ts'), {
    stdout: () => {
      throw new TypeError('defect');
    },
  });

  assert.throws(() => run(['--help'], io), /defect/);
});
