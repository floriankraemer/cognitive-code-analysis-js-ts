import { styleText } from 'node:util';

export interface Colors {
  info(text: string): string;
  error(text: string): string;
  comment(text: string): string;
}

type Format = Parameters<typeof styleText>[0];

/** The named styles of Symfony Console. */
export function createColors(enabled: boolean): Colors {
  const style =
    (format: Format) =>
    (text: string): string =>
      enabled ? styleText(format, text, { validateStream: false }) : text;
  return {
    info: style('green'),
    error: style(['white', 'bgRed']),
    comment: style('yellow'),
  };
}
