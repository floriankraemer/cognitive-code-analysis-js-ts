export type LineCollection = Map<string, Map<number, number>>;

export function linesOf(files: LineCollection, path: string): Map<number, number> {
  const known = files.get(path);
  if (known !== undefined) {
    return known;
  }
  const lines = new Map<number, number>();
  files.set(path, lines);
  return lines;
}

export function addHits(
  lines: Map<number, number>,
  line: string | undefined,
  hits: string | undefined,
): void {
  const number = count(line, 'line number');
  lines.set(number, (lines.get(number) ?? 0) + count(hits, 'hit count'));
}

function count(value: string | undefined, what: string): number {
  if (value === undefined || !/^\d+$/.test(value)) {
    throw new Error(`invalid ${what} "${value ?? ''}"`);
  }
  return Number(value);
}
