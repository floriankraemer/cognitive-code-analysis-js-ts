import { BASELINE_VERSION, type Baseline, type BaselineMetric } from './baseline.ts';

const MAX_PROBLEMS = 10;

interface Check {
  expected: string;
  test(value: unknown): boolean;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const text: Check = {
  expected: 'a non-empty string',
  test: (value) => typeof value === 'string' && value !== '',
};
const nullableText: Check = {
  expected: 'a non-empty string or null',
  test: (value) => value === null || text.test(value),
};
const count: Check = {
  expected: 'a non-negative integer',
  test: (value) => isNumber(value) && Number.isInteger(value) && value >= 0,
};
const line: Check = {
  expected: 'a positive integer',
  test: (value) => count.test(value) && value !== 0,
};
const amount: Check = {
  expected: 'a non-negative number',
  test: (value) => isNumber(value) && value >= 0,
};

const METRIC_CHECKS: Record<keyof BaselineMetric, Check> = {
  file: text,
  class: nullableText,
  method: text,
  line,
  lineCount: count,
  argCount: count,
  returnCount: count,
  variableCount: count,
  propertyCallCount: count,
  ifCount: count,
  ifNestingLevel: count,
  elseCount: count,
  lineCountWeight: amount,
  argCountWeight: amount,
  returnCountWeight: amount,
  variableCountWeight: amount,
  propertyCallCountWeight: amount,
  ifCountWeight: amount,
  ifNestingLevelWeight: amount,
  elseCountWeight: amount,
  score: amount,
  cyclomaticComplexity: amount,
  halsteadVolume: amount,
  halsteadDifficulty: amount,
  halsteadEffort: amount,
  understandability: amount,
};

const ROOT_CHECKS: Record<keyof Baseline, Check> = {
  version: {
    expected: `"${BASELINE_VERSION}"`,
    test: (value) => value === BASELINE_VERSION,
  },
  createdAt: {
    expected: 'a "YYYY-MM-DD HH:MM:SS" timestamp',
    test: (value) =>
      typeof value === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value),
  },
  configHash: {
    expected: 'a SHA-256 hex digest',
    test: (value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value),
  },
  metrics: { expected: 'an array', test: Array.isArray },
};

export function isBaseline(value: unknown): value is Baseline {
  return findProblems(value).length === 0;
}

/** At most ten problems, plus a line that counts the rest. */
export function describeProblems(value: unknown): string[] {
  const problems = findProblems(value);
  const rest = problems.length - MAX_PROBLEMS;
  return rest > 0 ? [...problems.slice(0, MAX_PROBLEMS), `and ${rest} more`] : problems;
}

function findProblems(value: unknown): string[] {
  if (!isObject(value)) {
    return ['the content must be a JSON object'];
  }
  const rows = 'metrics' in value && Array.isArray(value.metrics) ? value.metrics : [];
  return [
    ...objectProblems(value, ROOT_CHECKS, ''),
    ...rows.flatMap((row, index) => metricProblems(row, `metrics[${index}]`)),
  ];
}

function metricProblems(row: unknown, path: string): string[] {
  if (!isObject(row)) {
    return [`"${path}" must be an object`];
  }
  return objectProblems(row, METRIC_CHECKS, `${path}.`);
}

function objectProblems(object: object, checks: Record<string, Check>, prefix: string): string[] {
  const values = new Map<string, unknown>(Object.entries(object));
  const unknown = [...values.keys()]
    .filter((key) => !Object.hasOwn(checks, key))
    .map((key) => `unknown key "${prefix}${key}"`);
  const invalid = Object.entries(checks).flatMap(([key, check]) => {
    if (!values.has(key)) {
      return [`"${prefix}${key}" is missing`];
    }
    return check.test(values.get(key)) ? [] : [`"${prefix}${key}" must be ${check.expected}`];
  });
  return [...invalid, ...unknown];
}
