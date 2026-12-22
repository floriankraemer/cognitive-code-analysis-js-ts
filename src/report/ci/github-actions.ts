import type { CognitiveReporter } from '../report.ts';
import { type Violation, violations } from './common.ts';

export const githubActionsReport: CognitiveReporter = (methods, { config }) =>
  violations(methods, config).map(command).join('');

function command({ method, level, message }: Violation): string {
  const properties = Object.entries({
    file: method.file,
    line: method.line,
    endLine: method.endLine,
    title: 'Cognitive complexity',
  })
    .map(([key, value]) => `${key}=${escapeProperty(String(value))}`)
    .join(',');
  return `::${level} ${properties}::${escapeData(message)}\n`;
}

// The escaping of GitHub's actions toolkit.
function escapeData(text: string): string {
  return text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

function escapeProperty(text: string): string {
  return escapeData(text).replaceAll(':', '%3A').replaceAll(',', '%2C');
}
