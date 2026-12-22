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
    severity: severity(method.score, threshold),
    location: { path: method.file, lines: { begin: method.line, end: method.endLine } },
  };
}

/** A threshold of 0 gives an infinite ratio, so every violation is a blocker then. */
function severity(score: number, threshold: number): 'minor' | 'major' | 'critical' | 'blocker' {
  // The margin is for quotients such as 0.15 / 0.1, which floating point puts just below 1.5.
  const ratio = score / threshold + 1e-9;
  if (ratio >= 3) return 'blocker';
  if (ratio >= 2) return 'critical';
  if (ratio >= 1.5) return 'major';
  return 'minor';
}
