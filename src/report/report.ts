import type { ChurnMetrics, Config, ScoredMethod } from '../types.ts';

export interface ReportContext {
  config: Config;
  /** Version of tscca. */
  version: string;
  createdAt: Date;
}

/** Creates the content of a report file; the caller writes it. */
export type Reporter<Item> = (
  items: readonly Item[],
  context: ReportContext,
) => string | Promise<string>;

export type CognitiveReporter = Reporter<ScoredMethod>;
export type ChurnReporter = Reporter<ChurnMetrics>;
