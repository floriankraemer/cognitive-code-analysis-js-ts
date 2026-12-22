import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { analyseSource } from '../../src/analysis/analyse-source.ts';
import { defaultConfig } from '../../src/config.ts';
import { scoreMethod } from '../../src/score.ts';

/**
 * Printed by cognitive-code-analysis (PHP) for tests/TestCode/Paginator.php: lines, arguments,
 * returns, variables, property accesses, ifs, if nesting, elses, score, Halstead volume,
 * difficulty, effort, cyclomatic complexity, understandability.
 */
// biome-ignore format: a table
const PHP: Record<string, number[]> = {
  constructor: [10, 2, 0, 1, 1, 1, 1, 0, 0, 23.219, 2.333, 54.178, 2, 1],
  getQuery: [4, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0],
  getFetchJoinCollection: [4, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0],
  getUseOutputWalkers: [4, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0],
  setUseOutputWalkers: [6, 1, 1, 1, 1, 0, 0, 0, 0, 7.925, 1, 7.925, 1, 0],
  count: [12, 0, 1, 1, 1, 1, 1, 0, 0, 39.303, 4.667, 183.414, 3, 3],
  getIterator: [46, 0, 2, 9, 2, 3, 2, 2, 2.079, 376.047, 13.909, 5230.466, 5, 8],
  cloneQuery: [13, 1, 1, 3, 0, 0, 0, 0, 0, 49.114, 3.25, 159.621, 2, 1],
  useOutputWalker: [8, 1, 2, 1, 1, 1, 1, 0, 0, 14, 2, 28, 2, 1],
  appendTreeWalker: [11, 2, 0, 1, 0, 1, 1, 0, 0, 41.359, 5, 206.797, 2, 1],
  getCountQuery: [25, 0, 1, 4, 1, 2, 1, 1, 0, 136.307, 3.571, 486.81, 3, 3],
  unbindUnusedQueryParams: [17, 1, 0, 6, 0, 1, 1, 0, 0.336, 107.242, 5.714, 612.814, 4, 4],
  convertWhereInIdentifiersToDatabaseValues: [11, 1, 1, 5, 1, 0, 0, 0, 0.182, 85.588, 3.75, 320.955, 1, 0],
};

const SOURCE = readFileSync(new URL('../fixtures/paginator.ts', import.meta.url), 'utf8');

function measured(source: string): Record<string, number[]> {
  const round = (value: number) => Number(value.toFixed(3));
  return Object.fromEntries(
    analyseSource(source, 'paginator.ts').map((method) => {
      const { counts, score } = scoreMethod(method, defaultConfig());
      const { volume, difficulty, effort } = method.halstead;
      const halstead = [volume, difficulty, effort].map(round);
      const rated = [method.cyclomatic.complexity, method.understandability.complexity];
      return [method.method, [...Object.values(counts), score, ...halstead, ...rated]];
    }),
  );
}

/** Where JavaScript says something that PHP's parser does not see as a variable or property. */
const LANGUAGE_REWRITES: [RegExp, string][] = [
  // `Query::HINT` is a class constant in PHP, `Query.HINT` is a property access on a variable.
  [/\b(Query|WhereInWalker|CountWalker)\.[A-Z_]+\b/g, 'true'],
  // `X::class` is a constant in PHP, a class passed as a value is a variable name.
  [/\b\w*Walker\b(?=\))/g, 'true'],
  // `instanceof` is a binary operator in JavaScript only.
  [/ instanceof QueryBuilder/g, ''],
  // `clone`, `isset`, `$a[] =` and `(bool)` are language constructs in PHP, calls in JavaScript.
  [/clone\((query(\.getParameters\(\))?)\)/g, '$1'],
  [/isset\((parameterMappings\[parameterName\])\)/g, '$1'],
  [/hints\.push\(walkerClass\)/g, 'hints[true] = walkerClass'],
  [/Boolean\((query\.getHint\(true\))\)/g, '$1'],
  // PHP's `foreach` over an array is no call.
  [/parameters\.entries\(\)/g, 'parameters'],
];

const [PROPERTIES, SCORE, VOLUME, DIFFICULTY, EFFORT] = [4, 8, 9, 10, 11];

function halstead(volume: number, difficulty: number, effort: number): Record<number, number> {
  return { [VOLUME]: volume, [DIFFICULTY]: difficulty, [EFFORT]: effort };
}

type Difference = [rule: string, changes: Record<number, number>];

// A Map, because TypeScript cannot type a `constructor` key in a Record literal.
const DIFFERENCES = new Map<string, Difference>([
  ['constructor', ['instanceof is a binary operator', halstead(33.688, 3, 101.065)]],
  [
    'getIterator',
    [
      'class constants are property accesses, class names are operands',
      { [PROPERTIES]: 5, [SCORE]: 2.144, ...halstead(430.447, 11.4, 4907.097) },
    ],
  ],
  ['cloneQuery', ['clone() is a function call', halstead(58.954, 4.875, 287.403)]],
  [
    'useOutputWalker',
    [
      'class constants are property accesses, Boolean() is a function call',
      { [PROPERTIES]: 2, ...halstead(23.265, 2.5, 58.162) },
    ],
  ],
  [
    'appendTreeWalker',
    [
      'class constants are property accesses, push() is a method call',
      { [PROPERTIES]: 1, ...halstead(50.532, 4.5, 227.396) },
    ],
  ],
  [
    'getCountQuery',
    [
      'class constants are property accesses, class names are operands',
      { [PROPERTIES]: 3, ...halstead(172.078, 3, 516.235) },
    ],
  ],
  [
    'unbindUnusedQueryParams',
    ['isset() and entries() are calls', halstead(114.161, 5.714, 652.35)],
  ],
  [
    'convertWhereInIdentifiersToDatabaseValues',
    [
      'class constants are property accesses, class names are operands',
      { [PROPERTIES]: 2, ...halstead(100.324, 3.188, 319.781) },
    ],
  ],
]);

describe('parity with the PHP version on the Doctrine paginator', () => {
  const actual = measured(SOURCE);

  it('is exact when PHP-only constructs are written the way PHP counts them', () => {
    const rewritten = LANGUAGE_REWRITES.reduce(
      (source, [pattern, replacement]) => source.replace(pattern, replacement),
      SOURCE,
    );
    assert.deepEqual(measured(rewritten), PHP);
  });

  it('measures the same methods', () => {
    assert.deepEqual(Object.keys(actual), Object.keys(PHP));
  });

  for (const [method, values] of Object.entries(PHP)) {
    const [rule, changes] = DIFFERENCES.get(method) ?? [];
    const title = rule ? `${method} differs: ${rule}` : `${method} equals PHP`;
    const expected = values.map((value, index) => changes?.[index] ?? value);
    it(title, () => assert.deepEqual(actual[method], expected));
  }
});
