import type { ArrowFunctionExpression, Function as BabelFunction, Node } from '@babel/types';

export const METRIC_NAMES = [
  'lineCount',
  'argCount',
  'returnCount',
  'variableCount',
  'propertyCallCount',
  'ifCount',
  'ifNestingLevel',
  'elseCount',
] as const;

export type MetricName = (typeof METRIC_NAMES)[number];
export type MetricCounts = Record<MetricName, number>;

export type FunctionNode = BabelFunction | ArrowFunctionExpression;

export type Scope = { kind: 'class'; name: string } | { kind: 'module' };

/** A function that gets its own row in the report. */
export interface FunctionUnit {
  scope: Scope;
  method: string;
  /** The bare name a recursive call would use, without `get ` or an object path. */
  callName: string;
  node: FunctionNode;
}

/** Collects one metric during the single walk over a function unit. */
export interface MetricCounter<Result> {
  enter(node: Node, parent: Node): void;
  leave?(node: Node, parent: Node): void;
  result(): Result;
}

export type RiskLevel = 'low' | 'medium' | 'high' | 'very_high';

export interface RatedComplexity {
  complexity: number;
  riskLevel: RiskLevel;
}

export interface HalsteadMetrics {
  volume: number;
  difficulty: number;
  effort: number;
}

export interface MethodMetrics {
  file: string;
  scope: Scope;
  method: string;
  line: number;
  counts: MetricCounts;
  cyclomatic: RatedComplexity;
  halstead: HalsteadMetrics;
  understandability: RatedComplexity;
}

export interface ScoredMethod extends MethodMetrics {
  weights: Record<MetricName, number>;
  score: number;
}

export interface MetricConfig {
  threshold: number;
  scale: number;
  enabled: boolean;
}

export interface Config {
  excludeFilePatterns: RegExp[];
  excludePatterns: RegExp[];
  scoreThreshold: number;
  showOnlyMethodsExceedingThreshold: boolean;
  showHalsteadComplexity: boolean;
  showCyclomaticComplexity: boolean;
  showUnderstandability: boolean;
  showDetailedCognitiveMetrics: boolean;
  groupByClass: boolean;
  metrics: Record<MetricName, MetricConfig>;
}

/** A problem the user can fix; the CLI prints its message without a stack trace. */
export class UserError extends Error {}
