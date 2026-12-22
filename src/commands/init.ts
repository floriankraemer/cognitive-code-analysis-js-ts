import { runInit } from '../init.ts';
import { type Io, parseCommandLine } from './command.ts';

const HELP = `Usage: tscca init [options]

Create a configuration file. On a terminal, tscca asks for each setting.

Options:
  -p, --path <file>  File to create (default: ./tscca.json)
      --silent       Write the default settings without asking
  -f, --force        Overwrite an existing file
  -h, --help         Show this help
`;

export async function initCommand(args: string[], io: Io): Promise<number> {
  const { values } = parseCommandLine(
    {
      args,
      strict: true,
      options: {
        path: { type: 'string', short: 'p' },
        silent: { type: 'boolean', default: false },
        force: { type: 'boolean', short: 'f', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    },
    'init',
  );
  if (values.help) {
    io.stdout(HELP);
    return 0;
  }
  return runInit(values, io);
}
