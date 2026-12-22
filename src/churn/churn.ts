import { coverageLookup } from '../coverage/coverage.ts';
import { type Group, groupByScope } from '../groups.ts';
import { round3 } from '../score.ts';
import type { ChurnMetrics, ChurnRisk, CoverageReport, ScoredMethod } from '../types.ts';
import { className } from '../util.ts';

export interface ChurnCoverage {
  report: CoverageReport;
  cwd: string;
}

type Lookup = ReturnType<typeof coverageLookup>;

/** `timesChanged` is asked with the file as the methods name it. */
export function calculateChurn(
  methods: ScoredMethod[],
  timesChanged: (file: string) => number,
  coverage?: ChurnCoverage,
): ChurnMetrics[] {
  const lookup = coverage && coverageLookup(coverage.report, coverage.cwd);
  return groupByScope(methods)
    .map((group) => entry(group, timesChanged(group[0].file), lookup))
    .sort((a, b) => b.churn - a.churn || compare(a.file, b.file) || compare(nameOf(a), nameOf(b)));
}

function entry(group: Group, timesChanged: number, lookup: Lookup | undefined): ChurnMetrics {
  const [{ file, scope }] = group;
  const score = round3(group.reduce((sum, method) => sum + method.score, 0));
  const churn = round3(timesChanged * score);
  const metrics: ChurnMetrics = { file, scope, score, timesChanged, churn };
  if (!lookup) {
    return metrics;
  }
  return { ...metrics, risk: risk(churn, lookup(file, group) ?? 0) };
}

function risk(churn: number, coverage: number): NonNullable<ChurnMetrics['risk']> {
  return { coverage, churn: round3(churn * (1 - coverage)), level: riskLevel(churn, coverage) };
}

/** The limits of the PHP tool; they apply to the churn before coverage lowers it. */
function riskLevel(churn: number, coverage: number): ChurnRisk {
  if (churn > 30 && coverage < 0.5) {
    return 'critical';
  }
  if (churn > 20 && coverage < 0.7) {
    return 'high';
  }
  return churn > 10 && coverage < 0.8 ? 'medium' : 'low';
}

function nameOf({ scope }: ChurnMetrics): string {
  return className(scope) ?? '';
}

function compare(a: string, b: string): number {
  return Number(a > b) - Number(a < b);
}
