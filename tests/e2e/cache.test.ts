import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, type TestContext, test } from 'node:test';
import { order, statistic, temporaryDirectory, tscca, write } from '../support/e2e.ts';

const CACHE = '.tscca.cache';
const SOURCES = {
  'src/order.ts': order.before,
  'src/six.ts': 'export function six(a, b, c, d, e, f) {}\n',
};

const project = (t: TestContext, files: Record<string, string> = {}) =>
  temporaryDirectory(t, { ...SOURCES, ...files });

function analyse(directory: string, ...options: string[]) {
  const result = tscca(['analyse', 'src', ...options], directory);
  assert.equal(result.status, 0, result.stderr);
  return result;
}

const fromCache = (directory: string, ...options: string[]) =>
  statistic(analyse(directory, '--debug', ...options).stdout, 'Files from cache');

describe('cache', () => {
  test('the second run uses it and prints the same', (t) => {
    const directory = project(t);

    const first = analyse(directory);
    const second = analyse(directory);

    assert.deepEqual(second, first);
    assert.equal(fromCache(directory), 2);
  });

  test('a changed file is measured again', (t) => {
    const directory = project(t);
    analyse(directory);
    write(directory, { 'src/order.ts': order.after });

    const { stdout } = analyse(directory, '--debug');

    assert.equal(statistic(stdout, 'Files from cache'), 1);
    assert.match(stdout, /│ total .+│ 1\.792 +│/);
  });

  test('the configuration applies to cached results', (t) => {
    const directory = project(t);
    analyse(directory);
    write(directory, { 'tscca.json': '{ "cognitive": { "scoreThreshold": 1.2 } }' });

    const { stdout } = analyse(directory, '--debug');

    assert.equal(statistic(stdout, 'Files from cache'), 2);
    assert.match(stdout, /│ total /);
    assert.doesNotMatch(stdout, /│ six /);
  });

  test('cache.enabled false writes nothing and says so', (t) => {
    const directory = project(t, {
      'tscca.json': '{ "cognitive": { "cache": { "enabled": false } } }',
    });

    const { stdout } = analyse(directory);

    assert.match(stdout, /^Config: \.\/tscca\.json\nCache: disabled\n\n/);
    assert.equal(fromCache(directory), 0);
    assert.equal(existsSync(join(directory, CACHE)), false);
  });

  test('cache.directory moves it', (t) => {
    const directory = project(t, {
      'tscca.json': '{ "cognitive": { "cache": { "directory": "tmp/cache" } } }',
    });
    analyse(directory);

    assert.equal(fromCache(directory), 2);
    assert.equal(existsSync(join(directory, CACHE)), false);
    assert.equal(existsSync(join(directory, 'tmp/cache')), true);
  });

  test('--clear-cache measures again and keeps files that the cache did not write', (t) => {
    const directory = project(t);
    analyse(directory);
    writeFileSync(join(directory, CACHE, 'mine.txt'), 'keep');

    const { stdout, stderr } = analyse(directory, '--clear-cache', '--debug');

    assert.equal(stderr, '');
    assert.match(stdout, /^Config: built-in\nCache: enabled \(cleared\)\n\n/);
    assert.equal(statistic(stdout, 'Files from cache'), 0);
    assert.equal(existsSync(join(directory, CACHE, 'mine.txt')), true);
  });

  const isRoot = process.getuid?.() === 0;
  test('a cache that cannot be written is one warning', { skip: isRoot && 'runs as root' }, (t) => {
    const directory = project(t);
    const report = analyse(temporaryDirectory(t, SOURCES)).stdout;
    mkdirSync(join(directory, CACHE));
    chmodSync(join(directory, CACHE), 0o500);

    const { stdout, stderr } = analyse(directory);

    assert.equal(stdout, report);
    assert.match(stderr, /^Warning: The cache could not be written: permission denied\n$/);
  });

  test('a file that cannot be parsed is reported on every run', (t) => {
    const directory = project(t, { 'src/broken.ts': 'export function (\n' });

    const first = analyse(directory);
    const second = analyse(directory);

    assert.match(first.stderr, /^src\/broken\.ts: .+\n$/);
    assert.deepEqual(second, first);
  });
});
