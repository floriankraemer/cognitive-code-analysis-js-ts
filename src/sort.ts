import type { MetricName, ScoredMethod } from './types.ts';
import { METRIC_NAMES, UserError } from './types.ts';
import { className } from './util.ts';

type FieldValue = (method: ScoredMethod) => number | string;

const FIELDS = new Map<string, FieldValue>([
  ['score', (method) => method.score],
  ['halstead', (method) => method.halstead.volume],
  ['cyclomatic', (method) => method.cyclomatic.complexity],
  ['understandability', (method) => method.understandability.complexity],
  ['class', (method) => className(method.scope) ?? ''],
  ['method', (method) => method.method],
  ['file', (method) => method.file],
  ...METRIC_NAMES.map(countField),
  ...METRIC_NAMES.map(weightField),
]);

const ORDERS = ['asc', 'desc'];

export const SORT_FIELDS: readonly string[] = [...FIELDS.keys()];

export function sortMethods(methods: ScoredMethod[], field: string, order: string): ScoredMethod[] {
  const read = FIELDS.get(field);
  if (read === undefined) {
    throw new UserError(
      `Invalid sort field "${field}". Available fields: ${SORT_FIELDS.join(', ')}`,
    );
  }
  const direction = order.toLowerCase();
  if (!ORDERS.includes(direction)) {
    throw new UserError(`Invalid sort order "${order}". Available orders: ${ORDERS.join(', ')}`);
  }
  const sign = direction === 'desc' ? -1 : 1;
  return methods.toSorted((a, b) => sign * compare(read(a), read(b)));
}

function countField(name: MetricName): [string, FieldValue] {
  return [name, (method) => method.counts[name]];
}

function weightField(name: MetricName): [string, FieldValue] {
  return [`${name}Weight`, (method) => method.weights[name]];
}

function compare(a: number | string, b: number | string): number {
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  const left = String(a).toLowerCase();
  const right = String(b).toLowerCase();
  return Number(left > right) - Number(left < right);
}
