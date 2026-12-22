import type { RiskLevel } from '../types.ts';

export function riskLevel(complexity: number): RiskLevel {
  if (complexity <= 5) return 'low';
  if (complexity <= 10) return 'medium';
  if (complexity <= 15) return 'high';
  return 'very_high';
}
