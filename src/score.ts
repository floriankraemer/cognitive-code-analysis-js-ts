import type { Config, MethodMetrics, MetricConfig, MetricName, ScoredMethod } from './types.ts';
import { METRIC_NAMES } from './types.ts';

export function scoreMethod(metrics: MethodMetrics, config: Config): ScoredMethod {
  const weights = emptyWeights();
  let total = 0;
  for (const name of METRIC_NAMES) {
    weights[name] = logWeight(metrics.counts[name], config.metrics[name]);
    total += weights[name];
  }
  return { ...metrics, weights, score: round3(total) };
}

/** Same result as PHP 8.4 `round($value, 3)`, which `Math.round(value * 1000)` misses for ties. */
export function round3(value: number): number {
  const magnitude = Math.abs(value);
  const integral = Math.floor(magnitude * 1000);
  const rounded = magnitude >= (integral + 0.5) / 1000 ? integral + 1 : integral;
  return (Math.sign(value) * rounded) / 1000;
}

function logWeight(value: number, { threshold, scale, enabled }: MetricConfig): number {
  if (!enabled || value <= threshold) {
    return 0;
  }
  return Math.log(1 + (value - threshold) / scale);
}

function emptyWeights(): Record<MetricName, number> {
  return {
    lineCount: 0,
    argCount: 0,
    returnCount: 0,
    variableCount: 0,
    propertyCallCount: 0,
    ifCount: 0,
    ifNestingLevel: 0,
    elseCount: 0,
  };
}
