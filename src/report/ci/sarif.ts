import type { CognitiveReporter } from '../report.ts';
import { RULE_ID, type Violation, violations } from './common.ts';

export const sarifReport: CognitiveReporter = (methods, { config, version }) => {
  const driver = {
    name: 'tscca',
    semanticVersion: version,
    informationUri: 'https://github.com/floriankraemer/cognitive-code-analysis-js-ts',
    rules: [
      {
        id: RULE_ID,
        name: 'CognitiveComplexity',
        shortDescription: { text: 'Function exceeds the cognitive complexity threshold' },
        defaultConfiguration: { level: 'warning' },
        properties: { precision: 'high' },
      },
    ],
  };
  const log = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [{ tool: { driver }, results: violations(methods, config).map(result) }],
  };
  return `${JSON.stringify(log, null, 2)}\n`;
};

function result({ method, level, message, fingerprint }: Violation) {
  const physicalLocation = {
    artifactLocation: { uri: relativeUri(method.file) },
    region: { startLine: method.line, endLine: method.endLine },
  };
  return {
    ruleId: RULE_ID,
    ruleIndex: 0,
    level,
    message: { text: message },
    locations: [{ physicalLocation }],
    partialFingerprints: { primaryLocationLineHash: fingerprint },
  };
}

/** Encodes `:` too, which would otherwise turn the first segment into a URI scheme. */
function relativeUri(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}
