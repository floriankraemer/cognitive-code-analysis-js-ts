import { createHash } from 'node:crypto';
import { type Scope, UserError } from './types.ts';

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

/** Problems the user can fix; system errors, such as an unreadable directory, are among them. */
export function isExpected(error: unknown): error is Error {
  return error instanceof UserError || (error instanceof Error && 'syscall' in error);
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export function className(scope: Scope): string | undefined {
  return scope.kind === 'class' ? scope.name : undefined;
}

/** UTC, `YYYY-MM-DD HH:MM:SS`. */
export function formatTimestamp(date: Date): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}
