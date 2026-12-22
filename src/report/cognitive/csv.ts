import { round3 } from '../../score.ts';
import type { MetricName, ScoredMethod } from '../../types.ts';
import { METRIC_NAMES } from '../../types.ts';
import { className } from '../../util.ts';
import { csvLine } from '../escape.ts';
import type { CognitiveReporter } from '../report.ts';

const LABELS: Record<MetricName, string> = {
  lineCount: 'Line Count',
  argCount: 'Argument Count',
  returnCount: 'Return Count',
  variableCount: 'Variable Count',
  propertyCallCount: 'Property Call Count',
  ifCount: 'If Count',
  ifNestingLevel: 'If Nesting Level',
  elseCount: 'Else Count',
};

const HEADER = [
  'Class',
  'Method',
  ...METRIC_NAMES.flatMap((name) => [
    LABELS[name],
    `${LABELS[name]} Weight`,
    `${LABELS[name]} Weight Delta`,
  ]),
  'Combined Cognitive Complexity',
  'File',
  'Line',
  'Coverage',
];

export const csvReport: CognitiveReporter = (items) =>
  [HEADER, ...items.map(row)].map(csvLine).join('');

function row(item: ScoredMethod): (string | number)[] {
  return [
    className(item.scope) ?? item.file,
    item.method,
    ...METRIC_NAMES.flatMap((name) => [
      item.counts[name],
      round3(item.weights[name]),
      optional(item.deltas?.weights[name]),
    ]),
    round3(item.score),
    item.file,
    item.line,
    optional(item.coverage),
  ];
}

function optional(value: number | undefined): string | number {
  return value === undefined ? '' : round3(value);
}
