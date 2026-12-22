import type { ChurnReporter } from '../../report/report.ts';
import { round3 } from '../../score.ts';
import type { ChurnMetrics } from '../../types.ts';
import { className } from '../../util.ts';

export const churnJsonReport: ChurnReporter = (entries, { version, createdAt }) => {
  const report = { createdAt: createdAt.toISOString(), version, entries: entries.map(toJson) };
  return `${JSON.stringify(report, null, 2)}\n`;
};

/** `class` is null for the functions of a file outside of classes. */
function toJson(entry: ChurnMetrics) {
  const { file, scope, score, timesChanged, churn, risk } = entry;
  return {
    file,
    class: className(scope) ?? null,
    score: round3(score),
    timesChanged,
    churn: round3(churn),
    coverage: risk ? round3(risk.coverage) : null,
    riskChurn: risk ? round3(risk.churn) : null,
    riskLevel: risk?.level ?? null,
  };
}
