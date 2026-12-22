import type { Node } from '@babel/types';

import type { MetricCounter, RatedComplexity } from '../types.ts';
import { riskLevel } from './risk.ts';

const DECISION_NODES = new Set<Node['type']>([
  'IfStatement',
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'WhileStatement',
  'DoWhileStatement',
  'SwitchStatement',
  'CatchClause',
  'ConditionalExpression',
]);

/** `??` is deliberately absent: the PHP tool does not treat null coalescing as a branch. */
function isDecisionPoint(node: Node): boolean {
  if (node.type === 'SwitchCase') return Boolean(node.test);
  if (node.type === 'LogicalExpression') return node.operator !== '??';
  return DECISION_NODES.has(node.type);
}

export function createCyclomaticCounter(): MetricCounter<RatedComplexity> {
  let complexity = 1;

  return {
    enter(node) {
      if (isDecisionPoint(node)) complexity += 1;
    },
    result: () => ({ complexity, riskLevel: riskLevel(complexity) }),
  };
}
