import type { Config } from './types.ts';

/** The text of a configuration file that `loadConfig` reads back as the same configuration. */
export function serializeConfig(config: Config): string {
  const cognitive = {
    ...config,
    excludeFilePatterns: config.excludeFilePatterns.map((pattern) => pattern.source),
    excludePatterns: config.excludePatterns.map((pattern) => pattern.source),
  };
  return `${JSON.stringify({ cognitive }, null, 2)}\n`;
}
