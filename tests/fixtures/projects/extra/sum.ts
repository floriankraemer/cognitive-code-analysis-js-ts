export function sum(values: number[]): number {
  let total = 0;
  for (const value of values) {
    if (value > 0 && value < 100) {
      total += value;
    }
  }
  return total;
}
