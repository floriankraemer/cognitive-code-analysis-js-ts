import type { Node } from '@babel/types';
import { isElseIf, unwrap } from '../analysis/ast.ts';
import type { FunctionNode, FunctionUnit, MetricCounter, MetricCounts } from '../types.ts';

interface State {
  returns: number;
  ifs: number;
  elses: number;
  depth: number;
  maxDepth: number;
  variables: Set<string>;
  properties: Set<string>;
  callees: Set<Node>;
  parameters: Set<string>;
}

export function createCognitiveCounter(unit: FunctionUnit): MetricCounter<MetricCounts> {
  const state: State = {
    returns: 0,
    ifs: 0,
    elses: 0,
    depth: 0,
    maxDepth: 0,
    variables: new Set(),
    properties: new Set(),
    callees: new Set(),
    parameters: new Set(unit.node.params.flatMap(bindingNames)),
  };
  return {
    enter(node, parent) {
      countBranches(state, node, parent);
      countDeclarations(state, node);
      countMembers(state, node);
    },
    leave(node, parent) {
      if (node.type === 'IfStatement' && !isElseIf(node, parent)) {
        state.depth -= 1;
      }
    },
    result: () => toCounts(state, unit.node),
  };
}

function toCounts(state: State, node: FunctionNode): MetricCounts {
  const { start, end } = node.loc ?? { start: { line: 0 }, end: { line: 0 } };
  return {
    lineCount: end.line - start.line + 1,
    argCount: node.params.filter((param) => !isThisParameter(param)).length,
    returnCount: state.returns,
    variableCount: state.variables.size,
    propertyCallCount: state.properties.size,
    ifCount: state.ifs,
    ifNestingLevel: state.maxDepth,
    elseCount: state.elses,
  };
}

function isThisParameter(param: Node): boolean {
  return param.type === 'Identifier' && param.name === 'this';
}

function countBranches(state: State, node: Node, parent: Node): void {
  if (node.type === 'ReturnStatement') {
    state.returns += 1;
    return;
  }
  if (node.type !== 'IfStatement') {
    return;
  }
  // Every `else` and `else if` is the alternate of exactly one `if`.
  state.elses += node.alternate ? 1 : 0;
  if (isElseIf(node, parent)) {
    return;
  }
  state.ifs += 1;
  state.depth += 1;
  state.maxDepth = Math.max(state.maxDepth, state.depth);
}

function countDeclarations(state: State, node: Node): void {
  if (node.type === 'ThisExpression') {
    // `this` can never clash with a declared name.
    state.variables.add('this');
    return;
  }
  for (const name of declaredNames(node)) {
    if (!state.parameters.has(name)) {
      state.variables.add(name);
    }
  }
}

function declaredNames(node: Node): string[] {
  switch (node.type) {
    case 'VariableDeclarator':
      return bindingNames(node.id);
    case 'CatchClause':
      return node.param ? bindingNames(node.param) : [];
    case 'FunctionDeclaration':
    case 'FunctionExpression':
      return [...(node.id ? [node.id.name] : []), ...node.params.flatMap(bindingNames)];
    case 'ArrowFunctionExpression':
    case 'ObjectMethod':
      return node.params.flatMap(bindingNames);
    default:
      return [];
  }
}

function bindingNames(pattern: Node): string[] {
  switch (pattern.type) {
    case 'Identifier':
      return pattern.name === 'this' ? [] : [pattern.name];
    case 'ObjectPattern':
      return pattern.properties.flatMap(bindingNames);
    case 'ObjectProperty':
      return bindingNames(pattern.value);
    case 'ArrayPattern':
      return pattern.elements.flatMap((element) => (element ? bindingNames(element) : []));
    case 'AssignmentPattern':
      return bindingNames(pattern.left);
    case 'RestElement':
      return bindingNames(pattern.argument);
    case 'TSParameterProperty':
      return bindingNames(pattern.parameter);
    default:
      return [];
  }
}

/** A method that is called is not a property access; its parent is always entered first. */
function countMembers(state: State, node: Node): void {
  switch (node.type) {
    case 'CallExpression':
    case 'OptionalCallExpression':
    case 'NewExpression':
      state.callees.add(unwrap(node.callee));
      return;
    case 'TaggedTemplateExpression':
      state.callees.add(unwrap(node.tag));
      return;
    case 'MemberExpression':
    case 'OptionalMemberExpression':
      if (!node.computed && !state.callees.has(node)) {
        addProperty(state, node.property);
      }
  }
}

function addProperty(state: State, property: Node): void {
  if (property.type === 'Identifier') {
    state.properties.add(property.name);
  }
  if (property.type === 'PrivateName') {
    state.properties.add(`#${property.id.name}`);
  }
}
