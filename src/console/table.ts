import { stripVTControlCharacters } from 'node:util';

const ZERO_WIDTH = /[\p{Mn}\p{Me}\p{Cf}]/u;
// Hangul Jamo, CJK and Hangul syllables, compatibility and fullwidth forms, emoji.
const DOUBLE_WIDTH =
  /[\u{1100}-\u{115F}\u{2E80}-\u{303E}\u{3041}-\u{33FF}\u{3400}-\u{4DBF}\u{4E00}-\u{9FFF}\u{A000}-\u{A4CF}\u{AC00}-\u{D7A3}\u{F900}-\u{FAFF}\u{FE30}-\u{FE4F}\u{FF00}-\u{FF60}\u{FFE0}-\u{FFE6}\u{20000}-\u{3FFFD}\p{Emoji_Presentation}]/u;

type Border = [left: string, middle: string, right: string];

/** Symfony Console's `box` table style; cells may span several lines. */
export function renderTable(
  headers: string[],
  rows: string[][],
  styleHeader: (text: string) => string = (text) => text,
): string {
  const widths = headers.map((header, column) =>
    columnWidth([header, ...rows.map((row) => row[column] ?? '')]),
  );
  const body = rows.flatMap((row) => rowLines(row, widths));
  const lines = [
    border(widths, ['┌', '┬', '┐']),
    ...rowLines(headers, widths, styleHeader),
    ...(body.length > 0 ? [border(widths, ['├', '┼', '┤']), ...body] : []),
    border(widths, ['└', '┴', '┘']),
  ];
  return lines.map((line) => `${line}\n`).join('');
}

function columnWidth(cells: string[]): number {
  return Math.max(...cells.flatMap((cell) => cell.split('\n')).map(displayWidth));
}

function displayWidth(text: string): number {
  let width = 0;
  for (const character of stripVTControlCharacters(text)) {
    width += characterWidth(character);
  }
  return width;
}

function characterWidth(character: string): number {
  if (ZERO_WIDTH.test(character)) {
    return 0;
  }
  return DOUBLE_WIDTH.test(character) ? 2 : 1;
}

function border(widths: number[], [left, middle, right]: Border): string {
  return `${left}${widths.map((width) => '─'.repeat(width + 2)).join(middle)}${right}`;
}

function rowLines(
  row: string[],
  widths: number[],
  style: (text: string) => string = (text) => text,
): string[] {
  const cells = row.map((cell) => cell.split('\n'));
  const height = Math.max(...cells.map((lines) => lines.length));
  return Array.from({ length: height }, (_, line) => {
    const padded = widths.map((width, column) => style(pad(cells[column]?.[line] ?? '', width)));
    return `│${padded.join('│')}│`;
  });
}

function pad(text: string, width: number): string {
  return ` ${text}${' '.repeat(width - displayWidth(text))} `;
}
