import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { analyseSource } from '../analysis/analyse-source.ts';
import { clearCache, NO_CACHE, openCache, type ResultCache } from '../cache.ts';
import { isExcluded } from '../config.ts';
import { fileErrorReason } from '../file-system.ts';
import { displayPath } from '../files.ts';
import { scoreMethod } from '../score.ts';
import type { Config, MethodMetrics, ScoredMethod } from '../types.ts';
import type { Io } from './command.ts';
import type { Inputs } from './inputs.ts';
import type { Run } from './run.ts';

const CLEAR_LINE = '\r\x1b[2K';

export interface Analysis {
  methods: MethodMetrics[];
  failures: number;
  cached: number;
}

/** Prints the header and measures all files; a file that fails is reported and skipped. */
export function analyseProject(inputs: Inputs, run: Run): Analysis {
  const cache = prepareCache(inputs, run);
  printHeader(inputs, run);
  const analysis = run.timer.time('Analyse files', () => analyseFiles(inputs.files, cache, run.io));
  if (cache.failure !== undefined) {
    run.io.stderr(`Warning: The cache could not be written: ${cache.failure}\n`);
  }
  return analysis;
}

/** Leaves out what the configuration excludes and scores the rest. */
export function scoreMethods(methods: MethodMetrics[], config: Config): ScoredMethod[] {
  return methods
    .filter((method) => !isExcluded(method, config.excludePatterns))
    .map((method) => scoreMethod(method, config));
}

export function analysisCounts({ files }: Inputs, analysis: Analysis): Record<string, number> {
  return {
    'Files found': files.length,
    'Files from cache': analysis.cached,
    'Files failed': analysis.failures,
    'Functions measured': analysis.methods.length,
  };
}

function prepareCache({ config }: Inputs, { options, io, version }: Run): ResultCache {
  const directory = resolve(io.cwd, config.cache.directory);
  if (options['clear-cache'] && !clearCache(directory)) {
    io.stderr(`Warning: The cache could not be cleared completely: ${directory}\n`);
  }
  return config.cache.enabled ? openCache(directory, version) : NO_CACHE;
}

function printHeader({ config, configSource, files }: Inputs, { options, io }: Run): void {
  const state = config.cache.enabled ? 'enabled' : 'disabled';
  const cleared = options['clear-cache'] ? ' (cleared)' : '';
  io.stdout(`Config: ${configLabel(configSource, io.cwd)}\nCache: ${state}${cleared}\n\n`);
  io.stdout(fileCountLine(files.length));
}

function configLabel(source: string | undefined, cwd: string): string {
  if (source === undefined) {
    return 'built-in';
  }
  const path = displayPath(source, cwd);
  return isAbsolute(path) ? path : `./${path}`;
}

function fileCountLine(count: number): string {
  if (count === 0) {
    return 'No source files found.\n';
  }
  return `Found ${count} ${count === 1 ? 'file' : 'files'}. Starting analysis.\n\n`;
}

function analyseFiles(files: string[], cache: ResultCache, io: Io): Analysis {
  const analysis: Analysis = { methods: [], failures: 0, cached: 0 };
  const clear = () => {
    if (io.progress) {
      io.stdout(CLEAR_LINE);
    }
  };
  for (const [index, file] of files.entries()) {
    if (io.progress) {
      io.stdout(`${CLEAR_LINE}Analysing file ${index + 1}/${files.length}`);
    }
    const name = displayPath(file, io.cwd);
    try {
      const { methods, cached } = analyseFile({ path: file, displayPath: name }, cache);
      analysis.methods.push(...methods);
      analysis.cached += Number(cached);
    } catch (error) {
      analysis.failures += 1;
      clear();
      io.stderr(`${name}: ${fileErrorReason(error)}\n`);
    }
  }
  clear();
  return analysis;
}

/** A file that cannot be parsed throws before it is cached. */
function analyseFile(
  source: { path: string; displayPath: string },
  cache: ResultCache,
): { methods: MethodMetrics[]; cached: boolean } {
  const code = readFileSync(source.path, 'utf8');
  const hit = cache.get(source, code);
  if (hit !== undefined) {
    return { methods: hit, cached: true };
  }
  const methods = analyseSource(code, source.displayPath);
  cache.set(source, code, methods);
  return { methods, cached: false };
}
