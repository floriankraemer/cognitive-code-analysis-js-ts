import { resolve } from 'node:path';
import { displayPath } from '../files.ts';
import type { Reporter } from '../report/report.ts';
import { type Registry, selectReporter } from '../report/select.ts';
import { assertReportTarget, writeReport } from '../report/write.ts';
import { usageError } from './command.ts';
import type { Inputs } from './inputs.ts';
import type { SharedOptions } from './options.ts';
import type { Run } from './run.ts';

interface ReportRequest {
  type: string;
  file: string;
}

export interface ReportOutput<Item> {
  /** Absolute path. */
  file: string;
  reporter: Reporter<Item>;
}

export function readReportRequest(
  options: SharedOptions,
  command: string,
): ReportRequest | undefined {
  const type = options['report-type'];
  const file = options['report-file'];
  if (type === undefined && file === undefined) {
    return undefined;
  }
  if (type === undefined || file === undefined) {
    throw usageError('Both --report-type and --report-file must be given', command);
  }
  return { type, file };
}

/** Checks everything that can be wrong with a report before time is spent on the analysis. */
export async function prepareReport<Item>(
  request: ReportRequest | undefined,
  registry: Registry<Item>,
  { config, configSource }: Inputs,
  cwd: string,
): Promise<ReportOutput<Item> | undefined> {
  if (request === undefined) {
    return undefined;
  }
  const file = resolve(cwd, request.file);
  assertReportTarget(file);
  const reporter = await selectReporter(
    request.type,
    registry,
    config.customReporters,
    configSource,
  );
  return { file, reporter };
}

export async function createReport<Item>(
  { file, reporter }: ReportOutput<Item>,
  items: readonly Item[],
  { config }: Inputs,
  { io, version, timer }: Run,
): Promise<void> {
  const context = { config, version, createdAt: new Date() };
  await timer.timeAsync('Write report', () => writeReport(file, reporter, items, context));
  io.stdout(`Report written to ${displayPath(file, io.cwd)}\n`);
}
