export function total(items) {
  let sum = 0;
  for (const item of items) {
    if (item.free) {
      sum += 0;
    } else {
      sum += item.price;
    }
  }
  return sum;
}

export function clear(items) {
  items.length = 0;
}
