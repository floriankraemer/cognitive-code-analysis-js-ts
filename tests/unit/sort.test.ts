import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { SORT_FIELDS, sortMethods } from '../../src/sort.ts';
import { METRIC_NAMES, type MetricCounts, type ScoredMethod, UserError } from '../../src/types.ts';
import { scored } from '../support/unit.ts';

/** A method whose every sortable value is derived from `rank`. */
function ranked(rank: number): ScoredMethod {
  const all = Object.fromEntries(METRIC_NAMES.map((name) => [name, rank])) as MetricCounts;
  return scored({
    method: `m${rank}`,
    file: `f${rank}.ts`,
    scope: { kind: 'class', name: `C${rank}` },
    score: rank,
    counts: all,
    weights: all,
    cyclomatic: { complexity: rank, riskLevel: 'low' },
    understandability: { complexity: rank, riskLevel: 'low' },
    halstead: { volume: rank, difficulty: 0, effort: 0 },
  });
}

const order = (methods: ScoredMethod[]) => methods.map((m) => m.method);

describe('sortMethods', () => {
  const methods = [ranked(2), ranked(10), ranked(1)];

  for (const field of METRIC_NAMES.flatMap((name) => [name, `${name}Weight`]).concat([
    'score',
    'halstead',
    'cyclomatic',
    'understandability',
  ])) {
    it(`sorts numerically by ${field} in both directions`, () => {
      assert.deepEqual(order(sortMethods(methods, field, 'asc')), ['m1', 'm2', 'm10']);
      assert.deepEqual(order(sortMethods(methods, field, 'DESC')), ['m10', 'm2', 'm1']);
    });
  }

  for (const field of ['class', 'method', 'file']) {
    it(`sorts as text by ${field}`, () => {
      const [first] = order(sortMethods(methods, field, 'desc'));
      assert.equal(first, 'm2');
    });
  }

  it('offers the fields of the README', () => {
    const fields = [
      'score',
      'halstead',
      'cyclomatic',
      'understandability',
      'class',
      'method',
      'file',
    ];
    const metrics = METRIC_NAMES.flatMap((name) => [name, `${name}Weight`]);
    assert.deepEqual([...SORT_FIELDS].sort(), [...fields, ...metrics].sort());
  });

  it('compares text without regard to case and keeps ties in order', () => {
    const list = ['b', 'A', 'a'].map((method) => scored({ method }));
    assert.deepEqual(order(sortMethods(list, 'method', 'asc')), ['A', 'a', 'b']);
  });

  it('sorts functions without a class first by class', () => {
    const list = [ranked(1), scored({ method: 'free' })];
    assert.deepEqual(order(sortMethods(list, 'class', 'asc')), ['free', 'm1']);
  });

  it('does not change the input', () => {
    sortMethods(methods, 'score', 'asc');
    assert.deepEqual(order(methods), ['m2', 'm10', 'm1']);
  });

  const rejected: [field: string, order: string, message: RegExp][] = [
    ['nope', 'asc', /Invalid sort field "nope"/],
    ['score', 'up', /Invalid sort order "up"/],
  ];
  for (const [field, direction, message] of rejected) {
    it(`rejects ${field} ${direction}`, () => {
      assert.throws(
        () => sortMethods(methods, field, direction),
        (error: Error) => error instanceof UserError && message.test(error.message),
      );
    });
  }
});
