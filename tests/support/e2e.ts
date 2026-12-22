import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Io } from '../../src/cli.ts';

export const repository = fileURLToPath(new URL('../../', import.meta.url));
export const bin = join(repository, 'src/bin.ts');

export function project(name: string): string {
  return join(repository, 'tests/fixtures/projects', name);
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
