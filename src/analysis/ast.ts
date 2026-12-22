import type { Node } from '@babel/types';

/** Removes the TypeScript wrappers that do not exist at runtime. */
export function unwrap(node: Node): Node {
  switch (node.type) {
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSNonNullExpression':
    case 'TSTypeAssertion':
    case 'TSInstantiationExpression':
      return unwrap(node.expression);
    default:
      return node;
  }
}

export function isElseIf(node: Node, parent: Node): boolean {
  return node.type === 'IfStatement' && parent.type === 'IfStatement' && parent.alternate === node;
}
