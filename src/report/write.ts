import { accessSync, constants, realpathSync, type Stats, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { errorCode, fileErrorReason, replaceFile } from '../file-system.ts';
import { UserError } from '../types.ts';
import type { ReportContext, Reporter } from './report.ts';

/** Throws when the report file could not be written; `file` is an absolute path. */
export function assertReportTarget(file: string): void {
  const stats = statTarget(file, file);
  if (stats?.isDirectory()) {
    throw cannotWrite(file, 'it is a directory');
  }
  if (stats !== undefined && !stats.isFile()) {
    return;
  }
  const directory = dirname(file);
  const parent = statTarget(directory, file);
  if (!parent?.isDirectory()) {
    const problem = parent === undefined ? 'does not exist' : 'is not a directory';
    throw cannotWrite(file, `${directory} ${problem}`);
  }
  try {
    accessSync(directory, constants.W_OK);
  } catch (error) {
    throw cannotWrite(file, fileErrorReason(error));
  }
}

/** The content is created first, so a failing reporter leaves the file as it was. */
export async function writeReport<Item>(
  file: string,
  reporter: Reporter<Item>,
  items: readonly Item[],
  context: ReportContext,
): Promise<void> {
  const content = await reporter(items, context);
  try {
    writeContent(file, content);
  } catch (error) {
    throw cannotWrite(file, fileErrorReason(error));
  }
}

function writeContent(file: string, content: string): void {
  const stats = statSync(file, { throwIfNoEntry: false });
  // Devices and pipes such as /dev/null must be written to, never replaced.
  if (stats !== undefined && !stats.isFile()) {
    writeFileSync(file, content);
    return;
  }
  // Through a link to the file it points to, so that the link stays.
  replaceFile(stats === undefined ? file : realpathSync(file), content);
}

/** Undefined when there is nothing at the path. */
function statTarget(path: string, file: string): Stats | undefined {
  try {
    return statSync(path, { throwIfNoEntry: false });
  } catch (error) {
    if (errorCode(error) === 'ENOTDIR') {
      return undefined;
    }
    throw cannotWrite(file, fileErrorReason(error));
  }
}

function cannotWrite(file: string, reason: string): UserError {
  return new UserError(`Cannot write report file ${file}: ${reason}`);
}
