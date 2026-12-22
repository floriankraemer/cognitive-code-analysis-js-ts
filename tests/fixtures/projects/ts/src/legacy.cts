export function label(code: number): string {
  if (code === 1) return 'new';
  if (code === 2) return 'paid';
  if (code === 3) return 'sent';
  return 'unknown';
}
