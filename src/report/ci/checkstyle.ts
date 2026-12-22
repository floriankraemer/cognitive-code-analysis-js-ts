import type { CognitiveReporter } from '../report.ts';
import { type Violation, violations } from './common.ts';
import { xmlDocument, xmlElement } from './xml.ts';

export const checkstyleReport: CognitiveReporter = (methods, { config }) => {
  const byFile = groupByFile(violations(methods, config));
  const files = [...byFile].map(([name, found]) =>
    xmlElement('file', { name }, found.map(errorElement)),
  );
  return xmlDocument(xmlElement('checkstyle', { version: '8.0' }, files));
};

function groupByFile(found: readonly Violation[]): Map<string, Violation[]> {
  const byFile = new Map<string, Violation[]>();
  for (const violation of found) {
    const { file } = violation.method;
    const group = byFile.get(file) ?? [];
    group.push(violation);
    byFile.set(file, group);
  }
  return byFile;
}

function errorElement({ method, level, message }: Violation): string {
  return xmlElement('error', {
    line: method.line,
    column: 1,
    severity: level,
    message,
    source: 'CognitiveComplexity',
  });
}
