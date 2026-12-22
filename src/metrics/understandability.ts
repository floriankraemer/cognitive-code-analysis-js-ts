import type { CallExpression, Node, OptionalCallExpression } from '@babel/types';

import { isElseIf } from '../analysis/ast.ts';
import type { MetricCounter, RatedComplexity } from '../types.ts';
import { riskLevel } from './risk.ts';

/** Add `1 + nesting` and nest their children one level deeper. */
const STRUCTURAL_NODES = new Set<Node['type']>([
  'IfStatement',
  'ConditionalExpression',
  'SwitchStatement',
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'WhileStatement',
  'DoWhileStatement',
  'CatchClause',
]);

/** Nest their children one level deeper without an increment of their own. */
const FUNCTION_NODES = new Set<Node['type']>([
  'ArrowFunctionExpression',
  'FunctionExpression',
  'FunctionDeclaration',
  'ObjectMethod',
]);

/** `else if` is already nested by the outer `if`, so it must not open another level. */
function opensStructure(node: Node, parent: Node): boolean {
  return STRUCTURAL_NODES.has(node.type) && !isElseIf(node, parent);
}

function deepensNesting(node: Node, parent: Node): boolean {
  return FUNCTION_NODES.has(node.type) || opensStructure(node, parent);
}

/** `else` and `else if`: both are the `alternate` of an `if`. */
function isHybrid(node: Node, parent: Node): boolean {
  return parent.type === 'IfStatement' && parent.alternate === node;
}

function isLabelledJump(node: Node): boolean {
  const isJump = node.type === 'BreakStatement' || node.type === 'ContinueStatement';
  return isJump && Boolean(node.label);
}

/** One increment per sequence: `a && b && c` counts once. */
function startsLogicalSequence(node: Node): boolean {
  if (node.type !== 'LogicalExpression' || node.operator === '??') return false;
  return node.left.type !== 'LogicalExpression' || node.left.operator !== node.operator;
}

/**
 * Only bare calls and calls on `this`: `this.cache.get()` inside `get()` is delegation,
 * not recursion.
 */
function calledOwnName({ callee }: CallExpression | OptionalCallExpression): string | undefined {
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type !== 'MemberExpression' && callee.type !== 'OptionalMemberExpression') {
    return undefined;
  }
  if (callee.object.type !== 'ThisExpression' || callee.computed) return undefined;
  const { property } = callee;
  if (property.type === 'PrivateName') return `#${property.id.name}`;
  return property.type === 'Identifier' ? property.name : undefined;
}

function isRecursiveCall(node: Node, callName: string): boolean {
  if (node.type !== 'CallExpression' && node.type !== 'OptionalCallExpression') return false;
  return calledOwnName(node) === callName;
}

export function createUnderstandabilityCounter(callName: string): MetricCounter<RatedComplexity> {
  let score = 0;
  let nesting = 0;
  let isRecursive = false;

  return {
    enter(node, parent) {
      if (opensStructure(node, parent)) score += 1 + nesting;
      if (deepensNesting(node, parent)) nesting += 1;
      if (isHybrid(node, parent)) score += 1;
      if (isLabelledJump(node)) score += 1;
      if (startsLogicalSequence(node)) score += 1;
      isRecursive ||= isRecursiveCall(node, callName);
    },
    leave(node, parent) {
      if (deepensNesting(node, parent)) nesting -= 1;
    },
    result() {
      const complexity = score + (isRecursive ? 1 : 0);
      return { complexity, riskLevel: riskLevel(complexity) };
    },
  };
}
