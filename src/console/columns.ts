import type { Config, MetricName, ScoredMethod } from '../types.ts';
import { METRIC_NAMES } from '../types.ts';
import type { Colors } from './colors.ts';
import { formatRanked, formatRated, formatScore, formatWeighted } from './formatter.ts';

export interface Column {
  header: string;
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

export function buildColumns(config: Config, colors: Colors): Column[] {
  const columns: OptionalColumn[] = [
    {
      header: 'Class',
      visible: !config.groupByClass,
      cell: ({ scope, file }) => (scope.kind === 'class' ? scope.name : file),
    },
    { header: 'Method Name', visible: true, cell: ({ method }) => method },
    ...METRIC_NAMES.map((name) => metricColumn(name, config)),
    {
      header: 'Cognitive\nComplexity',
      visible: true,
      cell: ({ score }) => formatScore(score, config.scoreThreshold, colors),
    },
    ...halsteadColumns(config, colors),
    {
      header: 'Cyclomatic\nComplexity',
      visible: config.showCyclomaticComplexity,
      cell: ({ cyclomatic }) => formatRated(cyclomatic, colors),
    },
    {
      header: 'Understandability',
      visible: config.showUnderstandability,
      cell: ({ understandability }) => formatRated(understandability, colors),
    },
  ];
  return columns.filter((column) => column.visible);
}

function metricColumn(name: MetricName, config: Config): OptionalColumn {
  return {
    header: METRIC_HEADERS[name],
    visible: config.showDetailedCognitiveMetrics,
    cell: ({ counts, weights }) => formatWeighted(counts[name], weights[name]),
  };
}

function halsteadColumns(config: Config, colors: Colors): OptionalColumn[] {
  const visible = config.showHalsteadComplexity;
  return [
    {
      header: 'Halstead\nVolume',
      visible,
      cell: ({ halstead }) => formatRanked(halstead.volume, { comment: 100, error: 1000 }, colors),
    },
    {
      header: 'Halstead\nDifficulty',
      visible,
      cell: ({ halstead }) => formatRanked(halstead.difficulty, { comment: 10, error: 50 }, colors),
    },
    {
      header: 'Halstead\nEffort',
      visible,
      cell: ({ halstead }) => formatRanked(halstead.effort, { comment: 500, error: 5000 }, colors),
    },
  ];
}
