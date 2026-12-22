import assert from 'node:assert/strict';

import { defaultConfig } from '../../src/config.ts';
import { descendants, parseXml, type XmlElement } from '../../src/coverage/xml.ts';
import type { ReportContext } from '../../src/report/report.ts';
import type { ChurnMetrics, Config, Deltas, ScoredMethod } from '../../src/types.ts';
import { scored } from './unit.ts';

export const CREATED_AT = new Date('2026-01-02T03:04:05.678Z');

export function context(changes: Partial<Config> = {}): ReportContext {
  return { config: { ...defaultConfig(), ...changes }, version: '1.2.3', createdAt: CREATED_AT };
}

export function classMethod(
  name: string,
  method: string,
  overrides: Partial<ScoredMethod> = {},
): ScoredMethod {
  return scored({ scope: { kind: 'class', name }, method, ...overrides });
}

export function deltas(changes: Partial<Deltas> = {}): Deltas {
  const { weights } = scored();
  const halstead = { volume: 0, difficulty: 0, effort: 0 };
  return { weights, score: 0, cyclomatic: 0, understandability: 0, halstead, ...changes };
}

/** A churn entry of the class `A`. */
export function churnEntry(overrides: Partial<ChurnMetrics> = {}): ChurnMetrics {
  const scope = { kind: 'class', name: 'A' } as const;
  return { file: 'src/a.ts', scope, score: 2, timesChanged: 3, churn: 6, ...overrides };
}

export function all(root: XmlElement, name: string): XmlElement[] {
  return root.name === name ? [root, ...descendants(root, name)] : descendants(root, name);
}

export function attributes(element: XmlElement | undefined): Record<string, string> {
  assert.ok(element, 'element is missing');
  return Object.fromEntries(element.attributes);
}

/** The text of an element including that of its children. */
export function textOf(element: XmlElement): string {
  return element.text + element.children.map(textOf).join('');
}

/** Reads an HTML report as XML, which fails on unbalanced or badly quoted tags. */
export function parseHtml(html: string): XmlElement {
  assert.match(html, /^<!doctype html>\n/i);
  return parseXml(html.replace(/^<!doctype html>/i, '').replaceAll(/<meta [^>]*/g, '$&/'));
}

/** A report file must work offline and must not run anything. */
export function assertSelfContained(html: string): void {
  const root = parseHtml(html);
  for (const name of ['script', 'link', 'img', 'iframe', 'object', 'a', 'form']) {
    assert.deepEqual(all(root, name), [], `unexpected <${name}>`);
  }
  const names = (element: XmlElement): string[] => [
    ...element.attributes.keys(),
    ...element.children.flatMap(names),
  ];
  assert.deepEqual(
    names(root).filter((name) => /^(on|src$|href$|style$)/i.test(name)),
    [],
  );
  for (const style of all(root, 'style')) {
    assert.doesNotMatch(style.text, /url\(|@import/);
  }
}

/** The cells of every table row, header rows included. */
export function htmlRows(table: XmlElement): string[][] {
  return all(table, 'tr').map((row) => row.children.map(textOf));
}

/** RFC 4180: quoted cells may hold commas, doubled quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const cell = /("(?:[^"]|"")*"|[^",\r\n]*)(,|\n)/y;
  const rows: string[][] = [];
  let row: string[] = [];
  while (cell.lastIndex < text.length) {
    const match = cell.exec(text);
    assert.ok(match, 'invalid CSV');
    const [, raw = '', end] = match;
    row.push(raw.startsWith('"') ? raw.slice(1, -1).replaceAll('""', '"') : raw);
    if (end === '\n') {
      rows.push(row);
      row = [];
    }
  }
  return rows;
}

/** The cells of the Markdown table lines, separators left out; escaped pipes stay in a cell. */
export function markdownRows(text: string): string[][] {
  return text
    .split('\n')
    .filter((line) => line.startsWith('|') && !/^\|( --- \|)+$/.test(line))
    .map((line) => line.slice(2, -2).split(/(?<!\\) \| /));
}
