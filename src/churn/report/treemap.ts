/** A rectangle of the treemap with the item that fills it. */
export interface Tile<Item> {
  item: Item;
  x: number;
  y: number;
  width: number;
  height: number;
}

type Box = Omit<Tile<never>, 'item'>;

/**
 * Splits the items into two halves of about equal weight, cuts the box across its longer side in
 * that proportion and repeats for both halves. Items have to be sorted by descending weight.
 */
export function layoutTreemap<Item>(
  items: readonly Item[],
  weight: (item: Item) => number,
  box: Box,
): Tile<Item>[] {
  const [first, ...others] = items;
  if (first === undefined || others.length === 0) {
    return first === undefined ? [] : [{ item: first, ...box }];
  }
  const total = sum(items.map(weight));
  const split = splitIndex(items.map(weight), total / 2);
  const head = items.slice(0, split);
  const [near, far] = cut(box, sum(head.map(weight)) / total);
  return [...layoutTreemap(head, weight, near), ...layoutTreemap(items.slice(split), weight, far)];
}

function splitIndex(weights: number[], half: number): number {
  let reached = 0;
  const index = weights.findIndex((weight) => {
    reached += weight;
    return reached >= half;
  });
  return Math.min(index + 1, weights.length - 1);
}

function cut({ x, y, width, height }: Box, share: number): [Box, Box] {
  if (width >= height) {
    const near = width * share;
    return [
      { x, y, width: near, height },
      { x: x + near, y, width: width - near, height },
    ];
  }
  const near = height * share;
  return [
    { x, y, width, height: near },
    { x, y: y + near, width, height: height - near },
  ];
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
