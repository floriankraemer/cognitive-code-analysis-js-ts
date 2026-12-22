import { csvLine } from '../../report/escape.ts';
import type { ChurnReporter } from '../../report/report.ts';
import { round3 } from '../../score.ts';
import type { ChurnMetrics } from '../../types.ts';
import { churnLabel, hasRisk } from '../table.ts';

export const churnCsvReport: ChurnReporter = (entries) => {
  const header = ['Class', 'File', 'Score', 'Churn', 'Times Changed'];
  const riskHeader = hasRisk(entries) ? ['Coverage', 'Risk Churn', 'Risk Level'] : [];
  const lines = entries.map((entry) => csvLine(cells(entry)));
  return [csvLine([...header, ...riskHeader]), ...lines].join('');
};

function cells(entry: ChurnMetrics): (string | number)[] {
  const { file, score, churn, timesChanged, risk } = entry;
  const plain = [churnLabel(entry), file, round3(score), round3(churn), timesChanged];
  if (!risk) {
    return plain;
  }
  return [...plain, round3(risk.coverage), round3(risk.churn), risk.level.toUpperCase()];
}
