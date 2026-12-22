import type { Colors } from '../console/colors.ts';
import { renderTable } from '../console/table.ts';
import type { ChurnMetrics } from '../types.ts';
import { churnTable } from './table.ts';

export function renderChurn(entries: readonly ChurnMetrics[], colors: Colors): string {
  const { headers, rows } = churnTable(entries, printable);
  return renderTable(headers, rows, colors.info);
}

/** Line breaks or escape sequences in a name would break the table or control the terminal. */
function printable(text: string): string {
  return text.replace(/\p{Cc}/gu, ' ');
}
