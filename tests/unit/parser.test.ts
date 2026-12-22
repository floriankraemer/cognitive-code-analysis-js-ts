import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { names } from '../support/unit.ts';

describe('parser', () => {
  for (const extension of ['js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'mts', 'cts', 'TS']) {
    it(`parses .${extension} files`, () => {
      assert.deepEqual(names('function f() { return 1; }', `a.${extension}`), ['f']);
    });
  }

  for (const extension of ['js', 'jsx', 'mjs', 'cjs', 'tsx']) {
    it(`accepts JSX in .${extension}`, () => {
      const code = 'const View = () => <div>{1}</div>;';
      assert.deepEqual(names(code, `a.${extension}`), ['View']);
    });
  }

  for (const extension of ['ts', 'mts', 'cts']) {
    it(`reads <T>x as a cast in .${extension}`, () => {
      const code = 'function f(x: unknown) { return <string>x; }';
      assert.deepEqual(names(code, `a.${extension}`), ['f']);
    });
  }

  const accepted: [string, string][] = [
    ['a hashbang', '#!/usr/bin/env node\nfunction f() {}'],
    ['decorators, parameter decorators included', '@A() class C { @B m(@D x: number) {} }'],
    ['auto accessors', 'class C { accessor x = 1; m() {} }'],
    ['a top-level return', 'function f() {}\nreturn;'],
    ['import syntax next to declarations', "import a from 'a';\nfunction f() {}"],
    ['a semantic error such as a duplicate declaration', 'let a; let a; function f() {}'],
  ];
  for (const [what, code] of accepted) {
    it(`accepts ${what}`, () => {
      assert.equal(names(code).length, 1);
    });
  }

  it('throws on a syntax error', () => {
    assert.throws(() => names('function ('), SyntaxError);
  });

  it('rejects type annotations in JavaScript files', () => {
    assert.throws(() => names('function f(a: number) {}', 'a.js'), SyntaxError);
  });
});
