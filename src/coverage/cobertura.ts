import type { CoverageReport } from '../types.ts';
import { addHits, type LineCollection, linesOf } from './lines.ts';
import { descendants, parseXml, type XmlElement } from './xml.ts';

export function parseCobertura(content: string): CoverageReport {
  const root = parseXml(content);
  const packages = root.children.find((child) => child.name === 'packages');
  if (root.name !== 'coverage' || packages === undefined) {
    throw new Error('not a Cobertura report');
  }
  const files: LineCollection = new Map();
  for (const element of descendants(packages, 'class')) {
    addClass(files, element);
  }
  const roots = descendants(root, 'source')
    .map((source) => source.text.trim())
    .filter((source) => source !== '');
  return { files, roots };
}

function addClass(files: LineCollection, element: XmlElement): void {
  const path = element.attributes.get('filename');
  if (path === undefined) {
    throw new Error('<class> without a filename');
  }
  const lines = linesOf(files, path);
  // Only the class's own <lines>: the ones below <methods> repeat them.
  const own = element.children
    .filter((child) => child.name === 'lines')
    .flatMap((child) => child.children)
    .filter((child) => child.name === 'line');
  for (const line of own) {
    addHits(lines, line.attributes.get('number'), line.attributes.get('hits'));
  }
}
