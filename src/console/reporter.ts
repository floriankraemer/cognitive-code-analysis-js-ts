import { groupByScope, visibleMethods } from '../groups.ts';
import type { Config, ScoredMethod } from '../types.ts';
import type { Colors } from './colors.ts';
import { buildColumns, type Column } from './columns.ts';
import { renderTable } from './table.ts';

export function renderReport(methods: ScoredMethod[], config: Config, colors: Colors): string {
  const visible = visibleMethods(methods, config);
  if (visible.length === 0) {
    return '';
  }
  const hasCoverage = methods.some((method) => method.coverage !== undefined);
  const columns = buildColumns(config, colors, hasCoverage);
  if (!config.groupByClass) {
    const title = `All Methods (${visible.length} total)`;
    return renderSection([title], visible, columns, colors);
  }
  return groupByScope(visible)
    .map((group) => renderSection(titles(group[0]), group, columns, colors))
    .join('');
}

function titles({ scope, file }: ScoredMethod): string[] {
  return scope.kind === 'class' ? [`Class: ${scope.name}`, `File: ${file}`] : [`Module: ${file}`];
}

function renderSection(
  title: string[],
  methods: ScoredMethod[],
  columns: Column[],
  colors: Colors,
): string {
  const headers = columns.map((column) => column.header);
  const rows = methods.map((method) => columns.map((column) => column.cell(method)));
  const heading = title.map((line) => `${colors.info(line)}\n`).join('');
  return `${heading}${renderTable(headers, rows, colors.info)}\n`;
}
