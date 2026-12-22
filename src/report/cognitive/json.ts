import { round3 } from '../../score.ts';
import type { Deltas, HalsteadMetrics, MetricName, ScoredMethod } from '../../types.ts';
import { METRIC_NAMES } from '../../types.ts';
import { className } from '../../util.ts';
import type { CognitiveReporter } from '../report.ts';

/** A flat list: keys by class or function name would merge namesakes of different files. */
export const jsonReport: CognitiveReporter = (items, { config, version, createdAt }) => {
  const report = {
    createdAt: createdAt.toISOString(),
    version,
    scoreThreshold: config.scoreThreshold,
    functions: items.map(entry),
  };
  return `${JSON.stringify(report, null, 2)}\n`;
};

function entry(item: ScoredMethod) {
  return {
    file: item.file,
    class: className(item.scope) ?? null,
    method: item.method,
    line: item.line,
    endLine: item.endLine,
    score: round3(item.score),
    counts: item.counts,
    weights: roundWeights(item.weights),
    cyclomatic: item.cyclomatic,
    halstead: roundHalstead(item.halstead),
    understandability: item.understandability,
    coverage: item.coverage === undefined ? null : round3(item.coverage),
    deltas: item.deltas ? roundDeltas(item.deltas) : null,
  };
}

function roundDeltas({ score, cyclomatic, understandability, halstead, weights }: Deltas): Deltas {
  return {
    score: round3(score),
    cyclomatic: round3(cyclomatic),
    understandability: round3(understandability),
    halstead: roundHalstead(halstead),
    weights: roundWeights(weights),
  };
}

function roundHalstead({ volume, difficulty, effort }: HalsteadMetrics): HalsteadMetrics {
  return { volume: round3(volume), difficulty: round3(difficulty), effort: round3(effort) };
}

function roundWeights(weights: Record<MetricName, number>): Record<MetricName, number> {
  const rounded = { ...weights };
  for (const name of METRIC_NAMES) {
    rounded[name] = round3(weights[name]);
  }
  return rounded;
}
