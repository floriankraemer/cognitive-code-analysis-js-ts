import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { defaultConfig } from '../../src/config.ts';
import { round3, scoreMethod } from '../../src/score.ts';
import { METRIC_NAMES, type MetricCounts } from '../../src/types.ts';
import { single } from '../support/unit.ts';

function score(counts: Partial<MetricCounts>, config = defaultConfig()) {
  const method = single('function f() {}');
  return scoreMethod({ ...method, counts: { ...method.counts, lineCount: 0, ...counts } }, config);
}

describe('score', () => {
  it('is zero at the thresholds', () => {
    const { metrics } = defaultConfig();
    const counts = Object.fromEntries(METRIC_NAMES.map((name) => [name, metrics[name].threshold]));
    assert.equal(score(counts).score, 0);
  });

  it('weighs ln(1 + (value - threshold) / scale) and sums the weights', () => {
    const result = score({ lineCount: 85, argCount: 6 });
    assert.equal(result.weights.lineCount, Math.log(2));
    assert.equal(result.weights.argCount, Math.log(3));
    assert.equal(result.weights.ifCount, 0);
    assert.equal(result.score, 1.792);
  });

  it('ignores a disabled metric', () => {
    const config = defaultConfig();
    config.metrics.argCount.enabled = false;
    const result = score({ argCount: 20 }, config);
    assert.equal(result.weights.argCount, 0);
    assert.equal(result.score, 0);
  });

  const rounding: [value: number, expected: number][] = [
    [0, 0],
    [1.0004999, 1],
    [1.0005, 1.001],
    // Math.round(value * 1000) gets this tie wrong, PHP does not.
    [1.0015, 1.002],
    [2.0794415, 2.079],
    [-1.0005, -1.001],
  ];
  for (const [value, expected] of rounding) {
    it(`rounds ${value} to ${expected}`, () => assert.equal(round3(value), expected));
  }
});
