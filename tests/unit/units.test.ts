import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { methods, names } from '../support/unit.ts';

type Case = [what: string, code: string, expected: string[]];

function check(cases: Case[]) {
  for (const [what, code, expected] of cases) {
    it(what, () => assert.deepEqual(names(code), expected));
  }
}

describe('units: naming', () => {
  check([
    ['function declarations', 'function a() {} export function b() {}', ['a', 'b']],
    ['async and generator functions', 'async function a() {} function* b() {}', ['a', 'b']],
    ['variable bindings', 'const a = () => 1; let b = function () {};', ['a', 'b']],
    ['assignments', 'a = () => 1; exports.b = function () {};', ['a', 'exports.b']],
    ['logical assignments', 'a ||= () => 1;', ['a']],
    [
      'this and computed assignments',
      "this.a = () => 1; x['b'] = () => 2; x[c] = () => 3;",
      ['this.a', 'x.b', 'x[c]'],
    ],
    [
      'object methods with their path',
      'const api = { get() {}, list: () => 1 };',
      ['api.get', 'api.list'],
    ],
    ['nested object paths', 'const api = { users: { get() {} } };', ['api.users.get']],
    [
      'object accessors',
      'const o = { get a() { return 1; }, set a(v) {} };',
      ['o.get a', 'o.set a'],
    ],
    [
      'string, number and computed keys',
      "const o = { 'a-b'() {}, 1() {}, ['c']() {} };",
      ['o.a-b', 'o.1', 'o.c'],
    ],
    [
      'computed keys without a name',
      'const o = { [k]() {}, [a.b]() {}, [f()]() {} };',
      ['o.[k]', 'o.[a.b]', 'o.[computed]'],
    ],
    ['functions inside a computed property key', 'const o = { [f(function g() {})]: 1 };', ['g']],
    ['object methods passed to a call', 'register({ run() {} });', ['run']],
    [
      'class members',
      'class C { constructor() {} m() {} static s() {} }',
      ['C::constructor', 'C::m', 'C::s'],
    ],
    [
      'accessors, private members and field functions',
      `class C {
        get a() { return 1; }
        set a(v) {}
        #p() {}
        get #q() { return 1; }
        f = () => 1;
        #g = function () {};
        static accessor h = () => 1;
        i = memo(() => 1);
        value = 1;
        other = compute(1);
        spread = f(...args);
      }`,
      ['C::get a', 'C::set a', 'C::#p', 'C::get #q', 'C::f', 'C::#g', 'C::h', 'C::i'],
    ],
    [
      'class expressions bound to a name',
      'const A = class { m() {} }; b = class Named { m() {} };',
      ['A::m', 'Named::m'],
    ],
    ['named class expressions nothing binds', 'register(class Plugin { m() {} });', ['Plugin::m']],
    ['default exported classes', 'export default class { m() {} }', ['default::m']],
    ['a call result takes the name of the binding', 'const View = memo(() => null);', ['View']],
    ['nested wrappers', 'const View = memo(forwardRef(function (p, r) {}), eq);', ['View']],
    ['only the first function argument takes the name', 'const a = f(() => 1, () => 2);', ['a']],
    [
      'other call arguments are still searched',
      'const a = f(x, () => 1, function g() {});',
      ['a', 'g'],
    ],
    ['anonymous default export', 'export default () => 1;', ['default']],
    ['anonymous default function declaration', 'export default function () {}', ['default']],
    ['named default function declaration', 'export default function a() {}', ['a']],
    ['wrapped default export', 'export default memo(() => null);', ['default']],
    ['default exported object methods', 'export default { setup() {} };', ['setup']],
    ['named function expressions', 'app.get(function handler() {});', ['handler']],
    ['a bound function expression uses the binding', 'const a = function b() {};', ['a']],
    [
      'TypeScript namespaces prefix',
      `namespace A.B { export function f() {} export class C { m() {} } }
       namespace D { namespace E { const g = () => 1; } }`,
      ['A.B.f', 'A.B.C::m', 'D.E.g'],
    ],
    [
      'TypeScript wrappers around a bound function',
      'const a = (() => 1) as F; b = (() => 1)!;',
      ['a', 'b'],
    ],
    [
      'functions declared inside anonymous functions',
      '(function () { function a() {} })(); app.get(() => { const b = () => 1; });',
      ['a', 'b'],
    ],
  ]);

  it('reports the line of the function', () => {
    assert.deepEqual(
      methods('\n\nfunction a() {}\nconst b = () => 1;').map((m) => m.line),
      [3, 4],
    );
  });
});

describe('units: not measured', () => {
  check([
    ['top-level code', 'if (a) { b(); }', []],
    ['anonymous callbacks', "app.get('/', () => 1); items.map(function (x) { return x; });", []],
    ['immediately invoked functions', '(() => 1)(); (function () {})();', []],
    [
      'nested functions',
      'function a() { function b() {} const c = () => 1; return class { m() {} }; }',
      ['a'],
    ],
    ['anonymous classes', 'register(class { m() {} });', []],
    ['class static blocks', 'class C { static { if (a) b(); } }', []],
    [
      'overload signatures and declared functions',
      `function f(a: string): void;
       declare function g(): void;
       class C { m(a: string): void; m(a: any) {} }`,
      ['C::m'],
    ],
    ['abstract methods', 'abstract class C { abstract a(): void; b() {} }', ['C::b']],
    ['declared modules without a body', "declare module 'x';", []],
    ['interfaces and types', 'interface I { m(): void } type F = () => void;', []],
    ['declarations without a value', 'let a; const [b] = c;', []],
  ]);
});

describe('@cca-ignore', () => {
  const ignore = '// @cca-ignore\n';
  const ignored: [string, string][] = [
    ['a function', `${ignore}function a() {}`],
    ['an exported function', `${ignore}export function a() {}`],
    ['a default export', `${ignore}export default () => 1;`],
    ['a variable binding', `${ignore}const a = () => 1;`],
    ['an exported binding', `${ignore}export const a = () => 1;`],
    ['an assignment', `${ignore}a = () => 1;`],
    ['a comment before the value', 'const a = /* @cca-ignore */ () => 1;'],
    ['a wrapped function', `${ignore}const a = memo(() => 1);`],
    ['a class and all its members', `${ignore}export class C { m() {} f = () => 1; }`],
    ['an object method', 'const o = { /* @cca-ignore */ a() {} };'],
    ['an object property', 'const o = { /* @cca-ignore */ a: () => 1 };'],
    ['a class member', 'class C { /** @cca-ignore */ m() {} }'],
    ['a class field value', 'class C { f = /* @cca-ignore */ () => 1; }'],
    ['a namespaced function', `namespace N {\n${ignore}function a() {} }`],
  ];
  for (const [what, code] of ignored) {
    it(`leaves out ${what}`, () => assert.deepEqual(names(code), []));
  }

  it('leaves out only the annotated function', () => {
    assert.deepEqual(names(`${ignore}function a() {}\nfunction b() {}`), ['b']);
  });
});
