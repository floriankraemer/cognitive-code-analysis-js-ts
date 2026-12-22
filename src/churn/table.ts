import { formatCoverage } from '../console/formatter.ts';
import { round3 } from '../score.ts';
import type { ChurnMetrics } from '../types.ts';
import { className } from '../util.ts';

/** The class, or the file for the functions outside of classes. */
export function churnLabel({ scope, file }: ChurnMetrics): string {
  return className(scope) ?? file;
}

export function hasRisk(entries: readonly ChurnMetrics[]): boolean {
  return entries.some((entry) => entry.risk !== undefined);
}

/** The table of the console and the Markdown report, which leave out entries without churn. */
export function churnTable(
  entries: readonly ChurnMetrics[],
  text: (value: string) => string,
): { headers: string[]; rows: string[][] } {
  const withRisk = hasRisk(entries);
  const headers = withRisk
    ? ['Class', 'File', 'Score', 'Churn', 'Risk Churn', 'Times Changed', 'Coverage', 'Risk Level']
    : ['Class', 'File', 'Score', 'Churn', 'Times Changed'];
  const rows = entries
    .filter(({ score, churn }) => score !== 0 && churn !== 0)
    .map((entry) => {
      const { file, scope, score, churn, timesChanged, risk } = entry;
      const start = [
        text(className(scope) ?? '(module)'),
        text(file),
        `${round3(score)}`,
        `${round3(churn)}`,
      ];
      if (!withRisk) {
        return [...start, `${timesChanged}`];
      }
      return [
        ...start,
        risk ? `${round3(risk.churn)}` : 'N/A',
        `${timesChanged}`,
        formatCoverage(risk?.coverage),
        risk?.level.toUpperCase() ?? 'N/A',
      ];
    });
  return { headers, rows };
}
