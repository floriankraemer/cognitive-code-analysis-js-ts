import { extname } from 'node:path';
import { type ParserPlugin, parse } from '@babel/parser';
import type { File } from '@babel/types';

const TYPESCRIPT_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts']);
/** JSX stays off here because it would turn `<T>x` casts into syntax errors. */
const NO_JSX_EXTENSIONS = new Set(['.ts', '.mts', '.cts']);

export function parseSource(code: string, file: string): File {
  return parse(code, {
    sourceFilename: file,
    sourceType: 'unambiguous',
    allowReturnOutsideFunction: true,
    // Semantic mistakes such as a duplicate declaration do not stop a function from being measured.
    errorRecovery: true,
    plugins: pluginsFor(extname(file).toLowerCase()),
  });
}

function pluginsFor(extension: string): ParserPlugin[] {
  // Only the legacy decorator plugin accepts the parameter decorators of Angular and NestJS.
  const plugins: ParserPlugin[] = ['decorators-legacy', 'decoratorAutoAccessors'];
  if (TYPESCRIPT_EXTENSIONS.has(extension)) {
    plugins.push(['typescript', { dts: false }]);
  }
  if (!NO_JSX_EXTENSIONS.has(extension)) {
    plugins.push('jsx');
  }
  return plugins;
}
