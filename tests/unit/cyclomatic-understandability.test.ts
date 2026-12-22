import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { riskLevel } from '../../src/metrics/risk.ts';
import { single } from '../support/unit.ts';

type Case = [what: string, body: string, expected: number];

const wrap = (body: string) => `function f(a, b, c) { ${body} }`;

describe('cyclomatic complexity', () => {
  const cases: Case[] = [
    ['starts at 1', '', 1],
    ['if, else if and else', 'if (a) {} else if (b) {} else {}', 3],
    ['loops', 'for (;;) {} for (a in b) {} for (a of b) {} while (a) {} do {} while (a);', 6],
    ['switch and its cases, not default', 'switch (a) { case 1: case 2: break; default: }', 4],
    ['catch', 'try {} catch {}', 2],
    ['ternary', 'return a ? b : c;', 2],
    ['&& and ||', 'return a && b || c;', 3],
    ['not ??', 'return a ?? b;', 1],
    ['nested functions count towards the outer one', 'g(() => a || b);', 2],
  ];
  for (const [what, body, expected] of cases) {
    it(what, () => assert.equal(single(wrap(body)).cyclomatic.complexity, expected));
  }
});

describe('understandability', () => {
  const cases: Case[] = [
    ['nothing', 'return a;', 0],
    ['if', 'if (a) {}', 1],
    ['nested ifs: 1 + 2 + 3', 'if (a) { if (b) { if (c) {} } }', 6],
    ['ternary inside switch: 1 + 2', 'switch (a) { case 1: return b ? 1 : 2; }', 3],
    [
      'every loop and catch',
      'for (;;) {} for (a in b) {} for (a of b) {} while (a) {} do {} while (a); try {} catch {}',
      6,
    ],
    ['loop content is nested: 1 + 2', 'for (;;) { if (a) {} }', 3],
    ['else adds 1', 'if (a) {} else {}', 2],
    ['else if adds 1, without a level', 'if (a) {} else if (b) {} else {}', 3],
    [
      'content of an else if is one level deep: 1 + 1 + 2',
      'if (a) {} else if (b) { if (c) {} }',
      4,
    ],
    ['content of an else is one level deep: 1 + 1 + 2', 'if (a) {} else { if (c) {} }', 4],
    ['nested functions add nothing themselves', 'g(() => {}); g(function () {});', 0],
    ['if inside a callback', 'g(() => { if (a) {} });', 2],
    ['if inside a nested declaration', 'function g() { if (a) {} }', 2],
    ['if inside an object method', 'return { m() { if (a) {} } };', 2],
    ['one logical sequence', 'return a && b && c;', 1],
    ['a change of operator starts another', 'return a && b || c;', 2],
    ['mixed sequences', 'return a || b && c && a;', 2],
    ['not ??', 'return a ?? b ?? c;', 0],
    ['labelled break and continue', 'x: for (;;) { break x; continue x; }', 3],
    ['not unlabelled ones', 'for (;;) { break; continue; }', 1],
    ['recursion once', 'f(1); f(2);', 1],
    ['optional recursive call', 'f?.(1);', 1],
    ['not other calls', 'g(); a.f(); this.other(); this[f](); a.b.f();', 0],
  ];
  for (const [what, body, expected] of cases) {
    it(what, () => assert.equal(single(wrap(body)).understandability.complexity, expected));
  }

  const recursion: [what: string, member: string, expected: number][] = [
    ['this.name()', 'get() { return this.get(); }', 1],
    ['this?.name()', 'get() { return this?.get(); }', 1],
    ['not delegation to another object', 'get() { return this.cache.get(); }', 0],
    ['get calling #get', 'get() { return this.#get(); }', 0],
    ['#get calling get', '#get() { return this.get(); }', 0],
    ['#get calling #get', '#get() { return this.#get(); }', 1],
    ['a computed call', "get() { return this['get'](); }", 0],
  ];
  for (const [what, member, expected] of recursion) {
    it(`recursion: ${what}`, () => {
      assert.equal(single(`class C { ${member} }`).understandability.complexity, expected);
    });
  }

  for (const code of ['const api = { walk(n) { walk(n); } };', 'x.walk = (n) => walk(n);']) {
    it(`recursion uses the bare name: ${code}`, () => {
      assert.equal(single(code).understandability.complexity, 1);
    });
  }
});

describe('risk level', () => {
  const boundaries = [
    [1, 'low'],
    [5, 'low'],
    [6, 'medium'],
    [10, 'medium'],
    [11, 'high'],
    [15, 'high'],
    [16, 'very_high'],
  ] as const;
  for (const [complexity, level] of boundaries) {
    it(`${complexity} is ${level}`, () => assert.equal(riskLevel(complexity), level));
  }

  it('rates both complexities of a function', () => {
    const method = single(wrap('if (a) {} '.repeat(5)));
    assert.deepEqual(method.cyclomatic, { complexity: 6, riskLevel: 'medium' });
    assert.deepEqual(method.understandability, { complexity: 5, riskLevel: 'low' });
  });
});
