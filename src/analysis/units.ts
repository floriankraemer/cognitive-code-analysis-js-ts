import type {
  CallExpression,
  Class,
  ClassBody,
  Expression,
  File,
  Node,
  ObjectMethod,
  ObjectProperty,
  TSModuleDeclaration,
} from '@babel/types';
import type { FunctionNode, FunctionUnit, Scope } from '../types.ts';
import { unwrap } from './ast.ts';
import { hasIgnoreAnnotation } from './ignore.ts';
import { walkChildren } from './walker.ts';

interface Context {
  units: FunctionUnit[];
  /** Enclosing TS namespaces, with a trailing dot. */
  namespace: string;
  /** Names of the enclosing object literals. */
  path: string;
  /** Set when a statement wrapping the current node carries the ignore annotation. */
  ignored: boolean;
}

const MODULE_SCOPE: Scope = { kind: 'module' };

/** Nodes whose leading comments belong to the function or class they wrap. */
const ANNOTATABLE_WRAPPERS = new Set([
  'ExportNamedDeclaration',
  'ExportDefaultDeclaration',
  'VariableDeclaration',
  'ExpressionStatement',
]);

export function findUnits(file: File): FunctionUnit[] {
  const context: Context = { units: [], namespace: '', path: '', ignored: false };
  visit(file.program, context);
  return context.units;
}

function visit(node: Node, context: Context): void {
  const ignored = context.ignored || hasIgnoreAnnotation(node);
  const own = { ...context, ignored };
  switch (node.type) {
    case 'FunctionDeclaration':
      addFunction(node, node.id?.name ?? 'default', own);
      break;
    case 'ClassDeclaration':
    case 'ClassExpression':
      visitClass(node, node.id?.name, own);
      break;
    case 'VariableDeclarator':
      visitBinding(node.init, targetName(node.id), own);
      break;
    case 'AssignmentExpression':
      visitBinding(node.right, targetName(node.left), own);
      break;
    case 'ExportDefaultDeclaration':
      visitDefaultExport(node.declaration, own);
      break;
    case 'ObjectMethod':
      addFunction(node, own.path + objectMethodName(node), own, keyName(node));
      break;
    case 'ObjectProperty':
      visitProperty(node, own);
      break;
    case 'TSModuleDeclaration':
      visitNamespace(node, context);
      break;
    case 'FunctionExpression':
      // A named one is a unit even when nothing binds it.
      if (node.id) {
        addFunction(node, node.id.name, own);
        break;
      }
      visitChildren(node, context);
      break;
    default:
      visitChildren(node, { ...context, ignored: ANNOTATABLE_WRAPPERS.has(node.type) && ignored });
  }
}

function visitChildren(node: Node, context: Context): void {
  const isFunction = node.type.includes('Function');
  const inner = isFunction ? { ...context, path: '' } : context;
  walkChildren(node, {
    enter(child) {
      visit(child, inner);
      return false;
    },
    leave() {},
  });
}

/** Visits a value that a variable, assignment, property or default export gives a name to. */
function visitBinding(value: Node | null | undefined, name: string, context: Context): void {
  if (!value) {
    return;
  }
  const node = unwrap(value);
  const ignored = context.ignored || hasIgnoreAnnotation(value) || hasIgnoreAnnotation(node);
  const own = { ...context, ignored };
  const fullName = context.path + name;
  switch (node.type) {
    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
      addFunction(node, fullName, own);
      break;
    case 'ClassExpression':
      visitClass(node, node.id?.name ?? fullName, own);
      break;
    case 'CallExpression':
      visitCall(node, name, own);
      break;
    case 'ObjectExpression':
      visitChildren(node, { ...context, path: `${fullName}.`, ignored: false });
      break;
    default:
      visit(node, { ...context, ignored: false });
  }
}

/** `memo(() => ...)` and alike: the first function argument takes the name of the call's target. */
function visitCall(call: CallExpression, name: string, context: Context): void {
  const wrapped = call.arguments.find(isWrappable);
  const others = { ...context, ignored: false };
  visit(call.callee, others);
  for (const argument of call.arguments) {
    if (argument === wrapped) {
      visitBinding(argument, name, context);
      continue;
    }
    visit(argument, others);
  }
}

function isWrappable(argument: CallExpression['arguments'][number]): boolean {
  const { type } = unwrap(argument);
  return ['FunctionExpression', 'ArrowFunctionExpression', 'CallExpression'].includes(type);
}

function visitDefaultExport(declaration: Node, context: Context): void {
  const node = unwrap(declaration);
  if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
    visitClass(node, node.id?.name ?? 'default', context);
    return;
  }
  if (node.type === 'FunctionDeclaration') {
    visit(node, context);
    return;
  }
  if (node.type === 'ObjectExpression') {
    visitChildren(node, { ...context, ignored: false });
    return;
  }
  visitBinding(node, 'default', context);
}

function visitProperty(property: ObjectProperty, context: Context): void {
  if (property.computed) {
    visit(property.key, { ...context, ignored: false });
  }
  visitBinding(property.value, keyName(property), context);
}

function visitNamespace(declaration: TSModuleDeclaration, context: Context): void {
  const namespace = `${context.namespace}${targetName(declaration.id)}.`;
  if (declaration.body) {
    visitChildren(declaration.body, { ...context, namespace, path: '', ignored: false });
  }
}

function objectMethodName(method: ObjectMethod): string {
  const prefix = method.kind === 'method' ? '' : `${method.kind} `;
  return prefix + keyName(method);
}

function addFunction(
  node: FunctionNode,
  method: string,
  context: Context,
  callName = lastName(method),
): void {
  if (context.ignored) {
    return;
  }
  context.units.push({
    scope: MODULE_SCOPE,
    method: context.namespace + method,
    callName,
    node,
  });
}

function lastName(name: string): string {
  if (name.endsWith(']')) {
    return name.slice(name.lastIndexOf('['));
  }
  return name.slice(name.lastIndexOf('.') + 1);
}

function visitClass(node: Class, name: string | undefined, context: Context): void {
  if (context.ignored || name === undefined) {
    return;
  }
  const scope: Scope = { kind: 'class', name: context.namespace + name };
  for (const member of node.body.body) {
    addMember(member, scope, context.units);
  }
}

function addMember(member: ClassBody['body'][number], scope: Scope, units: FunctionUnit[]): void {
  if (hasIgnoreAnnotation(member)) {
    return;
  }
  switch (member.type) {
    case 'ClassMethod':
    case 'ClassPrivateMethod': {
      const name = keyName(member);
      const isAccessor = member.kind === 'get' || member.kind === 'set';
      const method = isAccessor ? `${member.kind} ${name}` : name;
      units.push({ scope, method, callName: name, node: member });
      return;
    }
    case 'ClassProperty':
    case 'ClassPrivateProperty':
    case 'ClassAccessorProperty': {
      const node = member.value && functionIn(member.value);
      if (node) {
        const name = keyName(member);
        units.push({ scope, method: name, callName: name, node });
      }
    }
  }
}

function functionIn(value: Expression): FunctionNode | undefined {
  const node = unwrap(value);
  if (node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
    return hasIgnoreAnnotation(node) ? undefined : node;
  }
  if (node.type !== 'CallExpression') {
    return undefined;
  }
  const wrapped = node.arguments.find(isWrappable);
  return wrapped && wrapped.type !== 'SpreadElement' && wrapped.type !== 'ArgumentPlaceholder'
    ? functionIn(wrapped)
    : undefined;
}

function keyName(member: { key: Node; computed?: boolean | null }): string {
  return member.computed ? computedName(member.key) : targetName(member.key);
}

function computedName(key: Node): string {
  if (key.type === 'StringLiteral' || key.type === 'NumericLiteral') {
    return String(key.value);
  }
  return `[${targetName(key) || 'computed'}]`;
}

/** The dotted name of an identifier, key or member chain; empty when it has none. */
function targetName(node: Node): string {
  switch (node.type) {
    case 'Identifier':
      return node.name;
    case 'PrivateName':
      return `#${node.id.name}`;
    case 'StringLiteral':
    case 'NumericLiteral':
      return String(node.value);
    case 'ThisExpression':
      return 'this';
    case 'MemberExpression':
      return memberName(node.object, node.property, node.computed);
    case 'TSQualifiedName':
      return `${targetName(node.left)}.${node.right.name}`;
    default:
      return '';
  }
}

function memberName(object: Node, property: Node, computed: boolean): string {
  const owner = targetName(unwrap(object));
  const name = computed ? computedName(property) : targetName(property);
  if (owner === '') {
    return name;
  }
  return name.startsWith('[') ? owner + name : `${owner}.${name}`;
}
