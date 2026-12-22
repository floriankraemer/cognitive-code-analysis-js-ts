import type { CoverageReport } from '../types.ts';
import { addHits, type LineCollection, linesOf } from './lines.ts';

export function parseLcov(content: string): CoverageReport {
  const files: LineCollection = new Map();
  let record: Map<number, number> | undefined;
  for (const line of content.split('\n')) {
    record = readLine(files, record, line.trim());
  }
  if (record !== undefined) {
    throw new Error('the last record has no end_of_record');
  }
  if (files.size === 0) {
    throw new Error('no LCOV records found');
  }
  return { files, roots: [] };
}

/** Returns the lines of the record that is open after `line`. */
function readLine(
  files: LineCollection,
  record: Map<number, number> | undefined,
  line: string,
): Map<number, number> | undefined {
  if (line.startsWith('SF:')) {
    return linesOf(files, line.slice('SF:'.length));
  }
  if (line === 'end_of_record') {
    return undefined;
  }
  if (line.startsWith('DA:')) {
    addData(record, line.slice('DA:'.length));
  }
  return record;
}

function addData(record: Map<number, number> | undefined, data: string): void {
  if (record === undefined) {
    throw new Error('DA record without a source file');
  }
  const [line, hits] = data.split(',');
  addHits(record, line, hits);
}
