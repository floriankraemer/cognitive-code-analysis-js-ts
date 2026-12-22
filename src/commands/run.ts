import { performance } from 'node:perf_hooks';
import { createColors } from '../console/colors.ts';
import type { Io } from './command.ts';
import type { SharedOptions } from './options.ts';

export interface Timer {
  timings: Map<string, number>;
  time<Result>(stage: string, work: () => Result): Result;
  timeAsync<Result>(stage: string, work: () => Promise<Result>): Promise<Result>;
}

/** What every part of one run of analyse or churn needs. */
export interface Run {
  options: SharedOptions;
  io: Io;
  version: string;
  timer: Timer;
}

export function createTimer(): Timer {
  const timings = new Map<string, number>();
  const record = (stage: string, start: number) => timings.set(stage, performance.now() - start);
  return {
    timings,
    time(stage, work) {
      const start = performance.now();
      const result = work();
      record(stage, start);
      return result;
    },
    async timeAsync(stage, work) {
      const start = performance.now();
      const result = await work();
      record(stage, start);
      return result;
    },
  };
}

/** What --debug prints at the end. */
export function printSummary(
  total: number,
  counts: Record<string, number>,
  { io, timer }: Run,
): void {
  const { info } = createColors(io.colour);
  const seconds = (milliseconds: number) => `${(milliseconds / 1000).toFixed(3)}s`;
  const lines = [
    info('Execution Summary:'),
    `  Total execution time: ${seconds(total)}`,
    info('Stage timings:'),
    ...[...timer.timings].map(([stage, duration]) => `    ${stage}: ${seconds(duration)}`),
    info('Statistics:'),
    ...Object.entries(counts).map(([name, count]) => `    ${name}: ${count}`),
  ];
  io.stdout(lines.map((line) => `${line}\n`).join(''));
}
