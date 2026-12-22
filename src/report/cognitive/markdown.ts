import type { Column } from '../../console/columns.ts';
import { type Group, groupByScope, visibleMethods } from '../../groups.ts';
import type { Config, ScoredMethod } from '../../types.ts';
import { formatTimestamp } from '../../util.ts';
import { escapeMarkdown } from '../escape.ts';
import type { CognitiveReporter } from '../report.ts';
import { reportColumns } from './table.ts';

export const markdownReport: CognitiveReporter = (items, { config, createdAt }) => {
  const columns = reportColumns(items, config);
  const visible = visibleMethods(items, config);
  const head = [
    '# Cognitive Metrics Report',
    `**Generated:** ${formatTimestamp(createdAt)} UTC`,
    ...(config.groupByClass ? totals(items) : []),
    ...thresholdNote(config),
  ];
  const body = config.groupByClass
    ? ['---', ...groupByScope(visible).map((group) => section(group, columns))]
    : [`## All Methods (${visible.length} total)`, ...singleTable(visible, columns)];
  return `${[...head, ...body].join('\n\n')}\n`;
};

function totals(items: readonly ScoredMethod[]): string[] {
  const groups = groupByScope(items);
  const classes = groups.filter(([first]) => first.scope.kind === 'class').length;
  const modules = groups.length - classes;
  const lines = [`**Total Classes:** ${classes}`];
  return modules === 0 ? lines : [...lines, `**Total Modules:** ${modules}`];
}

function thresholdNote({ showOnlyMethodsExceedingThreshold, scoreThreshold }: Config): string[] {
  if (!showOnlyMethodsExceedingThreshold) {
    return [];
  }
  return [`**Note:** Only showing methods exceeding threshold of ${scoreThreshold}`];
}

function section(group: Group, columns: Column[]): string {
  const [{ scope, file }] = group;
  const title =
    scope.kind === 'class'
      ? `* **Class:** ${escapeMarkdown(scope.name)}\n* **File:** ${escapeMarkdown(file)}`
      : `* **Module:** ${escapeMarkdown(file)}`;
  return `${title}\n\n${table(group, columns)}\n\n---`;
}

function singleTable(items: ScoredMethod[], columns: Column[]): string[] {
  return items.length === 0 ? [] : [table(items, columns)];
}

function table(items: ScoredMethod[], columns: Column[]): string {
  const header = line(columns.map((column) => column.header));
  const separator = `|${' --- |'.repeat(columns.length)}`;
  // escapeMarkdown folds the line break before a delta into a space.
  const rows = items.map((item) =>
    line(columns.map((column) => escapeMarkdown(column.cell(item)))),
  );
  return [header, separator, ...rows].join('\n');
}

function line(cells: string[]): string {
  return `| ${cells.join(' | ')} |`;
}
