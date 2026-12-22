/** The options that analyse and churn share. */
export const SHARED_OPTIONS = {
  config: { type: 'string', short: 'c' },
  'report-type': { type: 'string', short: 'r' },
  'report-file': { type: 'string', short: 'f' },
  'coverage-clover': { type: 'string' },
  'coverage-cobertura': { type: 'string' },
  'coverage-lcov': { type: 'string' },
  'clear-cache': { type: 'boolean', default: false },
  debug: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
} as const;

export interface SharedOptions {
  config?: string | undefined;
  'report-type'?: string | undefined;
  'report-file'?: string | undefined;
  'coverage-clover'?: string | undefined;
  'coverage-cobertura'?: string | undefined;
  'coverage-lcov'?: string | undefined;
  'clear-cache': boolean;
  debug: boolean;
}
