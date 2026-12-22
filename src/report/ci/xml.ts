import { escapeMarkup } from '../escape.ts';

export function xmlElement(
  name: string,
  attributes: Record<string, string | number>,
  children: readonly string[] = [],
): string {
  const rendered = Object.entries(attributes)
    .map(([key, value]) => ` ${key}="${escapeMarkup(String(value))}"`)
    .join('');
  if (children.length === 0) {
    return `<${name}${rendered}/>`;
  }
  // Not a multiline regex: that would also indent after a Unicode line separator in a value.
  const content = children.map((child) => `  ${child.replaceAll('\n', '\n  ')}`).join('\n');
  return `<${name}${rendered}>\n${content}\n</${name}>`;
}

export function xmlDocument(root: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${root}\n`;
}
