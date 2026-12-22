import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Node } from '@babel/types';

import { parseSource } from '../../src/analysis/parser.ts';
import { walkChildren } from '../../src/analysis/walker.ts';

function visited(code: string, skip: string[] = []) {
  const entered: string[] = [];
  const left: string[] = [];
  walkChildren(parseSource(code, 'a.ts').program, {
    enter(node: Node) {
      entered.push(node.type);
      return !skip.includes(node.type);
    },
    leave(node: Node) {
      left.push(node.type);
    },
  });
  return { entered, left };
}

describe('walkChildren', () => {
  it('visits descendants in source order, without the root', () => {
    assert.deepEqual(visited('a = b;').entered, [
      'ExpressionStatement',
      'AssignmentExpression',
      'Identifier',
      'Identifier',
    ]);
  });

  it('skips types', () => {
    const { entered } = visited('let a: Map<string, number>; interface I { x: y } type T = U;');
    assert.deepEqual(entered, ['VariableDeclaration', 'VariableDeclarator', 'Identifier']);
  });

  const runtime: [string, string][] = [
    ['TSAsExpression', 'a as b;'],
    ['TSSatisfiesExpression', 'a satisfies b;'],
    ['TSNonNullExpression', 'a!;'],
    ['TSTypeAssertion', '<b>a;'],
    ['TSInstantiationExpression', 'a<b>;'],
    ['TSParameterProperty', 'class C { constructor(private a: B) {} }'],
    ['TSModuleBlock', 'namespace N { f(); }'],
    ['TSExportAssignment', 'export = a;'],
  ];
  for (const [type, code] of runtime) {
    it(`keeps ${type}`, () => {
      assert.ok(visited(code).entered.includes(type));
    });
  }

  it('does not descend when enter returns false, but still calls leave', () => {
    const { entered, left } = visited('f(a);', ['CallExpression']);
    assert.deepEqual(entered, ['ExpressionStatement', 'CallExpression']);
    assert.deepEqual(left, ['CallExpression', 'ExpressionStatement']);
  });
});
