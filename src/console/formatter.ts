import { round3 } from '../score.ts';
import type { RatedComplexity } from '../types.ts';
import type { Colors } from './colors.ts';

export function formatScore(score: number, threshold: number, colors: Colors): string {
  return score > threshold ? colors.error(String(score)) : colors.info(String(score));
}

export function formatWeighted(count: number, weight: number): string {
  return `${count} (${round3(weight)})`;
}

/** Rounds a Halstead value and highlights it from the given limits on. */
export function formatRanked(
  value: number,
  limits: { comment: number; error: number },
  colors: Colors,
): string {
  const rounded = round3(value);
  if (rounded >= limits.error) {
    return colors.error(String(rounded));
  }
  return rounded >= limits.comment ? colors.comment(String(rounded)) : String(rounded);
}

export function formatRated({ complexity, riskLevel }: RatedComplexity, colors: Colors): string {
  const paint = {
    low: (text: string) => text,
    medium: colors.comment,
    high: colors.error,
    very_high: colors.error,
  }[riskLevel];
  return `${complexity} (${paint(riskLevel)})`;
}

/** Appends the change since the baseline as a second cell line. */
export function withDelta(cell: string, delta: number | undefined, colors: Colors): string {
  const rounded = round3(delta ?? 0);
  if (rounded === 0) {
    return cell;
  }
  const line = rounded > 0 ? colors.error(`Δ +${rounded}`) : colors.info(`Δ ${rounded}`);
  return `${cell}\n${line}`;
}

export function formatCoverage(coverage: number | undefined): string {
  return coverage === undefined ? 'N/A' : `${(coverage * 100).toFixed(2)}%`;
}
