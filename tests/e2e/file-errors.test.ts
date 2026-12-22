import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { order, temporaryDirectory, tscca } from '../support/e2e.ts';

const FILES = { 'src/order.ts': order.before, 'folder/file': '' };

describe('a directory where a file is expected', () => {
  const coverage = ['--coverage-clover', '--coverage-cobertura', '--coverage-lcov'];
  const cases = [
    { command: 'analyse', option: '--baseline', what: 'Cannot read baseline file' },
    { command: 'analyse', option: '--config', what: 'Cannot read config file' },
    { command: 'churn', option: '--config', what: 'Cannot read config file' },
    ...['analyse', 'churn'].flatMap((command) =>
      coverage.map((option) => ({ command, option, what: 'Invalid coverage file' })),
    ),
  ];
  for (const { command, option, what } of cases) {
    test(`${command} ${option}`, (t) => {
      const directory = temporaryDirectory(t, FILES);

      const result = tscca([command, 'src', option, 'folder'], directory);

      const path = join(directory, 'folder');
      const message = `${what} ${path}: it is a directory, not a file\n`;
      assert.deepEqual(result, { status: 1, stdout: '', stderr: message });
    });
  }
});

describe('an empty option value is refused', () => {
  const shared = [
    'config',
    'report-type',
    'report-file',
    'coverage-clover',
    'coverage-cobertura',
    'coverage-lcov',
  ];
  const commands = [
    { command: 'analyse', options: [...shared, 'sort-by', 'sort-order', 'baseline'] },
    { command: 'churn', options: [...shared, 'since'] },
    { command: 'init', options: ['path'] },
  ];
  for (const { command, options } of commands) {
    for (const option of options) {
      test(`${command} --${option}=`, (t) => {
        const directory = temporaryDirectory(t, FILES);
        const paths = command === 'init' ? [] : ['src'];

        const result = tscca([command, ...paths, `--${option}=`], directory);

        const message = `Option '--${option}' needs a value\nRun "tscca ${command} --help" for usage.\n`;
        assert.deepEqual(result, { status: 1, stdout: '', stderr: message });
      });
    }
  }
});
