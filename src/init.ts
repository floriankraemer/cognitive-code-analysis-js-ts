import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { CONFIG_FILE, defaultConfig } from './config.ts';
import { serializeConfig } from './config-writer.ts';
import { createColors } from './console/colors.ts';
import { fileErrorReason } from './file-system.ts';
import type { Config } from './types.ts';
import { UserError } from './types.ts';
import { hasCode, isExpected } from './util.ts';

export interface InitIo {
  cwd: string;
  stdout(text: string): void;
  stderr(text: string): void;
  colour: boolean;
  /** Absent when stdin is not interactive. Rejects when the input ends or is aborted. */
  prompt?: (question: string) => Promise<string>;
}

export interface InitOptions {
  path?: string | undefined;
  silent: boolean;
  force: boolean;
}

type Prompt = NonNullable<InitIo['prompt']>;

type BooleanSetting =
  | 'showOnlyMethodsExceedingThreshold'
  | 'showHalsteadComplexity'
  | 'showCyclomaticComplexity'
  | 'showUnderstandability'
  | 'showDetailedCognitiveMetrics'
  | 'groupByClass';

const THRESHOLD_EXPLANATION =
  'Methods with a score above this threshold are considered complex. It is used for highlighting ' +
  'in reports and for filtering when only showing methods exceeding the threshold.';

const BOOLEAN_QUESTIONS: readonly [BooleanSetting, explanation: string, question: string][] = [
  [
    'showOnlyMethodsExceedingThreshold',
    'When enabled, only methods whose cognitive score exceeds the threshold are included in the ' +
      'report. Useful to focus on the most complex methods.',
    'Show only methods exceeding the threshold?',
  ],
  [
    'showHalsteadComplexity',
    'When enabled, Halstead complexity metrics are included in output. Halstead measures program ' +
      'length and vocabulary as a different aspect of complexity.',
    'Show Halstead complexity metrics?',
  ],
  [
    'showCyclomaticComplexity',
    'When enabled, cyclomatic complexity metrics are included in output. Cyclomatic complexity ' +
      'measures the number of independent paths through code.',
    'Show cyclomatic complexity metrics?',
  ],
  [
    'showUnderstandability',
    'When enabled, understandability is included in output. It measures how hard the control ' +
      'flow is to follow and weighs nested structures more heavily.',
    'Show understandability?',
  ],
  [
    'showDetailedCognitiveMetrics',
    'When enabled, individual metric columns (line count, arguments, returns, etc.) are shown in ' +
      'table output. When disabled, only the overall cognitive score is displayed.',
    'Show detailed cognitive metrics?',
  ],
  [
    'groupByClass',
    'When enabled, results are grouped by class in separate tables. When disabled, all methods ' +
      'appear in one flat table.',
    'Group results by class?',
  ],
];

const BOOLEAN_ANSWERS = new Map([
  ['y', true],
  ['yes', true],
  ['n', false],
  ['no', false],
]);

/** Returns the exit code. */
export async function runInit(options: InitOptions, io: InitIo): Promise<number> {
  const colors = createColors(io.colour);
  const target = resolve(io.cwd, options.path ?? CONFIG_FILE);
  try {
    assertWritable(target, options.force);
    const config = await collectSettings(options.silent ? undefined : io.prompt, io);
    writeConfig(target, serializeConfig(config), options.force);
  } catch (error) {
    if (!isExpected(error)) {
      throw error;
    }
    io.stderr(`${colors.error(error.message)}\n`);
    return 1;
  }
  io.stdout(`${colors.info(`Created config at: ${target}`)}\n`);
  return 0;
}

function assertWritable(target: string, force: boolean): void {
  if (!existsSync(target)) {
    return;
  }
  if (statSync(target).isDirectory()) {
    throw new UserError(`Cannot create the config file, ${target} is a directory.`);
  }
  if (!force) {
    throw alreadyExists(target);
  }
}

function alreadyExists(target: string): UserError {
  return new UserError(`Config file already exists at ${target}. Use --force to overwrite.`);
}

async function collectSettings(prompt: Prompt | undefined, io: InitIo): Promise<Config> {
  const config = defaultConfig();
  if (prompt === undefined) {
    return config;
  }
  const { comment, error } = createColors(io.colour);
  const ask = async <T>(
    explanation: string,
    question: string,
    parse: (answer: string) => T | string,
    accepts: (result: T | string) => result is T,
  ): Promise<T> => {
    io.stdout(`\n${explanation}\n`);
    for (;;) {
      const result = parse((await answerTo(prompt, `${comment(question)}: `, io)).trim());
      if (accepts(result)) {
        return result;
      }
      io.stdout(`${error(String(result))}\n`);
    }
  };

  config.scoreThreshold = await ask(
    THRESHOLD_EXPLANATION,
    `Score threshold [${config.scoreThreshold}]`,
    (answer) => parseThreshold(answer, config.scoreThreshold),
    (result) => typeof result === 'number',
  );
  for (const [key, explanation, question] of BOOLEAN_QUESTIONS) {
    config[key] = await ask(
      explanation,
      `${question} (yes/no) [${config[key] ? 'yes' : 'no'}]`,
      (answer) => parseBoolean(answer, config[key]),
      (result) => typeof result === 'boolean',
    );
  }
  io.stdout('\n');
  return config;
}

async function answerTo(prompt: Prompt, question: string, io: InitIo): Promise<string> {
  try {
    return await prompt(question);
  } catch {
    // Ends the line of the unanswered question.
    io.stdout('\n');
    throw new UserError('Init aborted, nothing was written.');
  }
}

/** A string result explains why the answer is invalid. */
function parseThreshold(answer: string, fallback: number): number | string {
  if (answer === '') {
    return fallback;
  }
  const threshold = Number(answer);
  if (!Number.isFinite(threshold)) {
    return 'Score threshold must be a number.';
  }
  return threshold > 0 ? threshold : 'Score threshold must be greater than 0.';
}

function parseBoolean(answer: string, fallback: boolean): boolean | string {
  if (answer === '') {
    return fallback;
  }
  return BOOLEAN_ANSWERS.get(answer.toLowerCase()) ?? 'Please answer yes or no.';
}

function writeConfig(target: string, content: string, force: boolean): void {
  createDirectory(target);
  try {
    // Exclusive: a file that appeared while the questions were asked stays untouched.
    writeFileSync(target, content, { flag: force ? 'w' : 'wx' });
  } catch (error) {
    throw hasCode(error, 'EEXIST') ? alreadyExists(target) : cannotCreate(target, error);
  }
}

function createDirectory(target: string): void {
  try {
    mkdirSync(dirname(target), { recursive: true });
  } catch (error) {
    throw cannotCreate(target, error);
  }
}

function cannotCreate(target: string, error: unknown): unknown {
  if (!isExpected(error)) {
    return error;
  }
  return new UserError(`Cannot create the config file ${target}: ${fileErrorReason(error)}.`);
}
