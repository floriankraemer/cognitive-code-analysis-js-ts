import type { CognitiveReporter } from '../report.ts';
import { RULE_ID, type Violation, violations } from './common.ts';

export const gitlabReport: CognitiveReporter = (methods, { config }) => {
  const issues = violations(methods, config).map((violation) =>
    issue(violation, config.scoreThreshold),
  );
  return `${JSON.stringify(issues, null, 2)}\n`;
};

function issue({ method, message, fingerprint }: Violation, threshold: number) {
  return {
    description: message,
    check_name: RULE_ID,
    fingerprint,
    severity: severity(method.score / threshold),
    location: { path: method.file, lines: { begin: method.line, end: method.endLine } },
  };
}

/** A threshold of 0 gives an infinite ratio, so every violation is a blocker then. */
function severity(ratio: number): 'minor' | 'major' | 'critical' | 'blocker' {
  if (ratio >= 3) return 'blocker';
  if (ratio >= 2) return 'critical';
  if (ratio >= 1.5) return 'major';
  return 'minor';
}
