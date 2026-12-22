import { execFile, spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { promisify } from 'node:util';
import { UserError } from '../types.ts';
import { errorMessage, hasCode } from '../util.ts';

const run = promisify(execFile);

export interface ChangeCounts {
  /** Non-merge commits per file, keyed as the files were passed; 0 for untracked files. */
  changes: Map<string, number>;
  /** Roots of shallow clones, whose counts are incomplete. */
  shallowRepositories: string[];
}

interface Repository {
  root: string;
  shallow: boolean;
  /** Paths as git prints them, mapped to the files as passed, of which links can make several. */
  files: Map<string, string[]>;
}

/** `files` are absolute paths. */
export async function countChanges(files: string[], since: string): Promise<ChangeCounts> {
  const age = sinceArgument(since);
  const repositories = await groupByRepository(files);
  const changes = new Map(files.map((file) => [file, 0]));
  for (const repository of repositories) {
    await addChanges(repository, age, changes);
  }
  const shallow = repositories.filter((repository) => repository.shallow);
  return { changes, shallowRepositories: shallow.map((repository) => repository.root) };
}

const DATE_WORDS =
  /^(now|today|yesterday|noon|midnight|tea|never|ago|last|am|pm|utc|gmt|t|z|st|nd|rd|th|one|two|three|four|five|six|seven|eight|nine|ten|(second|sec|minute|min|hour|day|week|fortnight|month|year)s?|jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t|tember)?|oct(ober)?|nov(ember)?|dec(ember)?|(mon|tues?|wed(nes)?|thu(rs)?|fri|satur|sat|sun)(day)?)$/i;

/**
 * Git accepts any text as a date and reads unknown words as "now", which would report no changes
 * at all, so only words that git knows pass. A plain day is turned into a timestamp: git alone
 * would take the current time of day, and misreads days before 1971 or after 2099.
 */
function sinceArgument(since: string): string {
  const day = /^\d{4}-\d\d-\d\d$/.test(since);
  if (day && isCalendarDay(since)) {
    const midnight = new Date(`${since}T00:00:00`).getTime() / 1000;
    return `--max-age=${Math.max(0, midnight)}`;
  }
  const words = since.match(/[a-z]+/gi) ?? [];
  const known = words.every((word) => DATE_WORDS.test(word));
  // Git takes a bare number such as "2020" for that year, but with the month and day of today.
  const bare = /^\d+$/.test(since);
  if (day || bare || !known || !/[a-z\d]/i.test(since)) {
    throw new UserError(
      `Invalid date "${since}": use YYYY-MM-DD or a phrase such as "2 weeks ago".`,
    );
  }
  return `--since=${since}`;
}

function isCalendarDay(day: string): boolean {
  const time = Date.parse(`${day}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day);
}

async function groupByRepository(files: string[]): Promise<Repository[]> {
  const byDirectory = new Map<string, Repository>();
  const byRoot = new Map<string, Repository>();
  for (const file of files) {
    // git -C follows directory links, so the path below the root has to be resolved as well.
    const directory = realpathSync(dirname(file));
    let repository = byDirectory.get(directory);
    if (!repository) {
      const found = await findRepository(directory);
      repository = byRoot.get(found.root) ?? found;
      byRoot.set(found.root, repository);
      byDirectory.set(directory, repository);
    }
    const path = relative(repository.root, join(directory, basename(file)));
    const key = path.replaceAll(sep, '/');
    repository.files.set(key, [...(repository.files.get(key) ?? []), file]);
  }
  return [...byRoot.values()];
}

async function findRepository(directory: string): Promise<Repository> {
  const args = ['-C', directory, 'rev-parse', '--show-toplevel', '--is-shallow-repository'];
  try {
    const { stdout } = await run('git', args, { env: gitEnvironment() });
    const lines = stdout.trimEnd().split('\n');
    const shallow = lines.pop() === 'true';
    return { root: realpathSync(lines.join('\n')), shallow, files: new Map() };
  } catch (error) {
    throw gitError(directory, error);
  }
}

async function addChanges(
  repository: Repository,
  age: string,
  changes: Map<string, number>,
): Promise<void> {
  if (!(await hasCommits(repository.root))) {
    return;
  }
  // The options override user settings that would change which names are printed.
  const args = [
    ...['-C', repository.root, 'log', '--no-merges', age, '--format=', '--name-only'],
    ...['-z', '--root', '--no-renames', '--no-relative', '--no-show-signature', 'HEAD', '--'],
  ];
  await eachRecord(repository.root, args, (path) => {
    for (const file of repository.files.get(path) ?? []) {
      changes.set(file, (changes.get(file) ?? 0) + 1);
    }
  });
}

async function hasCommits(root: string): Promise<boolean> {
  try {
    await run('git', ['-C', root, 'rev-parse', '--verify', '--quiet', 'HEAD'], {
      env: gitEnvironment(),
    });
    return true;
  } catch {
    return false;
  }
}

/** Streams NUL separated output, which can be larger than any buffer for a long history. */
function eachRecord(
  directory: string,
  args: string[],
  handle: (record: string) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const git = spawn('git', args, { env: gitEnvironment(), stdio: ['ignore', 'pipe', 'pipe'] });
    let rest = '';
    let stderr = '';
    git.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      const records = (rest + chunk).split('\0');
      rest = records.pop() ?? '';
      records.forEach(handle);
    });
    git.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr += chunk;
    });
    git.on('error', (error) => reject(gitError(directory, error)));
    git.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(gitError(directory, { stderr }));
    });
  });
}

/** Without the variables that git hooks set, the repository of each file is found from its path. */
function gitEnvironment(): NodeJS.ProcessEnv {
  const { GIT_DIR, GIT_WORK_TREE, GIT_COMMON_DIR, ...environment } = process.env;
  return { ...environment, LC_ALL: 'C' };
}

function gitError(directory: string, error: unknown): UserError {
  if (hasCode(error, 'ENOENT')) {
    return new UserError('Git is not installed; the churn command needs it.');
  }
  const reason =
    error instanceof Object && 'stderr' in error ? String(error.stderr) : errorMessage(error);
  if (reason.includes('not a git repository')) {
    return new UserError(`Not a git repository: ${directory}`);
  }
  return new UserError(`Git failed in ${directory}: ${reason.trim()}`);
}
