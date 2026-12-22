import type { Config, ScoredMethod } from './types.ts';
import { className } from './util.ts';

export type Group = [ScoredMethod, ...ScoredMethod[]];

export function visibleMethods(items: readonly ScoredMethod[], config: Config): ScoredMethod[] {
  if (!config.showOnlyMethodsExceedingThreshold) {
    return [...items];
  }
  return items.filter((item) => item.score > config.scoreThreshold);
}

/** Class names are not unique across JavaScript files, so the file is part of the identity. */
export function groupByScope(items: readonly ScoredMethod[]): Group[] {
  const groups = new Map<string, Group>();
  for (const item of items) {
    const key = JSON.stringify([item.file, item.scope]);
    const group = groups.get(key);
    if (group) {
      group.push(item);
      continue;
    }
    groups.set(key, [item]);
  }
  return [...groups.values()].sort(
    ([a], [b]) =>
      compare(className(a.scope) ?? '', className(b.scope) ?? '') || compare(a.file, b.file),
  );
}

function compare(a: string, b: string): number {
  return Number(a > b) - Number(a < b);
}
