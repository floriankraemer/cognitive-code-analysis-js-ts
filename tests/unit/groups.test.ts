import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { defaultConfig } from '../../src/config.ts';
import { groupByScope, visibleMethods } from '../../src/groups.ts';
import { classMethod } from '../support/report.ts';
import { scored } from '../support/unit.ts';

describe('visibleMethods', () => {
  const methods = [scored({ score: 0.5 }), scored({ score: 0.501 })];

  it('keeps only functions above the threshold', () => {
    assert.deepEqual(visibleMethods(methods, defaultConfig()), [methods[1]]);
  });

  it('keeps all functions, in a new list, when the filter is off', () => {
    const config = { ...defaultConfig(), showOnlyMethodsExceedingThreshold: false };
    const visible = visibleMethods(methods, config);
    assert.deepEqual(visible, methods);
    assert.notEqual(visible, methods);
  });
});

describe('groupByScope', () => {
  it('groups by file and class, modules first, then by class name and file', () => {
    const groups = groupByScope([
      classMethod('B', 'one', { file: 'a.ts' }),
      classMethod('A', 'two', { file: 'b.ts' }),
      scored({ method: 'three', file: 'z.ts' }),
      classMethod('A', 'four', { file: 'a.ts' }),
      scored({ method: 'five', file: 'a.ts' }),
      classMethod('B', 'six', { file: 'a.ts' }),
    ]);
    assert.deepEqual(
      groups.map((group) => group.map(({ method }) => method)),
      [['five'], ['three'], ['four'], ['two'], ['one', 'six']],
    );
  });

  it('is empty without functions', () => assert.deepEqual(groupByScope([]), []));
});
