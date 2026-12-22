import { createColors } from '../../console/colors.ts';
import { buildColumns, type Column } from '../../console/columns.ts';
import type { Config, ScoredMethod } from '../../types.ts';

/** The console columns without colours, so report files show the same labels and values. */
export function reportColumns(items: readonly ScoredMethod[], config: Config): Column[] {
  const hasCoverage = items.some((item) => item.coverage !== undefined);
  return buildColumns(config, createColors(false), hasCoverage).map((column) => ({
    ...column,
    header: column.header.replaceAll('\n', ' '),
  }));
}
