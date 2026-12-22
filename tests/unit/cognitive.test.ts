import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { MetricName } from '../../src/types.ts';
import { single } from '../support/unit.ts';

type Case = [what: string, code: string, expected: number];

function check(metric: MetricName, cases: Case[]) {
  describe(metric, () => {
    for (const [what, code, expected] of cases) {
      it(what, () => assert.equal(single(code).counts[metric], expected));
    }
  });
}

check('lineCount', [
  ['one line', 'function f() {}', 1],
  ['first to last line', 'function f() {\n  a();\n\n}', 4],
  ['includes method decorators', 'class C {\n  @A\n  @B()\n  m() {\n  }\n}', 4],
]);

check('argCount', [
  ['all kinds of parameters', 'function f(a, { b, c }, [d], e = 1, ...g) {}', 5],
  ['without a this parameter', 'function f(this: Window, a: number) {}', 1],
  ['parameter properties', 'class C { constructor(private a: A, readonly b = 1) {} }', 2],
]);

check('returnCount', [
  ['including nested functions', 'function f() { a(() => { return 1; }); return 2; }', 2],
  ['not the expression body of an arrow', 'const f = () => 1;', 0],
]);

check('variableCount', [
  ['distinct names', 'function f() { let a, b; { let a; } var c = 1; }', 3],
  ['destructuring', 'function f(x) { const { a, b: [c, , d = 1], ...e } = x; }', 4],
  ['loop bindings', 'function f(x) { for (const a of x) {} for (let i = 0; ; ) {} }', 2],
  ['catch bindings', 'function f() { try {} catch (e) {} try {} catch {} }', 1],
  ['destructured catch bindings', 'function f() { try {} catch ({ message }) {} }', 1],
  ['names and parameters of nested functions', 'function f() { function g(a) {} h((b) => b); }', 3],
  ['named function expressions', 'function f() { h(function g(a) {}); h(function () {}); }', 2],
  ['nested object method parameters', 'function f() { return { m(a) {} }; }', 1],
  ['this once', 'function f() { this.a = this.b; }', 1],
  ['not names equal to a parameter', 'function f(a, { b }) { let a; g((b) => b); }', 0],
  ['not a shadowed parameter property', 'class C { constructor(private a) { let a; } }', 0],
  ['not names read from outer scopes', 'function f() { return outer + imported; }', 0],
  ['not a nested class and its content', 'function f() { class A { m(x) { let y; } } }', 0],
  ['not a nested class expression', 'function f() { return class B { m(x) {} }; }', 0],
]);

check('propertyCallCount', [
  ['distinct names', 'function f(a, b) { a.x = b.x + a.y; }', 2],
  ['chains', 'function f(a) { return a.b.c; }', 2],
  ['not a called method', 'function f(a) { a.b(); new a.C(); a.d`x`; }', 0],
  ['the object of a called method', 'function f(a) { a.b.c(); }', 1],
  ['not a called method behind a TypeScript wrapper', 'function f(a) { (a.b as F)(); a.c!(); }', 0],
  ['not computed access', "function f(a, b) { return a[b] + a['c']; }", 0],
  ['optional chaining', 'function f(a) { return a?.b?.c; }', 2],
  ['not an optional call', 'function f(a) { a?.b(); a.c?.(); }', 0],
  ['private names, apart from public ones', 'class C { #a; m() { return this.a + this.#a; } }', 2],
  ['not the own decorators', 'class C { @a.b.c m() {} }', 0],
]);

check('ifCount', [
  ['sequential ifs', 'function f(a) { if (a) {} if (a) {} }', 2],
  ['not else if', 'function f(a) { if (a) {} else if (a) {} else if (a) {} }', 1],
  ['an if in an else block', 'function f(a) { if (a) {} else { if (a) {} } }', 2],
  [
    'not ternaries, switch or logical operators',
    'function f(a) { switch (a) {} return a && a ? 1 : 2; }',
    0,
  ],
]);

check('ifNestingLevel', [
  ['siblings stay at one', 'function f(a) { if (a) {} if (a) {} }', 1],
  ['nested', 'function f(a) { if (a) { if (a) { if (a) {} } } if (a) {} }', 3],
  [
    'else if adds no level',
    'function f(a) { if (a) {} else if (a) { if (a) {} } else if (a) {} }',
    2,
  ],
  ['an if in an else block does', 'function f(a) { if (a) {} else { if (a) {} } }', 2],
  ['across nested functions', 'function f(a) { if (a) { g(() => { if (a) {} }); } }', 2],
  ['loops add no level', 'function f(a) { for (;;) { while (a) { if (a) {} } } }', 1],
]);

check('elseCount', [
  ['else', 'function f(a) { if (a) {} else {} }', 1],
  [
    'every else if and else',
    'function f(a) { if (a) {} else if (a) {} else if (a) {} else {} }',
    3,
  ],
  ['without braces', 'function f(a) { if (a) b(); else if (a) c(); }', 1],
]);
