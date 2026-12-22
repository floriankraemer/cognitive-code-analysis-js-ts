import type { Config, HalsteadMetrics, MetricName, ScoredMethod } from '../types.ts';
import { METRIC_NAMES } from '../types.ts';
import { className } from '../util.ts';
import type { Colors } from './colors.ts';
import {
  formatCoverage,
  formatRanked,
  formatRated,
  formatScore,
  formatWeighted,
  withDelta,
} from './formatter.ts';

export interface Column {
  header: string;
  /** Lets report files tell names and the score apart from the other numbers. */
  kind?: 'name' | 'score';
  cell(method: ScoredMethod): string;
}

interface OptionalColumn extends Column {
  visible: boolean;
}

const METRIC_HEADERS: Record<MetricName, string> = {
  lineCount: 'Lines',
  argCount: 'Arguments',
  returnCount: 'Returns',
  variableCount: 'Variables',
  propertyCallCount: 'Property\nAccesses',
  ifCount: 'If',
  ifNestingLevel: 'If Nesting\nLevel',
  elseCount: 'Else',
};

export function buildColumns(config: Config, colors: Colors, hasCoverage = false): Column[] {
  const columns: OptionalColumn[] = [
    {
      header: 'Class',
      kind: 'name',
      visible: !config.groupByClass,
      cell: ({ scope, file }) => className(scope) ?? file,
    },
    { header: 'Method Name', kind: 'name', visible: true, cell: ({ method }) => method },
    ...METRIC_NAMES.map((name) => metricColumn(name, config, colors)),
    {
      header: 'Cognitive\nComplexity',
      kind: 'score',
      visible: true,
      cell: ({ score, deltas }) =>
        withDelta(formatScore(score, config.scoreThreshold, colors), deltas?.score, colors),
    },
    ...halsteadColumns(config, colors),
    {
      header: 'Cyclomatic\nComplexity',
      visible: config.showCyclomaticComplexity,
      cell: ({ cyclomatic, deltas }) =>
        withDelta(formatRated(cyclomatic, colors), deltas?.cyclomatic, colors),
    },
    {
      header: 'Understandability',
      visible: config.showUnderstandability,
      cell: ({ understandability, deltas }) =>
        withDelta(formatRated(understandability, colors), deltas?.understandability, colors),
    },
    {
      header: config.groupByClass ? 'Line\nCoverage' : 'Coverage',
      visible: hasCoverage,
      cell: ({ coverage }) => formatCoverage(coverage),
    },
  ];
  return columns.filter((column) => column.visible);
}

function metricColumn(name: MetricName, config: Config, colors: Colors): OptionalColumn {
  return {
    header: METRIC_HEADERS[name],
    visible: config.showDetailedCognitiveMetrics,
    cell: ({ counts, weights, deltas }) =>
      withDelta(formatWeighted(counts[name], weights[name]), deltas?.weights[name], colors),
  };
}

function halsteadColumns(config: Config, colors: Colors): OptionalColumn[] {
  const column = (
    header: string,
    key: keyof HalsteadMetrics,
    limits: { comment: number; error: number },
  ): OptionalColumn => ({
    header,
    visible: config.showHalsteadComplexity,
    cell: ({ halstead, deltas }) =>
      withDelta(formatRanked(halstead[key], limits, colors), deltas?.halstead[key], colors),
  });
  return [
    column('Halstead\nVolume', 'volume', { comment: 100, error: 1000 }),
    column('Halstead\nDifficulty', 'difficulty', { comment: 10, error: 50 }),
    column('Halstead\nEffort', 'effort', { comment: 500, error: 5000 }),
  ];
}
