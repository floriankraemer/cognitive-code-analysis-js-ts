import type { CoverageReport } from '../types.ts';
import { addHits, type LineCollection, linesOf } from './lines.ts';
import { descendants, parseXml, type XmlElement } from './xml.ts';

export function parseClover(content: string): CoverageReport {
  const root = parseXml(content);
  const project = root.children.find((child) => child.name === 'project');
  if (root.name !== 'coverage' || project === undefined) {
    throw new Error('not a Clover report');
  }
  const files: LineCollection = new Map();
  for (const file of descendants(project, 'file')) {
    addFile(files, file);
  }
  return { files, roots: [] };
}

function addFile(files: LineCollection, file: XmlElement): void {
  // Istanbul writes the bare file name to `name` and the usable path to `path`.
  const path = file.attributes.get('path') ?? file.attributes.get('name');
  if (path === undefined) {
    throw new Error('<file> without a name');
  }
  const lines = linesOf(files, path);
  for (const line of file.children.filter(isStatement)) {
    addHits(lines, line.attributes.get('num'), hitCount(line));
  }
}

/** OpenClover gives conditions no `count`, only how often each outcome was taken. */
function hitCount({ attributes }: XmlElement): string {
  const outcomes = Number(attributes.get('truecount')) + Number(attributes.get('falsecount'));
  return attributes.get('count') ?? String(outcomes);
}

/** `method` lines count calls of a declaration, which is not an executable line of its own. */
function isStatement(element: XmlElement): boolean {
  return element.name === 'line' && element.attributes.get('type') !== 'method';
}
