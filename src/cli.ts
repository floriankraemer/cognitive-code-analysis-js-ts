import { readFileSync } from 'node:fs';
import { analyseCommand } from './commands/analyse.ts';
import { churnCommand } from './commands/churn.ts';
import { type Io, parseCommandLine, usageError } from './commands/command.ts';
import { initCommand } from './commands/init.ts';
import { isExpected } from './util.ts';

export type { Io };

type Command = (args: string[], io: Io, version: string) => number | Promise<number>;

const COMMANDS = new Map<string, Command>([
  ['analyse', analyseCommand],
  ['analyze', analyseCommand],
  ['churn', churnCommand],
  ['init', initCommand],
]);

const HELP = `Usage: tscca <command> [options]

Cognitive code analysis for TypeScript and JavaScript.

Commands:
  analyse, analyze <path>...  Analyse the functions and print the metrics
  churn <path>...             Rank the code that is complex and changes often
  init                        Create a configuration file

Options:
  -h, --help                  Show this help
  -V, --version               Show the version

Run "tscca <command> --help" for the options of a command.
`;

export function wantsColour(env: Record<string, string | undefined>, isTty: boolean): boolean {
  if (env.FORCE_COLOR) {
    return env.FORCE_COLOR !== '0';
  }
  return isTty && !env.NO_COLOR;
}

/** Returns the exit code. */
export async function run(args: string[], io: Io): Promise<number> {
  try {
    return await dispatch(args, io);
  } catch (error) {
    if (!isExpected(error)) {
      throw error;
    }
    io.stderr(`${error.message}\n`);
    return 1;
  }
}

async function dispatch(args: string[], io: Io): Promise<number> {
  const [name, ...rest] = args;
  if (name === undefined || name.startsWith('-')) {
    return runWithoutCommand(args, io);
  }
  const command = COMMANDS.get(name);
  if (command === undefined) {
    throw usageError(`Unknown command "${name}"`);
  }
  return command(rest, io, readVersion());
}

function runWithoutCommand(args: string[], io: Io): number {
  const { values } = parseCommandLine({
    args,
    strict: true,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', short: 'V', default: false },
    },
  });
  if (values.version) {
    io.stdout(`tscca ${readVersion()}\n`);
    return 0;
  }
  io.stdout(HELP);
  return values.help ? 0 : 1;
}

/** package.json is one level above both src/ and dist/. */
function readVersion(): string {
  const manifest = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
  const { version }: { version: string } = JSON.parse(manifest);
  return version;
}
