import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  applyBaseline,
  type Baseline,
  configHashWarning,
  createBaseline,
} from '../../src/baseline/baseline.ts';
import { defaultConfig } from '../../src/config.ts';
import { type Config, METRIC_NAMES, type ScoredMethod } from '../../src/types.ts';
import { scored } from '../support/unit.ts';

const NOW = new Date('2026-03-04T05:06:07.890Z');

function baselineOf(methods: ScoredMethod[], config = defaultConfig()): Baseline {
  return createBaseline(methods, config, NOW);
}

function hashOf(change: (config: Config) => void): string {
  const config = defaultConfig();
  change(config);
  return baselineOf([], config).configHash;
}

const inClass = (name: string, overrides: Partial<ScoredMethod> = {}) =>
  scored({ scope: { kind: 'class', name }, ...overrides });

describe('config hash', () => {
  const unchanged = hashOf(() => {});

  const display: [name: string, change: (config: Config) => void][] = [
    ['scoreThreshold', (c) => (c.scoreThreshold = 9)],
    ['showOnlyMethodsExceedingThreshold', (c) => (c.showOnlyMethodsExceedingThreshold = false)],
    ['showHalsteadComplexity', (c) => (c.showHalsteadComplexity = true)],
    ['showCyclomaticComplexity', (c) => (c.showCyclomaticComplexity = true)],
    ['showUnderstandability', (c) => (c.showUnderstandability = true)],
    ['showDetailedCognitiveMetrics', (c) => (c.showDetailedCognitiveMetrics = false)],
    ['groupByClass', (c) => (c.groupByClass = false)],
    ['excludePatterns', (c) => (c.excludePatterns = [/x/])],
    ['excludeFilePatterns', (c) => (c.excludeFilePatterns = [/x/])],
    ['cache', (c) => (c.cache = { enabled: false, directory: 'x' })],
  ];
  for (const [name, change] of display) {
    it(`ignores ${name}`, () => assert.equal(hashOf(change), unchanged));
  }

  for (const name of METRIC_NAMES) {
    it(`depends on every setting of ${name}`, () => {
      const hashes = [
        unchanged,
        hashOf((c) => (c.metrics[name].threshold += 1)),
        hashOf((c) => (c.metrics[name].scale += 1)),
        hashOf((c) => (c.metrics[name].enabled = false)),
      ];
      assert.equal(new Set(hashes).size, 4);
    });
  }

  it('warns with both hashes only when the metric settings differ', () => {
    const baseline = baselineOf([]);
    assert.equal(configHashWarning(baseline, defaultConfig()), undefined);

    const other = defaultConfig();
    other.metrics.ifCount.threshold = 99;
    assert.equal(
      configHashWarning(baseline, other),
      `Warning: Baseline config hash (${unchanged}) does not match current config hash ` +
        `(${baselineOf([], other).configHash}). Metrics comparison may not be accurate.`,
    );
  });
});

describe('createBaseline', () => {
  it('stamps version and UTC time without fractions', () => {
    const { version, createdAt, metrics } = baselineOf([]);
    assert.deepEqual(
      { version, createdAt, metrics },
      { version: '1.0', createdAt: '2026-03-04 05:06:07', metrics: [] },
    );
  });

  it('stores counts, weights and the other measures of a method', () => {
    const method = inClass('A', {
      line: 7,
      score: 1.5,
      cyclomatic: { complexity: 4, riskLevel: 'low' },
      halstead: { volume: 10, difficulty: 2, effort: 20 },
      understandability: { complexity: 3, riskLevel: 'low' },
    });
    method.counts.ifCount = 5;
    method.weights = { ...method.weights, ifCount: 1.5 };
    const [row] = baselineOf([method]).metrics;
    assert.partialDeepStrictEqual(row, {
      file: 'src/a.ts',
      class: 'A',
      method: 'f',
      line: 7,
      ifCount: 5,
      ifCountWeight: 1.5,
      score: 1.5,
      cyclomaticComplexity: 4,
      halsteadVolume: 10,
      halsteadDifficulty: 2,
      halsteadEffort: 20,
      understandability: 3,
    });
  });

  it('stores null as the class of a function', () => {
    assert.equal(baselineOf([scored()]).metrics[0]?.class, null);
  });
});

describe('applyBaseline', () => {
  const scoreDelta = (previous: ScoredMethod[], current: ScoredMethod[]) =>
    applyBaseline(current, baselineOf(previous)).map((method) => method.deltas?.score);

  const identities: [name: string, other: Partial<ScoredMethod>][] = [
    ['another file', { file: 'src/b.ts' }],
    ['another class', { scope: { kind: 'class', name: 'B' } }],
    ['no class', { scope: { kind: 'module' } }],
    ['another name', { method: 'g' }],
  ];
  for (const [name, other] of identities) {
    it(`does not match a method of ${name}`, () => {
      const current = inClass('A', { score: 2 });
      assert.deepEqual(scoreDelta([inClass('A', other)], [current]), [undefined]);
    });
  }

  it('matches although the method moved', () => {
    assert.deepEqual(
      scoreDelta([scored({ line: 1, score: 1 })], [scored({ line: 30, score: 3 })]),
      [2],
    );
  });

  it('pairs namesakes in source order, whatever the order of either list', () => {
    const previous = [scored({ line: 20, score: 2 }), scored({ line: 10, score: 1 })];
    const current = [
      scored({ line: 50, score: 10 }),
      scored({ line: 40, score: 10 }),
      scored({ line: 60, score: 10 }),
    ];
    assert.deepEqual(scoreDelta(previous, current), [8, 9, undefined]);
  });

  it('computes every delta as current minus previous', () => {
    const before = scored({
      cyclomatic: { complexity: 5, riskLevel: 'low' },
      halstead: { volume: 10, difficulty: 4, effort: 40 },
      understandability: { complexity: 2, riskLevel: 'low' },
    });
    const after = scored({
      score: 1,
      cyclomatic: { complexity: 3, riskLevel: 'low' },
      halstead: { volume: 12, difficulty: 3, effort: 36 },
      understandability: { complexity: 6, riskLevel: 'medium' },
    });
    after.weights = { ...after.weights, elseCount: 0.5 };
    const [{ deltas }] = applyBaseline([after], baselineOf([before])) as [ScoredMethod];
    assert.deepEqual(deltas, {
      weights: { ...before.weights, elseCount: 0.5 },
      score: 1,
      cyclomatic: -2,
      halstead: { volume: 2, difficulty: -1, effort: -4 },
      understandability: 4,
    });
  });

  it('treats floating point noise as unchanged, but keeps real changes', () => {
    const previous = [scored({ score: 0.3 })];
    assert.deepEqual(scoreDelta(previous, [scored({ score: 0.1 + 0.2 })]), [0]);
    assert.deepEqual(scoreDelta(previous, [scored({ score: 0.301 })]), [0.301 - 0.3]);
  });

  it('returns copies and drops deltas of an earlier comparison', () => {
    const known = scored({ score: 2 });
    const [compared] = applyBaseline([known], baselineOf([scored()])) as [ScoredMethod];
    assert.equal(compared.deltas?.score, 2);
    assert.equal(known.deltas, undefined);

    const stale = scored({ method: 'new', deltas: compared.deltas });
    const [again] = applyBaseline([stale], baselineOf([])) as [ScoredMethod];
    assert.equal('deltas' in again, false);
    assert.equal(stale.deltas, compared.deltas);
  });

  it('does not reorder or consume the baseline', () => {
    const baseline = baselineOf([scored({ line: 2 }), scored({ line: 1 })]);
    const copy = structuredClone(baseline);
    const current = [scored({ line: 9 }), scored({ line: 3 })];
    applyBaseline(current, baseline);
    assert.deepEqual(baseline, copy);
    assert.deepEqual(
      current.map((method) => method.line),
      [9, 3],
    );
  });
});
