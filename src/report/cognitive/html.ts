import type { Column } from '../../console/columns.ts';
import { groupByScope, visibleMethods } from '../../groups.ts';
import type { Config, ScoredMethod } from '../../types.ts';
import { formatTimestamp } from '../../util.ts';
import { escapeMarkup } from '../escape.ts';
import type { CognitiveReporter, ReportContext } from '../report.ts';
import { STYLE } from './html-style.ts';
import { reportColumns } from './table.ts';

export const htmlReport: CognitiveReporter = (items, context) => {
  const { config } = context;
  const columns = reportColumns(items, config);
  const visible = visibleMethods(items, config);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Cognitive Metrics Report</title>
<style>${STYLE}</style>
</head>
<body>
${header(context)}
<main>
${summary(items, config)}
${tables(visible, columns, config)}
</main>
</body>
</html>
`;
};

function header({ createdAt, version }: ReportContext): string {
  const generated = `${formatTimestamp(createdAt)} UTC`;
  return `<header>
<h1>Cognitive Metrics Report</h1>
<p>Generated <time datetime="${createdAt.toISOString()}">${generated}</time> by tscca ${escapeMarkup(version)}</p>
</header>`;
}

function summary(items: readonly ScoredMethod[], config: Config): string {
  const groups = groupByScope(items);
  const classes = groups.filter(([first]) => first.scope.kind === 'class').length;
  const exceeding = items.filter((item) => item.score > config.scoreThreshold).length;
  const highest = items.reduce((max, item) => Math.max(max, item.score), 0);
  const stats: [string, number][] = [
    ['Functions', items.length],
    ['Classes', classes],
    ['Modules', groups.length - classes],
    [`Above threshold of ${config.scoreThreshold}`, exceeding],
    ['Highest score', highest],
  ];
  const entries = stats.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`);
  return `<dl class="summary">${entries.join('')}</dl>${note(config)}`;
}

function note({ showOnlyMethodsExceedingThreshold, scoreThreshold }: Config): string {
  const marked = `<span aria-hidden="true">▲</span> marks a score above ${scoreThreshold}.`;
  const filtered = showOnlyMethodsExceedingThreshold ? ' Only those functions are listed.' : '';
  return `\n<p class="note">${marked}${filtered}</p>`;
}

function tables(items: ScoredMethod[], columns: Column[], config: Config): string {
  if (items.length === 0) {
    return '<p class="empty">There are no functions to list.</p>';
  }
  if (!config.groupByClass) {
    const title = `All Methods (${items.length} total)`;
    return table(0, title, items, columns, config);
  }
  return groupByScope(items)
    .map((group, index) => table(index, title(group[0]), group, columns, config))
    .join('\n');
}

function title({ scope, file }: ScoredMethod): string {
  const path = `<span class="path">${escapeMarkup(file)}</span>`;
  return scope.kind === 'class' ? `Class: ${escapeMarkup(scope.name)} ${path}` : `Module: ${path}`;
}

function table(
  index: number,
  caption: string,
  items: ScoredMethod[],
  columns: Column[],
  config: Config,
): string {
  const heads = columns.map(
    (column) => `<th scope="col"${classAttribute(column)}>${escapeMarkup(column.header)}</th>`,
  );
  const rows = items.map((item) => row(item, columns, config));
  return `<div class="scroll" role="region" aria-labelledby="table-${index}" tabindex="0">
<table>
<caption><span id="table-${index}">${caption}</span></caption>
<thead><tr>${heads.join('')}</tr></thead>
<tbody>
${rows.join('\n')}
</tbody>
</table>
</div>`;
}

function classAttribute({ kind }: Column): string {
  return kind === 'name' ? ' class="name"' : '';
}

function row(item: ScoredMethod, columns: Column[], config: Config): string {
  // The function name is the header of its row; a class column before it is a plain cell.
  const rowHeader = columns.findLastIndex((column) => column.kind === 'name');
  const cells = columns.map((column, index) => {
    if (column.kind === 'name') {
      const tag = index === rowHeader ? 'th' : 'td';
      const scope = index === rowHeader ? ' scope="row"' : '';
      return `<${tag}${scope} class="name">${escapeMarkup(column.cell(item))}</${tag}>`;
    }
    const exceeds = column.kind === 'score' && item.score > config.scoreThreshold;
    return valueCell(column.cell(item), exceeds);
  });
  return `<tr>${cells.join('')}</tr>`;
}

function valueCell(text: string, exceeds: boolean): string {
  const [value = '', delta] = text.split('\n');
  const change = delta === undefined ? '' : deltaLine(delta);
  if (!exceeds) {
    return `<td>${escapeMarkup(value)}${change}</td>`;
  }
  const mark = '<span aria-hidden="true">▲</span> ';
  const hidden = '<span class="visually-hidden"> (above threshold)</span>';
  return `<td class="over">${mark}${escapeMarkup(value)}${hidden}${change}</td>`;
}

function deltaLine(delta: string): string {
  const direction = delta.includes('+') ? 'up' : 'down';
  return `<span class="delta ${direction}">${escapeMarkup(delta)}</span>`;
}
