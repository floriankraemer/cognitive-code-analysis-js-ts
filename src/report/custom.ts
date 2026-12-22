import { type Stats, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { fileErrorReason } from '../file-system.ts';
import { UserError } from '../types.ts';
import { errorMessage } from '../util.ts';
import type { Reporter } from './report.ts';

/** Imports and thereby runs the module; its default export creates the content. */
export async function loadCustomReporter<Item>(
  type: string,
  file: string,
): Promise<Reporter<Item>> {
  const name = `Custom reporter "${type}"`;
  assertModuleFile(name, file);
  const create = await defaultExport(name, file);
  if (!isFunction(create)) {
    throw new UserError(`${name}: ${file} has no default export that is a function.`);
  }
  return async (items, context) => {
    const content = await runReporter(name, () => create(items, context));
    if (typeof content !== 'string') {
      const actual = content === null ? 'null' : typeof content;
      throw new UserError(`${name} must return a string or a promise of one, not ${actual}.`);
    }
    return content;
  };
}

function assertModuleFile(name: string, file: string): void {
  let stats: Stats;
  try {
    stats = statSync(file);
  } catch (error) {
    throw new UserError(`${name}: cannot read the module ${file}: ${fileErrorReason(error)}`);
  }
  if (!stats.isFile()) {
    throw new UserError(`${name}: the module ${file} is not a file.`);
  }
}

async function defaultExport(name: string, file: string): Promise<unknown> {
  try {
    const module: { default?: unknown } = await import(pathToFileURL(file).href);
    return module.default;
  } catch (error) {
    throw failure(`${name} could not be loaded from ${file}`, error);
  }
}

/** Awaits inside the `try`, so that a rejected promise is reported like a thrown error. */
async function runReporter(name: string, create: () => unknown): Promise<unknown> {
  try {
    return await create();
  } catch (error) {
    throw failure(`${name} failed`, error);
  }
}

function failure(what: string, cause: unknown): UserError {
  const kind = cause instanceof Error && cause.name !== 'Error' ? `${cause.name}: ` : '';
  return new UserError(`${what}: ${kind}${errorMessage(cause)}`, { cause });
}

function isFunction(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === 'function';
}
