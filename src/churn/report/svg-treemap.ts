import { formatCoverage } from '../../console/formatter.ts';
import { escapeMarkup } from '../../report/escape.ts';
import type { ChurnReporter } from '../../report/report.ts';
import { round3 } from '../../score.ts';
import type { ChurnMetrics } from '../../types.ts';
import { churnLabel } from '../table.ts';
import { layoutTreemap, type Tile } from './treemap.ts';

const WIDTH = 1200;
const HEIGHT = 800;
const HEADER = 48;
const GAP = 2;
const PADDING = 6;
/** An estimate for the 13px label font; the nested svg clips what is wider. */
const CHARACTER_WIDTH = 7.5;

const STYLE = `
svg { font-family: system-ui, sans-serif; font-size: 13px; }
.background { fill: #fff; }
.heading { fill: #1c2127; font-size: 24px; }
rect.tile:hover { stroke: #000; stroke-width: 2; }
@media (prefers-color-scheme: dark) {
  .background { fill: #14171b; }
  .heading { fill: #e6e9ed; }
  rect.tile:hover { stroke: #fff; }
}
`;

type Color = [red: number, green: number, blue: number];

export const churnTreemapReport: ChurnReporter = (entries) => {
  const items = entries.filter((entry) => entry.churn > 0).sort((a, b) => b.churn - a.churn);
  const box = { x: 0, y: HEADER, width: WIDTH, height: HEIGHT - HEADER };
  const color = colorScale(items.map((entry) => entry.score));
  const tiles = layoutTreemap(items, (entry) => entry.churn, box).map((tile) =>
    renderTile(tile, color(tile.item.score)),
  );
  const empty = `<text class="heading" x="${WIDTH / 2}" y="${HEIGHT / 2}" text-anchor="middle">No churn to show.</text>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
<style>${STYLE}</style>
<rect class="background" width="${WIDTH}" height="${HEIGHT}"/>
<text class="heading" x="12" y="32">Churn Treemap</text>
${tiles.length > 0 ? tiles.join('\n') : empty}
</svg>
`;
};

/** The area shows the churn, the colour the score: green for the lowest, red for the highest. */
function colorScale(values: number[]): (value: number) => Color {
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  const [min, max] = lowest === highest ? [0, 10] : [lowest, highest];
  return (value) => {
    const share = Math.min(1, Math.max(0, (value - min) / (max - min)));
    return [Math.floor(255 * share), Math.floor(180 * (1 - share)), 80];
  };
}

/** Black or white, whichever has the higher WCAG contrast on the fill. */
function textColor(fill: Color): string {
  const [red, green, blue] = fill.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as Color;
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return luminance > 0.179 ? '#000' : '#fff';
}

function renderTile({ item, ...box }: Tile<ChurnMetrics>, fill: Color): string {
  const x = (box.x + GAP / 2).toFixed(2);
  const y = (box.y + GAP / 2).toFixed(2);
  const width = Math.max(0, box.width - GAP);
  const height = Math.max(0, box.height - GAP);
  const size = `x="${x}" y="${y}" width="${width.toFixed(2)}" height="${height.toFixed(2)}"`;
  const title = `<title>${escapeMarkup(tooltip(item))}</title>`;
  const rect = `<rect class="tile" ${size} fill="rgb(${fill.join(',')})"/>`;
  return `<g>${title}${rect}${labels(item, size, width, height, textColor(fill))}</g>`;
}

function labels(
  item: ChurnMetrics,
  size: string,
  width: number,
  height: number,
  color: string,
): string {
  const room = Math.floor((width - 2 * PADDING) / CHARACTER_WIDTH);
  if (room < 4 || height < 22) {
    return '';
  }
  const lines = [shorten(churnLabel(item), room)];
  const churn = `Churn ${round3(item.churn)}`;
  if (height >= 40 && churn.length <= room) {
    lines.push(churn);
  }
  const texts = lines.map(
    (line, index) =>
      `<text x="${PADDING}" y="${16 + index * 17}" fill="${color}">${escapeMarkup(line)}</text>`,
  );
  // A nested svg clips its content; the pointer passes through to the tooltip of the group.
  return `<svg ${size} pointer-events="none">${texts.join('')}</svg>`;
}

/** Keeps the end, which tells paths and qualified names apart. */
function shorten(text: string, length: number): string {
  const characters = [...text];
  return characters.length <= length ? text : `…${characters.slice(1 - length).join('')}`;
}

function tooltip(item: ChurnMetrics): string {
  const { file, score, churn, timesChanged, risk } = item;
  const lines = [
    churnLabel(item),
    `File: ${file}`,
    `Churn: ${round3(churn)}`,
    `Score: ${round3(score)}`,
    `Times changed: ${timesChanged}`,
  ];
  if (risk) {
    lines.push(
      `Coverage: ${formatCoverage(risk.coverage)}`,
      `Risk churn: ${round3(risk.churn)}`,
      `Risk level: ${risk.level.toUpperCase()}`,
    );
  }
  return [...new Set(lines)].join('\n');
}
