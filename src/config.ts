import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { CacheConfig, Config, MethodMetrics, MetricConfig, MetricName } from './types.ts';
import { METRIC_NAMES, UserError } from './types.ts';

export const CONFIG_FILE = 'tscca.json';

type JsonObject = Record<string, unknown>;
type Reader<T> = (value: unknown, path: string) => T;

export function defaultConfig(): Config {
  const metric = (threshold: number, scale: number): MetricConfig => ({
    threshold,
    scale,
    enabled: true,
  });
  return {
    excludeFilePatterns: [],
    excludePatterns: [],
    scoreThreshold: 0.5,
    showOnlyMethodsExceedingThreshold: true,
    showHalsteadComplexity: false,
    showCyclomaticComplexity: false,
    showUnderstandability: false,
    showDetailedCognitiveMetrics: true,
    groupByClass: true,
    cache: { enabled: true, directory: './.tscca.cache' },
    metrics: {
      lineCount: metric(60, 25),
      argCount: metric(4, 1),
      returnCount: metric(2, 5),
      variableCount: metric(4, 5),
      propertyCallCount: metric(4, 15),
      ifCount: metric(3, 1),
      ifNestingLevel: metric(1, 1),
      elseCount: metric(1, 1),
    },
  };
}

export function loadConfig(
  path: string | undefined,
  cwd: string,
): { config: Config; source: string | undefined } {
  const source = findConfigFile(path, cwd);
  if (source === undefined) {
    return { config: defaultConfig(), source };
  }
  return { config: parseConfig(readJson(source)), source };
}

export function isExcluded(method: MethodMetrics, patterns: RegExp[]): boolean {
  const owner = method.scope.kind === 'class' ? method.scope.name : method.file;
  return patterns.some((pattern) => pattern.test(`${owner}::${method.method}`));
}

function findConfigFile(path: string | undefined, cwd: string): string | undefined {
  if (path !== undefined) {
    return resolve(cwd, path);
  }
  const discovered = resolve(cwd, CONFIG_FILE);
  return existsSync(discovered) ? discovered : undefined;
}

function readJson(file: string): unknown {
  const text = readText(file);
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new UserError(`Invalid JSON in config file ${file}: ${reason(error)}`);
  }
}

function readText(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    throw new UserError(`Cannot read config file ${file}: ${reason(error)}`);
  }
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function parseConfig(json: unknown): Config {
  const root = readObject(json, '', ['$schema', 'cognitive']);
  field(root, '', '$schema', readString, '');
  return field(root, '', 'cognitive', readCognitive, defaultConfig());
}

function readCognitive(value: unknown, path: string): Config {
  const defaults = defaultConfig();
  const object = readObject(value, path, Object.keys(defaults));
  const get = <K extends keyof Config>(key: K, read: Reader<Config[K]>): Config[K] =>
    field(object, path, key, read, defaults[key]);
  return {
    excludeFilePatterns: get('excludeFilePatterns', readPatterns),
    excludePatterns: get('excludePatterns', readPatterns),
    scoreThreshold: get('scoreThreshold', readNumber),
    showOnlyMethodsExceedingThreshold: get('showOnlyMethodsExceedingThreshold', readBoolean),
    showHalsteadComplexity: get('showHalsteadComplexity', readBoolean),
    showCyclomaticComplexity: get('showCyclomaticComplexity', readBoolean),
    showUnderstandability: get('showUnderstandability', readBoolean),
    showDetailedCognitiveMetrics: get('showDetailedCognitiveMetrics', readBoolean),
    groupByClass: get('groupByClass', readBoolean),
    cache: get('cache', readCache),
    metrics: get('metrics', readMetrics),
  };
}

function readCache(value: unknown, path: string): CacheConfig {
  const { cache } = defaultConfig();
  const object = readObject(value, path, Object.keys(cache));
  return {
    enabled: field(object, path, 'enabled', readBoolean, cache.enabled),
    directory: field(object, path, 'directory', readDirectory, cache.directory),
  };
}

function readDirectory(value: unknown, path: string): string {
  const directory = readString(value, path);
  if (directory.trim() === '') {
    throw invalid(path, 'a directory path');
  }
  return directory;
}

function readMetrics(value: unknown, path: string): Record<MetricName, MetricConfig> {
  const object = readObject(value, path, METRIC_NAMES);
  const { metrics } = defaultConfig();
  for (const name of METRIC_NAMES) {
    const defaults = metrics[name];
    const read: Reader<MetricConfig> = (metric, metricPath) =>
      readMetric(metric, metricPath, defaults);
    metrics[name] = field(object, path, name, read, defaults);
  }
  return metrics;
}

function readMetric(value: unknown, path: string, defaults: MetricConfig): MetricConfig {
  const object = readObject(value, path, Object.keys(defaults));
  return {
    threshold: field(object, path, 'threshold', readNumber, defaults.threshold),
    scale: field(object, path, 'scale', readScale, defaults.scale),
    enabled: field(object, path, 'enabled', readBoolean, defaults.enabled),
  };
}

function field<T>(object: JsonObject, path: string, key: string, read: Reader<T>, fallback: T): T {
  return Object.hasOwn(object, key) ? read(object[key], keyPath(path, key)) : fallback;
}

function keyPath(path: string, key: string): string {
  return path === '' ? key : `${path}.${key}`;
}

function invalid(path: string, expected: string): UserError {
  return new UserError(`Invalid config: "${path || '(root)'}" must be ${expected}.`);
}

function readObject(value: unknown, path: string, keys: readonly string[]): JsonObject {
  if (!isObject(value)) {
    throw invalid(path, 'an object');
  }
  const unknownKey = Object.keys(value).find((key) => !keys.includes(key));
  if (unknownKey !== undefined) {
    throw new UserError(`Invalid config: unknown key "${keyPath(path, unknownKey)}".`);
  }
  return value;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown, path: string): string {
  if (typeof value !== 'string') {
    throw invalid(path, 'a string');
  }
  return value;
}

function readBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw invalid(path, 'a boolean');
  }
  return value;
}

function readNumber(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw invalid(path, 'a number');
  }
  return value;
}

function readScale(value: unknown, path: string): number {
  const scale = readNumber(value, path);
  if (scale <= 0) {
    throw invalid(path, 'greater than 0');
  }
  return scale;
}

function readPatterns(value: unknown, path: string): RegExp[] {
  if (!Array.isArray(value)) {
    throw invalid(path, 'an array of regular expression strings');
  }
  return value.map((pattern, index) => readPattern(pattern, `${path}[${index}]`));
}

/** The `u` flag rejects escapes that are common in PHP patterns, hence the second attempt. */
function readPattern(value: unknown, path: string): RegExp {
  const source = readString(value, path);
  const pattern = compile(source, 'u') ?? compile(source, '');
  if (pattern === undefined) {
    throw invalid(path, 'a valid regular expression');
  }
  return pattern;
}

function compile(source: string, flags: string): RegExp | undefined {
  try {
    return new RegExp(source, flags);
  } catch {
    return undefined;
  }
}
