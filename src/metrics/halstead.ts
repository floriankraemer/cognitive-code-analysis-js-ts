import type { CallExpression, Node, OptionalCallExpression } from '@babel/types';

import { unwrap } from '../analysis/ast.ts';
import type { HalsteadMetrics, MetricCounter } from '../types.ts';

/** Operators are distinct by kind, so every function call is one operator, every `+` another. */
function operatorKind(node: Node): string | undefined {
  switch (node.type) {
    case 'BinaryExpression':
    case 'LogicalExpression':
      return node.operator;
    case 'AssignmentExpression':
      return node.operator === '=' ? 'assign' : undefined;
    case 'VariableDeclarator':
      return node.init ? 'assign' : undefined;
    case 'CallExpression':
    case 'OptionalCallExpression':
      return callKind(node);
    default:
      return undefined;
  }
}

function callKind({ callee }: CallExpression | OptionalCallExpression): string {
  const target = unwrap(callee);
  const isMember = target.type === 'MemberExpression' || target.type === 'OptionalMemberExpression';
  return isMember ? 'method call' : 'function call';
}

/**
 * Operands are distinct by value. Variables get their own prefix so that the string
 * `'a'` and the variable `a` stay two operands; `1` and `'1'` are one, as in PHP.
 */
function operandValue(node: Node, parent: Node): string | undefined {
  switch (node.type) {
    case 'Identifier':
      return isVariableName(node, parent) ? `variable:${node.name}` : undefined;
    case 'ThisExpression':
      return 'variable:this';
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BigIntLiteral':
      return `literal:${node.value}`;
    case 'TemplateLiteral':
      return node.expressions.length === 0 ? `literal:${node.quasis[0]?.value.cooked}` : undefined;
    default:
      return undefined;
  }
}

function isVariableName(node: Node, parent: Node): boolean {
  switch (parent.type) {
    case 'MemberExpression':
    case 'OptionalMemberExpression':
      return parent.computed || parent.property !== node;
    case 'ObjectProperty':
    case 'ObjectMethod':
      return parent.computed || parent.key !== node;
    case 'LabeledStatement':
    case 'BreakStatement':
    case 'ContinueStatement':
      return parent.label !== node;
    case 'CallExpression':
    case 'OptionalCallExpression':
    case 'NewExpression':
      // A function or class name, like a method name, is not a variable (PHP parity).
      return parent.callee !== node;
    case 'PrivateName':
    case 'MetaProperty':
      return false;
    default:
      return true;
  }
}

function calculate(operators: string[], operands: string[]): HalsteadMetrics {
  const distinctOperators = new Set(operators).size;
  const distinctOperands = new Set(operands).size;
  const vocabulary = distinctOperators + distinctOperands;
  const length = operators.length + operands.length;
  const volume = vocabulary === 0 ? 0 : length * Math.log2(vocabulary);
  const difficulty =
    distinctOperands === 0 ? 0 : (distinctOperators / 2) * (operands.length / distinctOperands);

  return { volume, difficulty, effort: difficulty * volume };
}

export function createHalsteadCounter(): MetricCounter<HalsteadMetrics> {
  const operators: string[] = [];
  const operands: string[] = [];

  return {
    enter(node, parent) {
      const operator = operatorKind(node);
      if (operator !== undefined) operators.push(operator);
      const operand = operandValue(node, parent);
      if (operand !== undefined) operands.push(operand);
    },
    result: () => calculate(operators, operands),
  };
}
