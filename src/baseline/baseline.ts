import { createHash } from 'node:crypto';
import { round3 } from '../score.ts';
import type { Config, Deltas, MetricCounts, MetricName, ScoredMethod } from '../types.ts';
import { METRIC_NAMES } from '../types.ts';

export const BASELINE_VERSION = '1.0';

export type WeightKey = `${MetricName}Weight`;

export type BaselineMetric = MetricCounts &
  Record<WeightKey, number> & {
    file: string;
    class: string | null;
    method: string;
    line: number;
    score: number;
    cyclomaticComplexity: number;
    halsteadVolume: number;
    halsteadDifficulty: number;
    halsteadEffort: number;
    understandability: number;
  };

export interface Baseline {
  version: typeof BASELINE_VERSION;
  /** UTC, `YYYY-MM-DD HH:MM:SS`. */
  createdAt: string;
  configHash: string;
  metrics: BaselineMetric[];
}

export function createBaseline(methods: ScoredMethod[], config: Config, now: Date): Baseline {
  return {
    version: BASELINE_VERSION,
    createdAt: now.toISOString().slice(0, 19).replace('T', ' '),
    configHash: configHash(config),
    metrics: methods.map(toBaselineMetric),
  };
}

export function configHashWarning(baseline: Baseline, config: Config): string | undefined {
  const current = configHash(config);
  if (baseline.configHash === current) {
    return undefined;
  }
  return (
    `Warning: Baseline config hash (${baseline.configHash}) does not match current config hash ` +
    `(${current}). Metrics comparison may not be accurate.`
  );
}

/** Returns copies; functions with the same file, class and name are paired in source order. */
export function applyBaseline(methods: ScoredMethod[], baseline: Baseline): ScoredMethod[] {
  const previous = new Map<string, BaselineMetric[]>();
  for (const metric of bySourceOrder(baseline.metrics)) {
    const key = identity(metric.file, metric.class, metric.method);
    const namesakes = previous.get(key);
    if (namesakes) {
      namesakes.push(metric);
      continue;
    }
    previous.set(key, [metric]);
  }
  const deltas = new Map<ScoredMethod, Deltas>();
  for (const method of bySourceOrder(methods)) {
    const key = identity(method.file, className(method), method.method);
    const metric = previous.get(key)?.shift();
    if (metric) {
      deltas.set(method, deltasSince(method, metric));
    }
  }
  return methods.map((method) => {
    const { deltas: _stale, ...current } = method;
    const found = deltas.get(method);
    return found ? { ...current, deltas: found } : current;
  });
}

function bySourceOrder<T extends { line: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.line - b.line);
}

function identity(file: string, owner: string | null, method: string): string {
  return JSON.stringify([file, owner, method]);
}

function className({ scope }: ScoredMethod): string | null {
  return scope.kind === 'class' ? scope.name : null;
}

/** Only what changes the numbers is hashed, in a fixed order. */
function configHash({ metrics }: Config): string {
  const canonical = METRIC_NAMES.map((name) => {
    const { threshold, scale, enabled } = metrics[name];
    return [name, threshold, scale, enabled];
  });
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

function toBaselineMetric(method: ScoredMethod): BaselineMetric {
  return {
    file: method.file,
    class: className(method),
    method: method.method,
    line: method.line,
    ...method.counts,
    ...weightFields(method.weights),
    score: method.score,
    cyclomaticComplexity: method.cyclomatic.complexity,
    halsteadVolume: method.halstead.volume,
    halsteadDifficulty: method.halstead.difficulty,
    halsteadEffort: method.halstead.effort,
    understandability: method.understandability.complexity,
  };
}

function weightFields(weights: Record<MetricName, number>): Record<WeightKey, number> {
  return {
    lineCountWeight: weights.lineCount,
    argCountWeight: weights.argCount,
    returnCountWeight: weights.returnCount,
    variableCountWeight: weights.variableCount,
    propertyCallCountWeight: weights.propertyCallCount,
    ifCountWeight: weights.ifCount,
    ifNestingLevelWeight: weights.ifNestingLevel,
    elseCountWeight: weights.elseCount,
  };
}

function deltasSince(method: ScoredMethod, previous: BaselineMetric): Deltas {
  const weight = (name: MetricName) => change(method.weights[name], previous[`${name}Weight`]);
  return {
    weights: {
      lineCount: weight('lineCount'),
      argCount: weight('argCount'),
      returnCount: weight('returnCount'),
      variableCount: weight('variableCount'),
      propertyCallCount: weight('propertyCallCount'),
      ifCount: weight('ifCount'),
      ifNestingLevel: weight('ifNestingLevel'),
      elseCount: weight('elseCount'),
    },
    score: change(method.score, previous.score),
    cyclomatic: change(method.cyclomatic.complexity, previous.cyclomaticComplexity),
    halstead: {
      volume: change(method.halstead.volume, previous.halsteadVolume),
      difficulty: change(method.halstead.difficulty, previous.halsteadDifficulty),
      effort: change(method.halstead.effort, previous.halsteadEffort),
    },
    understandability: change(method.understandability.complexity, previous.understandability),
  };
}

/** Floating point noise must not show up as a change. */
function change(current: number, previous: number): number {
  return round3(current) === round3(previous) ? 0 : current - previous;
}
