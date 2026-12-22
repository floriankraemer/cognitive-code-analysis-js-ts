import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { errorMessage } from './util.ts';

const REASONS = new Map([
  ['ENOENT', 'no such file or directory'],
  ['EISDIR', 'it is a directory, not a file'],
  ['ENOTDIR', 'a part of the path is a file, not a directory'],
  ['EEXIST', 'a file is in the way'],
  ['EACCES', 'permission denied'],
  ['EPERM', 'permission denied'],
]);

export function errorCode(error: unknown): string {
  return error instanceof Error && 'code' in error ? String(error.code) : '';
}

/** Why a file could not be used, in words; errors that are not about files keep their message. */
export function fileErrorReason(error: unknown): string {
  return REASONS.get(errorCode(error)) ?? errorMessage(error);
}

/** Writes through a temporary file, so that nobody ever sees half a file. */
export function replaceFile(file: string, content: string): void {
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(temporary, content);
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}
