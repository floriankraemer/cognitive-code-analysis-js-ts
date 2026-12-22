import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it, type TestContext } from 'node:test';

import { defaultConfig, isExcluded, loadConfig } from '../../src/config.ts';
import { UserError } from '../../src/types.ts';
import { single, tempDir } from '../support/unit.ts';

function load(t: TestContext, json: unknown) {
  const cwd = tempDir(t, { 'tscca.json': JSON.stringify(json) });
  return loadConfig(undefined, cwd).config;
}

describe('loadConfig', () => {
  it('uses the built-in defaults without a file', (t) => {
    assert.deepEqual(loadConfig(undefined, tempDir(t)), {
      config: defaultConfig(),
      source: undefined,
    });
  });

  it('has the defaults of the README', () => {
    const { metrics, ...settings } = defaultConfig();
    assert.deepEqual(settings, {
      excludeFilePatterns: [],
      excludePatterns: [],
      scoreThreshold: 0.5,
      showOnlyMethodsExceedingThreshold: true,
      showHalsteadComplexity: false,
      showCyclomaticComplexity: false,
      showUnderstandability: false,
      showDetailedCognitiveMetrics: true,
      groupByClass: true,
      cache: { enabled: true, directory: './.tscca.cache' },
      customReporters: { cognitive: {}, churn: {} },
    });
    assert.ok(Object.values(metrics).every((metric) => metric.enabled));
    assert.deepEqual(
      Object.values(metrics).map(({ threshold, scale }) => [threshold, scale]),
      [
        [60, 25],
        [4, 1],
        [2, 5],
        [4, 5],
        [4, 15],
        [3, 1],
        [1, 1],
        [1, 1],
      ],
    );
  });

  it('finds tscca.json in the working directory', (t) => {
    const cwd = tempDir(t, { 'tscca.json': '{}' });
    assert.equal(loadConfig(undefined, cwd).source, join(cwd, 'tscca.json'));
  });

  it('resolves an explicit path against the working directory', (t) => {
    const cwd = tempDir(t, { 'conf/x.json': '{"cognitive":{"groupByClass":false}}' });
    const { config, source } = loadConfig('conf/x.json', cwd);
    assert.equal(source, join(cwd, 'conf/x.json'));
    assert.equal(config.groupByClass, false);
  });

  it('overrides only what the file names', (t) => {
    const config = load(t, {
      $schema: './schema.json',
      cognitive: {
        scoreThreshold: 2,
        showHalsteadComplexity: true,
        metrics: { argCount: { threshold: 9 }, ifCount: { enabled: false, scale: 0.5 } },
      },
    });
    const expected = defaultConfig();
    expected.scoreThreshold = 2;
    expected.showHalsteadComplexity = true;
    expected.metrics.argCount.threshold = 9;
    Object.assign(expected.metrics.ifCount, { enabled: false, scale: 0.5 });
    assert.deepEqual(config, expected);
  });

  it('compiles patterns, falling back to non-unicode mode for PHP style escapes', (t) => {
    const patterns = [String.raw`^\p{L}+$`, String.raw`a\:b`];
    const config = load(t, { cognitive: { excludePatterns: patterns } });
    assert.deepEqual(
      config.excludePatterns.map((pattern) => [pattern.source, pattern.flags]),
      [
        [patterns[0], 'u'],
        [patterns[1], ''],
      ],
    );
  });

  it('keeps the other cache setting when only one is given', (t) => {
    assert.deepEqual(load(t, { cognitive: { cache: { enabled: false } } }).cache, {
      enabled: false,
      directory: './.tscca.cache',
    });
    assert.deepEqual(load(t, { cognitive: { cache: { directory: 'tmp/c' } } }).cache, {
      enabled: true,
      directory: 'tmp/c',
    });
  });

  it('reads the custom reporters of both commands', (t) => {
    const customReporters = { cognitive: { a: './a.ts' }, churn: { b: '../b.mjs' } };
    assert.deepEqual(load(t, { cognitive: { customReporters } }).customReporters, customReporters);
  });

  it('keeps the other command empty when only one has custom reporters', (t) => {
    const config = load(t, { cognitive: { customReporters: { churn: { b: 'b.ts' } } } });
    assert.deepEqual(config.customReporters, { cognitive: {}, churn: { b: 'b.ts' } });
  });

  const reporters = (value: unknown) => ({ cognitive: { customReporters: value } });
  const cache = (value: unknown) => ({ cognitive: { cache: value } });
  const metrics = (value: unknown) => ({ cognitive: { metrics: value } });
  const invalid: [json: unknown, message: string][] = [
    [[], '"(root)" must be an object'],
    [null, '"(root)" must be an object'],
    [{ other: 1 }, 'unknown key "other"'],
    [{ $schema: 1 }, '"$schema" must be a string'],
    [{ cognitive: null }, '"cognitive" must be an object'],
    [{ cognitive: { nope: 1 } }, 'unknown key "cognitive.nope"'],
    [{ cognitive: { scoreThreshold: '1' } }, '"cognitive.scoreThreshold" must be a number'],
    [{ cognitive: { groupByClass: 1 } }, '"cognitive.groupByClass" must be a boolean'],
    [{ cognitive: { excludePatterns: 'a' } }, '"cognitive.excludePatterns" must be an array'],
    [{ cognitive: { excludePatterns: [1] } }, '"cognitive.excludePatterns[0]" must be a string'],
    [
      { cognitive: { excludeFilePatterns: ['a', '('] } },
      '"cognitive.excludeFilePatterns[1]" must be a valid regular expression',
    ],
    [reporters([]), '"cognitive.customReporters" must be an object'],
    [reporters({ other: {} }), 'unknown key "cognitive.customReporters.other"'],
    [reporters({ churn: 'a.ts' }), '"cognitive.customReporters.churn" must be an object'],
    [
      reporters({ cognitive: { a: 1 } }),
      '"cognitive.customReporters.cognitive.a" must be a string',
    ],
    [reporters({ churn: { a: ' ' } }), '"cognitive.customReporters.churn.a" must be a module path'],
    [reporters({ churn: { a: '' } }), '"cognitive.customReporters.churn.a" must be a module path'],
    [cache(true), '"cognitive.cache" must be an object'],
    [cache({ path: 'x' }), 'unknown key "cognitive.cache.path"'],
    [cache({ enabled: 'yes' }), '"cognitive.cache.enabled" must be a boolean'],
    [cache({ directory: 1 }), '"cognitive.cache.directory" must be a string'],
    [cache({ directory: ' ' }), '"cognitive.cache.directory" must be a directory path'],
    [metrics([]), '"cognitive.metrics" must be an object'],
    [metrics({ x: {} }), 'unknown key "cognitive.metrics.x"'],
    [metrics({ ifCount: 1 }), '"cognitive.metrics.ifCount" must be an object'],
    [metrics({ ifCount: { x: 1 } }), 'unknown key "cognitive.metrics.ifCount.x"'],
    [
      metrics({ ifCount: { scale: 0 } }),
      '"cognitive.metrics.ifCount.scale" must be greater than 0',
    ],
    [
      metrics({ ifCount: { threshold: null } }),
      '"cognitive.metrics.ifCount.threshold" must be a number',
    ],
    [
      metrics({ ifCount: { enabled: 'no' } }),
      '"cognitive.metrics.ifCount.enabled" must be a boolean',
    ],
  ];
  for (const [json, message] of invalid) {
    it(`rejects ${JSON.stringify(json)}`, (t) => {
      assert.throws(
        () => load(t, json),
        (error: Error) => error instanceof UserError && error.message.includes(message),
      );
    });
  }

  it('rejects a number that is not finite', (t) => {
    const cwd = tempDir(t, { 'tscca.json': '{"cognitive":{"scoreThreshold":1e999}}' });
    assert.throws(() => loadConfig(undefined, cwd), /must be a number/);
  });

  it('reports invalid JSON', (t) => {
    const cwd = tempDir(t, { 'tscca.json': '{' });
    assert.throws(() => loadConfig(undefined, cwd), /Invalid JSON in config file/);
  });

  it('reports a missing file', (t) => {
    assert.throws(() => loadConfig('nope.json', tempDir(t)), /Cannot read config file/);
  });
});

describe('isExcluded', () => {
  const inClass = single('class Repo { find() {} }');
  const inModule = single('function find() {}', 'src/repo.ts');

  it('matches Class::method for class members', () => {
    assert.equal(isExcluded(inClass, [/^Repo::find$/]), true);
    assert.equal(isExcluded(inClass, [/a\.ts::/]), false);
  });

  it('matches path::function otherwise', () => {
    assert.equal(isExcluded(inModule, [/x/, /^src\/repo\.ts::find$/]), true);
    assert.equal(isExcluded(inModule, []), false);
  });
});
