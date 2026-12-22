import { formatCoverage } from '../../console/formatter.ts';
import { escapeMarkup } from '../../report/escape.ts';
import type { ChurnReporter } from '../../report/report.ts';
import { round3 } from '../../score.ts';
import type { ChurnMetrics } from '../../types.ts';
import { className, formatTimestamp } from '../../util.ts';
import { hasRisk } from '../table.ts';

const STYLE = `
:root { color-scheme: light dark; --bg: #f6f7f9; --card: #fff; --text: #1c2127; --muted: #5b6570;
  --line: #dfe3e8; --low: #1a6b35; --medium: #7a5600; --high: #a8440a; --critical: #b3141c; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #14171b; --card: #1c2127; --text: #e6e9ed; --muted: #9aa4af; --line: #343b44;
    --low: #6fd68f; --medium: #e8bd4a; --high: #ff9a5c; --critical: #ff7b81; }
}
body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.5 system-ui, sans-serif; }
main { max-width: 75rem; margin: 0 auto; padding: 2rem 1rem; }
h1 { margin: 0; font-size: 1.6rem; }
p { margin: 0.25rem 0 1.5rem; color: var(--muted); }
.scroll { overflow-x: auto; background: var(--card); border: 1px solid var(--line); border-radius: 8px; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 0.5rem 0.75rem; text-align: left; border-bottom: 1px solid var(--line); }
thead th { font-size: 0.85rem; color: var(--muted); white-space: nowrap; }
tbody th { font-weight: 600; }
/* Narrow screens scroll instead: wrapping would squeeze the names to a few letters per line. */
@media (min-width: 60rem) { tbody th, td:not(.number, .risk) { overflow-wrap: anywhere; } }
tbody tr:last-child > * { border-bottom: 0; }
.number { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.risk { font-weight: 600; }
.low { color: var(--low); } .medium { color: var(--medium); }
.high { color: var(--high); } .critical { color: var(--critical); }
.tag { font-weight: 400; font-size: 0.8rem; color: var(--muted); white-space: nowrap; }
`;

export const churnHtmlReport: ChurnReporter = (entries, { createdAt, version }) => {
  const summary = `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}, highest churn first. Created ${formatTimestamp(createdAt)} UTC by tscca ${escapeMarkup(version)}.`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Churn Metrics Report</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>Churn Metrics Report</h1>
<p>${summary}</p>
${table(entries)}
</main>
</body>
</html>
`;
};

function table(entries: readonly ChurnMetrics[]): string {
  const withRisk = hasRisk(entries);
  const headers = [
    ...[heading('Class'), heading('File'), heading('Score', 'number')],
    ...[heading('Times Changed', 'number'), heading('Churn', 'number')],
    ...(withRisk
      ? [heading('Coverage', 'number'), heading('Risk Churn', 'number'), heading('Risk Level')]
      : []),
  ];
  const rows = entries.map((entry) => row(entry, withRisk));
  return `<div class="scroll" role="region" aria-label="Churn per class" tabindex="0">
<table>
<thead><tr>${headers.join('')}</tr></thead>
<tbody>
${rows.join('\n')}
</tbody>
</table>
</div>`;
}

function heading(title: string, type = 'text'): string {
  return `<th scope="col" class="${type}">${title}</th>`;
}

function row(entry: ChurnMetrics, withRisk: boolean): string {
  const name = className(entry.scope);
  const label = name === undefined ? '<span class="tag">(module)</span>' : escapeMarkup(name);
  const cells = [
    `<th scope="row">${label}</th>`,
    `<td>${escapeMarkup(entry.file)}</td>`,
    number(round3(entry.score)),
    number(entry.timesChanged),
    number(round3(entry.churn)),
    ...(withRisk ? riskCells(entry.risk) : []),
  ];
  return `<tr>${cells.join('')}</tr>`;
}

function riskCells(risk: ChurnMetrics['risk']): string[] {
  if (!risk) {
    return [number('N/A'), number('N/A'), '<td>N/A</td>'];
  }
  return [
    number(formatCoverage(risk.coverage)),
    number(round3(risk.churn)),
    `<td class="risk ${risk.level}">${risk.level.toUpperCase()}</td>`,
  ];
}

function number(value: string | number): string {
  return `<td class="number">${value}</td>`;
}
