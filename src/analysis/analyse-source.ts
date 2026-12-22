import type { Node } from '@babel/types';
import { createCognitiveCounter } from '../metrics/cognitive.ts';
import { createCyclomaticCounter } from '../metrics/cyclomatic.ts';
import { createHalsteadCounter } from '../metrics/halstead.ts';
import { createUnderstandabilityCounter } from '../metrics/understandability.ts';
import type { FunctionUnit, MethodMetrics, MetricCounter } from '../types.ts';
import { parseSource } from './parser.ts';
import { findUnits } from './units.ts';
import { walkChildren } from './walker.ts';

export function analyseSource(code: string, file: string): MethodMetrics[] {
  return findUnits(parseSource(code, file)).map((unit) => measure(unit, file));
}

function measure(unit: FunctionUnit, file: string): MethodMetrics {
  const cognitive = createCognitiveCounter(unit);
  const cyclomatic = createCyclomaticCounter();
  const halstead = createHalsteadCounter();
  const understandability = createUnderstandabilityCounter(unit.callName);
  walkUnit(unit, [cognitive, cyclomatic, halstead, understandability]);
  return {
    file,
    scope: unit.scope,
    method: unit.method,
    line: unit.node.loc?.start.line ?? 0,
    endLine: unit.node.loc?.end.line ?? 0,
    counts: cognitive.result(),
    cyclomatic: cyclomatic.result(),
    halstead: halstead.result(),
    understandability: understandability.result(),
  };
}

function walkUnit(unit: FunctionUnit, counters: MetricCounter<unknown>[]): void {
  const declaration = declarationNodes(unit);
  const isExcluded = (node: Node) =>
    declaration.has(node) || node.type === 'ClassDeclaration' || node.type === 'ClassExpression';
  walkChildren(unit.node, {
    enter(node, parent) {
      if (isExcluded(node)) {
        return false;
      }
      for (const counter of counters) {
        counter.enter(node, parent);
      }
      return true;
    },
    leave(node, parent) {
      if (isExcluded(node)) {
        return;
      }
      for (const counter of counters) {
        counter.leave?.(node, parent);
      }
    },
  });
}

/** The unit's own name and decorators, which are not part of what it does. */
function declarationNodes({ node }: FunctionUnit): Set<Node> {
  const id = 'id' in node ? node.id : undefined;
  const key = 'key' in node ? node.key : undefined;
  const decorators = 'decorators' in node ? (node.decorators ?? []) : [];
  return new Set([id, key, ...decorators].filter((part) => part !== undefined && part !== null));
}
