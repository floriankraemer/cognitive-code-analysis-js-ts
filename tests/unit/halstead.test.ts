import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { HalsteadMetrics } from '../../src/types.ts';
import { single } from '../support/unit.ts';

/** The formulas of the README, from totals and distinct counts. */
function expected(operators: number, n1: number, N2: number, n2: number): HalsteadMetrics {
  const N = operators + N2;
  const volume = N === 0 ? 0 : N * Math.log2(n1 + n2);
  const difficulty = n2 === 0 ? 0 : (n1 / 2) * (N2 / n2);
  return { volume, difficulty, effort: difficulty * volume };
}

type Counts = [operators: number, distinct: number, operands: number, distinct: number];

describe('halstead', () => {
  it('matches a calculation by hand', () => {
    // Operators: = +. Operands: the parameters a and b, then c, a, b. N = 7, n = 5.
    const { halstead } = single('function f(a, b) { c = a + b; }');
    assert.equal(halstead.volume, 7 * Math.log2(5));
    assert.equal(halstead.difficulty, 5 / 3);
    assert.equal(halstead.effort, (5 / 3) * (7 * Math.log2(5)));
  });

  const cases: [what: string, code: string, counts: Counts][] = [
    ['is zero without operators and operands', 'function f() {}', [0, 0, 0, 0]],
    ['has no difficulty without operands', 'function f() { g(); }', [1, 1, 0, 0]],
    ['counts each binary and logical symbol', 'function f(a) { a + a + a; a && a; }', [3, 2, 6, 1]],
    ['counts = in a declaration with a value', 'function f() { let a = 1, b; }', [1, 1, 3, 3]],
    ['has one operator for function calls', 'function f() { g(); h?.(); }', [2, 1, 0, 0]],
    [
      'has one operator for method calls',
      'function f(a) { a.b(); a?.c(); (a.d as F)(); }',
      [3, 1, 4, 1],
    ],
    ['counts neither new nor the constructed class', 'function f() { new X(1); }', [0, 0, 1, 1]],
    [
      'ignores unary, update and compound operators',
      'function f(a) { !a; a++; a += a; a ||= a; }',
      [0, 0, 7, 1],
    ],
    [
      'ignores ternaries and keywords',
      'function f() { true ? false : null; typeof /x/; }',
      [0, 0, 0, 0],
    ],
    ['ignores property names', 'function f(a) { a.b; a?.c; }', [0, 0, 3, 1]],
    ['counts a computed property', 'function f(a, b) { a[b]; a?.[b]; }', [0, 0, 6, 2]],
    [
      'counts object values, not keys',
      'function f(a) { return { k: a, a, m() {} }; }',
      [0, 0, 3, 1],
    ],
    ['counts computed object keys', 'function f(a) { return { [a]: 1 }; }', [0, 0, 3, 2]],
    ['ignores labels', 'function f() { x: for (;;) { break x; continue x; } }', [0, 0, 0, 0]],
    ['ignores private names', 'class C { #a; m() { this.#a; } }', [0, 0, 1, 1]],
    ['ignores meta properties', 'function f() { new.target; }', [0, 0, 0, 0]],
    ['counts string, number and bigint literals', "function f() { g('s', 2, 3n); }", [1, 1, 3, 3]],
    ["treats 1 and '1' as one operand", "function f() { g(1, '1'); }", [1, 1, 2, 1]],
    ['keeps a variable and a string apart', "function f(a) { g('a'); }", [1, 1, 2, 2]],
    ['counts a template without placeholders', "function f() { g(`t`, 't'); }", [1, 1, 2, 1]],
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the placeholder is the code under test
    ['counts the placeholders, not the template', 'function f(a) { `x${a}y`; }', [0, 0, 2, 1]],
    ['ignores types', 'function f(a: A<B>) { a as C; }', [0, 0, 2, 1]],
  ];
  for (const [what, code, counts] of cases) {
    it(what, () => assert.deepEqual(single(code).halstead, expected(...counts)));
  }
});
