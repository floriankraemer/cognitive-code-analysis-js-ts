import { round3 } from '../../score.ts';
import type { Config, ScoredMethod } from '../../types.ts';
import { sha256 } from '../../util.ts';

export const RULE_ID = 'cognitive-complexity';

export interface Violation {
  method: ScoredMethod;
  /** `error` from twice the threshold on. */
  level: 'warning' | 'error';
  message: string;
  fingerprint: string;
}

export function isViolation({ score }: ScoredMethod, { scoreThreshold }: Config): boolean {
  return score > scoreThreshold;
}

export function violationMessage(method: ScoredMethod, { scoreThreshold }: Config): string {
  const { score, coverage } = method;
  const message = `${label(method)} has cognitive complexity ${round3(score)} (threshold: ${scoreThreshold})`;
  return coverage === undefined ? message : `${message}, coverage ${(coverage * 100).toFixed(2)}%`;
}

/** The methods above the threshold, in the given order. */
export function violations(methods: readonly ScoredMethod[], config: Config): Violation[] {
  const fingerprints = fingerprintMethods(methods);
  return methods
    .filter((method) => isViolation(method, config))
    .map((method) => ({
      method,
      level: method.score >= config.scoreThreshold * 2 ? 'error' : 'warning',
      message: violationMessage(method, config),
      fingerprint: fingerprints.get(method) ?? '',
    }));
}

function label({ scope, method, file }: ScoredMethod): string {
  return scope.kind === 'class'
    ? `Method ${scope.name}.${method}`
    : `Function ${method} in ${file}`;
}

/**
 * Line numbers are left out so that an issue stays the same when code above it moves. Functions
 * of the same name in one scope are told apart by their position among each other, counted over
 * all methods so that fixing one of them does not rename the others.
 */
function fingerprintMethods(methods: readonly ScoredMethod[]): Map<ScoredMethod, string> {
  const seen = new Map<string, number>();
  const fingerprints = new Map<ScoredMethod, string>();
  for (const method of methods.toSorted((a, b) => a.line - b.line || a.endLine - b.endLine)) {
    const identity = JSON.stringify([method.file, method.scope, method.method]);
    const ordinal = seen.get(identity) ?? 0;
    seen.set(identity, ordinal + 1);
    fingerprints.set(method, sha256(`${identity}${ordinal}`));
  }
  return fingerprints;
}
