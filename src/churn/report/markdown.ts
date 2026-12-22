import { escapeMarkdown } from '../../report/escape.ts';
import type { ChurnReporter } from '../../report/report.ts';
import { formatTimestamp } from '../../util.ts';
import { churnTable } from '../table.ts';

export const churnMarkdownReport: ChurnReporter = (entries, { createdAt }) => {
  const { headers, rows } = churnTable(entries, escapeMarkdown);
  return [
    '# Churn Metrics Report',
    '',
    `**Generated:** ${formatTimestamp(createdAt)} UTC`,
    '',
    `**Total Entries:** ${entries.length}`,
    '',
    row(headers),
    row(headers.map(() => '---')),
    ...rows.map(row),
    '',
  ].join('\n');
};

function row(cells: string[]): string {
  return `| ${cells.join(' | ')} |`;
}
