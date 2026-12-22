import { dirname, resolve } from 'node:path';
import { churnCsvReport } from '../churn/report/csv.ts';
import { churnHtmlReport } from '../churn/report/html.ts';
import { churnJsonReport } from '../churn/report/json.ts';
import { churnMarkdownReport } from '../churn/report/markdown.ts';
import { churnTreemapReport } from '../churn/report/svg-treemap.ts';
import type { ChurnMetrics, CustomReporters, ScoredMethod } from '../types.ts';
import { UserError } from '../types.ts';
import { checkstyleReport } from './ci/checkstyle.ts';
import { githubActionsReport } from './ci/github-actions.ts';
import { gitlabReport } from './ci/gitlab.ts';
import { junitReport } from './ci/junit.ts';
import { sarifReport } from './ci/sarif.ts';
import { csvReport } from './cognitive/csv.ts';
import { htmlReport } from './cognitive/html.ts';
import { jsonReport } from './cognitive/json.ts';
import { markdownReport } from './cognitive/markdown.ts';
import { loadCustomReporter } from './custom.ts';
import type { Reporter } from './report.ts';

/** The report types of one command. */
export interface Registry<Item> {
  command: keyof CustomReporters;
  builtIn: ReadonlyMap<string, Reporter<Item>>;
}

export const COGNITIVE_REPORTERS: Registry<ScoredMethod> = {
  command: 'cognitive',
  builtIn: new Map([
    ['json', jsonReport],
    ['csv', csvReport],
    ['html', htmlReport],
    ['markdown', markdownReport],
    ['checkstyle', checkstyleReport],
    ['junit', junitReport],
    ['sarif', sarifReport],
    ['gitlab-codequality', gitlabReport],
    ['github-actions', githubActionsReport],
  ]),
};

export const CHURN_REPORTERS: Registry<ChurnMetrics> = {
  command: 'churn',
  builtIn: new Map([
    ['json', churnJsonReport],
    ['csv', churnCsvReport],
    ['html', churnHtmlReport],
    ['markdown', churnMarkdownReport],
    ['svg-treemap', churnTreemapReport],
  ]),
};

/** A custom module is only loaded when its type is asked for. */
export async function selectReporter<Item>(
  type: string,
  { command, builtIn }: Registry<Item>,
  customReporters: CustomReporters,
  configSource: string | undefined,
): Promise<Reporter<Item>> {
  const custom = new Map(Object.entries(customReporters[command]));
  const clash = [...custom.keys()].find((name) => builtIn.has(name));
  if (clash !== undefined) {
    throw new UserError(
      `Invalid config: "cognitive.customReporters.${command}.${clash}" has the name of a built-in report type.`,
    );
  }
  const reporter = builtIn.get(type);
  if (reporter !== undefined) {
    return reporter;
  }
  const module = custom.get(type);
  // Custom reporters come from a configuration file, so there is one when a module is known.
  if (module !== undefined && configSource !== undefined) {
    return loadCustomReporter(type, resolve(dirname(configSource), module));
  }
  const available = [...builtIn.keys(), ...custom.keys()].join(', ');
  throw new UserError(`Unknown report type "${type}". Available types: ${available}`);
}
