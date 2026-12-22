import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Io } from '../../src/cli.ts';

export const repository = fileURLToPath(new URL('../../', import.meta.url));
export const bin = join(repository, 'src/bin.ts');

let projectCopies: string | undefined;

/** A copy of a fixture project, so that analysing it leaves no cache in the repository. */
export function project(name: string): string {
  projectCopies ??= copyProjects();
  return join(projectCopies, name);
}

function copyProjects(): string {
  const directory = mkdtempSync(join(tmpdir(), 'tscca-projects-'));
  process.once('exit', () => rmSync(directory, { recursive: true, force: true }));
  cpSync(join(repository, 'tests/fixtures/projects'), directory, {
    recursive: true,
    filter: (source) => !basename(source).startsWith('.tscca'),
  });
  return directory;
}

export function expected(name: string): string {
  return readFileSync(join(repository, 'tests/fixtures/expected', `${name}.txt`), 'utf8');
}

/** NODE_V8_COVERAGE stays inherited, so that the spawned processes count towards coverage. */
export function environment(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const name of ['NO_COLOR', 'FORCE_COLOR', 'NODE_OPTIONS', 'NODE_DISABLE_COLORS']) {
    delete env[name];
  }
  return { ...env, ...overrides };
}

export interface Result {
  status: number | null;
  stdout: string;
  stderr: string;
}

export function tscca(args: string[], cwd: string, env: Record<string, string> = {}): Result {
  const { status, stdout, stderr } = spawnSync(process.execPath, [bin, ...args], {
    cwd,
    env: environment(env),
    encoding: 'utf8',
  });
  assert.doesNotMatch(stderr, /^\s+at /m, 'a stack trace was shown');
  return { status, stdout, stderr };
}

/** A directory with the given files that is removed after the test. */
export function temporaryDirectory(t: TestContext, files: Record<string, string> = {}): string {
  const directory = mkdtempSync(join(tmpdir(), 'tscca-e2e-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    const path = join(directory, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
  return directory;
}

export function recordingIo(cwd: string, overrides: Partial<Io> = {}) {
  const written = { stdout: '', stderr: '' };
  const io: Io = {
    cwd,
    stdout: (text) => {
      written.stdout += text;
    },
    stderr: (text) => {
      written.stderr += text;
    },
    colour: false,
    progress: false,
    ...overrides,
  };
  return { io, written };
}

export function write(directory: string, files: Record<string, string>): void {
  for (const [name, content] of Object.entries(files)) {
    const path = join(directory, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
}

/** The number that --debug prints for a statistic. */
export function statistic(stdout: string, name: string): number {
  const match = new RegExp(`^ +${name}: (\\d+)$`, 'm').exec(stdout);
  assert.ok(match, `no "${name}" statistic`);
  return Number(match[1]);
}

const ORDER = `interface Item {
  price: number;
  quantity: number;
  active: boolean;
}

export class Checkout {
  total(items: Item[], coupon: number, member: boolean): number {
    let total = 0;
    for (const item of items) {
      if (item.active) {
        if (member && item.quantity > 10) {
          total += item.price * item.quantity * 0.9;
        } else if (coupon > 0) {
          total += item.price * item.quantity - coupon;
        } else {
          total += item.price * item.quantity;
        }
      }
    }
    return total;
  }
}
`;

/** The example of the README, where `total` spans the lines 8 to 22 and scores 1.386. */
export const order = {
  before: ORDER,
  /** One more level of nesting and three more lines: the score becomes 1.792. */
  after: ORDER.replace(
    '        } else {\n',
    '        } else {\n          if (item.price > 100) {\n            total -= 1;\n          }\n',
  ),
};

// Python is the only way to a pseudo terminal that needs no package.
const PTY_DRIVER = `
import json, os, pty, select, signal, sys

steps = json.loads(sys.argv[1])
pid, terminal = pty.fork()
if pid == 0:
    os.execv(sys.argv[2], sys.argv[2:])
output = b''

def read():
    global output
    if not select.select([terminal], [], [], 30)[0]:
        os.kill(pid, signal.SIGKILL)
        return False
    try:
        chunk = os.read(terminal, 4096)
    except OSError:
        return False
    output += chunk
    return bool(chunk)

position = 0
for awaited, answer in steps:
    awaited = awaited.encode()
    while output.find(awaited, position) < 0:
        if not read():
            sys.stdout.buffer.write(output)
            sys.exit('never printed: ' + awaited.decode())
    position = output.find(awaited, position) + len(awaited)
    os.write(terminal, answer.encode())
while read():
    pass
status = os.waitpid(pid, 0)[1]
sys.stdout.buffer.write(output)
sys.exit(os.waitstatus_to_exitcode(status))
`;

export const withoutPseudoTerminal =
  spawnSync('python3', ['-I', '-c', 'import os, pty; os.waitstatus_to_exitcode']).status === 0
    ? false
    : 'needs python3 3.9 or later with the pty module';

/** Types each answer once its text has appeared; the output holds what the terminal received. */
export function tsccaOnTerminal(
  args: string[],
  cwd: string,
  steps: [awaited: string, answer: string][] = [],
  env: Record<string, string> = {},
) {
  const { status, stdout, stderr } = spawnSync(
    'python3',
    ['-I', '-c', PTY_DRIVER, JSON.stringify(steps), process.execPath, bin, ...args],
    { cwd, env: environment({ TERM: 'xterm', ...env }), encoding: 'utf8' },
  );
  assert.equal(stderr, '');
  return { status, output: stdout.replaceAll('\r\n', '\n') };
}
