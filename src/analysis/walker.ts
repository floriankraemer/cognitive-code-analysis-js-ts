import type { Node } from '@babel/types';

export interface WalkVisitor {
  /** Returning `false` skips the children of the node; `leave` still runs. */
  enter(node: Node, parent: Node): boolean | undefined;
  leave(node: Node, parent: Node): void;
}

/**
 * TypeScript nodes that contain runtime code. All other `TS*` nodes are types,
 * and names in types must not count as variables or operands.
 */
const RUNTIME_TS_NODES = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'TSTypeAssertion',
  'TSInstantiationExpression',
  'TSParameterProperty',
  'TSModuleDeclaration',
  'TSModuleBlock',
  'TSExportAssignment',
]);

const NON_CHILD_KEYS = new Set([
  'loc',
  'extra',
  'leadingComments',
  'innerComments',
  'trailingComments',
]);

/** Visits the descendants of `root` in source order, without `root` itself. */
export function walkChildren(root: Node, visitor: WalkVisitor): void {
  for (const child of childNodes(root)) {
    if (visitor.enter(child, root) !== false) {
      walkChildren(child, visitor);
    }
    visitor.leave(child, root);
  }
}

function childNodes(node: Node): Node[] {
  return Object.entries(node)
    .filter(([key]) => !NON_CHILD_KEYS.has(key))
    .flatMap(([, value]) => (Array.isArray(value) ? value : [value]))
    .filter(isRuntimeNode);
}

function isRuntimeNode(value: unknown): value is Node {
  if (typeof value !== 'object' || value === null || !('type' in value)) {
    return false;
  }
  const { type } = value;
  return typeof type === 'string' && (!type.startsWith('TS') || RUNTIME_TS_NODES.has(type));
}
