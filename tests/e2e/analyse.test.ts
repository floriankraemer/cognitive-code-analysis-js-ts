import assert from 'node:assert/strict';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { expected, project, repository, temporaryDirectory, tscca } from '../support/e2e.ts';

/** The expected files were checked by hand against the counting rules in the README. */
describe('reports', () => {
  const reports = [
    { name: 'ts', title: 'a TypeScript project', paths: ['src'] },
    { name: 'js', title: 'a JavaScript project', paths: ['src'] },
    { name: 'extra', title: 'all extra metrics, from a discovered tscca.json', paths: ['.'] },
    { name: 'single-table', title: 'one table for all functions', paths: ['.'] },
  ];
  for (const { name, title, paths } of reports) {
    test(title, () => {
      const result = tscca(['analyse', ...paths], project(name));

      assert.deepEqual(result, { status: 0, stdout: expected(name), stderr: '' });
    });
  }

  test('CommonJS exports are named after what they are assigned to', () => {
    const { status, stdout } = tscca(
      ['analyse', 'src/legacy.cjs', '-c', '../show-all.json'],
      project('js'),
    );

    assert.equal(status, 0);
    assert.equal(stdout.replace(/^Config: .*$/m, 'Config: <config>'), expected('commonjs'));
  });

  test('a file that cannot be parsed is reported and the others are analysed', () => {
    const result = tscca(['analyse', '.'], project('broken'));

    assert.equal(result.status, 0);
    assert.equal(result.stdout, expected('broken'));
    assert.match(result.stderr, /^broken\.ts: .+\(1:\d+\)\n$/);
  });

  test('node_modules, .git and declaration files are skipped', (t) => {
    const directory = temporaryDirectory(t);
    cpSync(project('ts'), directory, { recursive: true });
    for (const skipped of ['src/node_modules/dependency', 'src/.git']) {
      mkdirSync(join(directory, skipped), { recursive: true });
      writeFileSync(join(directory, skipped, 'index.ts'), 'export function (\n');
    }

    const result = tscca(['analyse', 'src'], directory);

    assert.deepEqual(result, { status: 0, stdout: expected('ts'), stderr: '' });
  });

  test('JavaScript and TypeScript versions of the same code get the same numbers', () => {
    const numbers = (name: string, files: string[]) =>
      tscca(['analyse', ...files, '-c', '../show-all.json'], project(name))
        .stdout.replace(/^Config: .*$/m, '')
        .replace(/\.(mts|mjs|tsx|jsx|ts|js)$/gm, '');

    const typescript = numbers('ts', ['src/checkout.ts', 'src/badge.tsx', 'src/flags.mts']);
    const javascript = numbers('js', ['src/checkout.js', 'src/badge.jsx', 'src/flags.mjs']);

    assert.match(typescript, /1\.386/);
    assert.equal(javascript, typescript);
  });

  test('tscca can analyse its own sources', (t) => {
    const directory = temporaryDirectory(t);
    cpSync(join(repository, 'src'), join(directory, 'src'), { recursive: true });

    const { status, stdout, stderr } = tscca(['analyse', 'src'], directory);

    assert.equal(status, 0);
    assert.equal(stderr, '');
    assert.match(stdout, /Found \d+ files\. Starting analysis\./);
  });
});
