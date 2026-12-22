import { type ParseArgsConfig, parseArgs } from 'node:util';
import type { InitIo } from '../init.ts';
import { UserError } from '../types.ts';
import { errorMessage } from '../util.ts';

export interface Io extends InitIo {
  /** Whether a progress line may be redrawn in place, which only a terminal can do. */
  progress: boolean;
}

export function usageError(message: string, command = ''): UserError {
  const help = command === '' ? 'tscca --help' : `tscca ${command} --help`;
  return new UserError(`${message}\nRun "${help}" for usage.`);
}

export function parseCommandLine<T extends ParseArgsConfig>(config: T, command?: string) {
  const parsed = parseSyntax(config, command);
  const empty = Object.entries(parsed.values).find(([, value]) => value === '');
  if (empty !== undefined) {
    throw usageError(`Option '--${empty[0]}' needs a value`, command);
  }
  return parsed;
}

/** Paths may be given as several arguments or separated by commas. */
export function parsePaths(positionals: string[], command: string): string[] {
  const paths = positionals
    .flatMap((argument) => argument.split(','))
    .filter((path) => path !== '');
  if (paths.length === 0) {
    throw usageError('Missing path to analyse', command);
  }
  return paths;
}

function parseSyntax<T extends ParseArgsConfig>(config: T, command: string | undefined) {
  try {
    return parseArgs(config);
  } catch (error) {
    // Only the first sentence: the rest is advice about Node's own syntax.
    const [summary = ''] = errorMessage(error).split(/\.\s/);
    throw usageError(summary, command);
  }
}
