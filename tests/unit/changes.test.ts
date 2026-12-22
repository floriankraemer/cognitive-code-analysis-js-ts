import assert from 'node:assert/strict';
import { realpathSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, type TestContext, test } from 'node:test';
import { countChanges } from '../../src/churn/changes.ts';
import {
  commit,
  GIT_ISOLATION,
  git,
  temporaryDirectory,
  temporaryRepository,
  write,
} from '../support/e2e.ts';

// The code under test runs git with the environment of this process.
Object.assign(process.env, GIT_ISOLATION, { TZ: 'UTC' });

const SINCE = '2000-01-01';

/** The counts of the files, named relative to the directory. */
async function changes(directory: string, names: string[], since = SINCE): Promise<number[]> {
  const files = names.map((name) => join(directory, name));
  const counted = await countChanges(files, since);
  return files.map((file) => counted.changes.get(file) ?? Number.NaN);
}

/** `a.ts` has two commits, `src/b.ts` one. */
function history(t: TestContext): string {
  const directory = temporaryRepository(t, { 'a.ts': '1', 'src/b.ts': '1' });
  commit(directory, { 'a.ts': '2' });
  return directory;
}

/** Sets variables of this process for one test. */
function setEnvironment(t: TestContext, variables: Record<string, string>): void {
  for (const [name, value] of Object.entries(variables)) {
    const before = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (before === undefined) {
        delete process.env[name];
        return;
      }
      process.env[name] = before;
    });
  }
}

describe('counting changes', () => {
  test('counts the commits of each file', async (t) => {
    assert.deepEqual(await changes(history(t), ['a.ts', 'src/b.ts']), [2, 1]);
  });

  test('untracked files and files that do not exist in any commit count 0', async (t) => {
    const directory = history(t);
    write(directory, { 'new.ts': '1', 'new/deeper.ts': '1' });

    assert.deepEqual(await changes(directory, ['new.ts', 'new/deeper.ts']), [0, 0]);
  });

  test('uncommitted changes do not count', async (t) => {
    const directory = history(t);
    write(directory, { 'a.ts': 'uncommitted' });

    assert.deepEqual(await changes(directory, ['a.ts']), [2]);
  });

  test('a repository without commits counts 0', async (t) => {
    const directory = temporaryDirectory(t, { 'a.ts': '1' });
    git(directory, ['init', '--quiet']);

    assert.deepEqual(await changes(directory, ['a.ts']), [0]);
  });

  test('a renamed file starts again at its new name', async (t) => {
    const directory = history(t);
    git(directory, ['mv', 'a.ts', 'renamed.ts']);
    commit(directory, {});

    assert.deepEqual(await changes(directory, ['renamed.ts']), [1]);
  });

  test('merge commits are not counted', async (t) => {
    const directory = temporaryRepository(t, { 'a.ts': '1', 'b.ts': '1' });
    git(directory, ['switch', '--quiet', '--create', 'side']);
    commit(directory, { 'a.ts': '2' });
    git(directory, ['switch', '--quiet', 'main']);
    commit(directory, { 'b.ts': '2' });
    git(directory, ['merge', '--quiet', '--no-ff', 'side']);

    assert.deepEqual(await changes(directory, ['a.ts', 'b.ts']), [2, 2]);
  });

  const names = [
    'with space.ts',
    "single'quote.ts",
    'double"quote.ts',
    'ümlaut-é.ts',
    'new\nline.ts',
    'tab\there.ts',
    'back\\slash.ts',
    '-dash.ts',
    'dir with space/ñ.ts',
  ];
  for (const name of names) {
    test(`a file named ${JSON.stringify(name)} is found`, async (t) => {
      const directory = temporaryRepository(t, { [name]: '1', 'other.ts': '1' });
      commit(directory, { [name]: '2' });
      commit(directory, { [name]: '3' });

      assert.deepEqual(await changes(directory, [name, 'other.ts']), [3, 1]);
    });
  }

  test('user settings of the repository do not change the counts', async (t) => {
    const directory = history(t);
    const settings = {
      'log.showSignature': 'true',
      'core.quotePath': 'true',
      'diff.renames': 'copies',
      'diff.relative': 'true',
      'color.ui': 'always',
      'log.showRoot': 'false',
    };
    for (const [name, value] of Object.entries(settings)) {
      git(directory, ['config', name, value]);
    }

    assert.deepEqual(await changes(directory, ['a.ts', 'src/b.ts']), [2, 1]);
  });

  test('GIT_DIR and GIT_WORK_TREE of a hook are ignored', async (t) => {
    const directory = history(t);
    const other = temporaryRepository(t, { 'a.ts': '1' });
    setEnvironment(t, { GIT_DIR: join(other, '.git'), GIT_WORK_TREE: other });

    assert.deepEqual(await changes(directory, ['a.ts', 'src/b.ts']), [2, 1]);
  });
});

describe('repositories', () => {
  test('files of two repositories are counted in their own', async (t) => {
    const first = history(t);
    const second = temporaryRepository(t, { 'a.ts': '1' });
    const files = [join(first, 'a.ts'), join(second, 'a.ts')];

    const { changes: counted } = await countChanges(files, SINCE);

    assert.deepEqual([...counted.values()], [2, 1]);
  });

  test('a nested repository has its own history', async (t) => {
    const directory = history(t);
    write(directory, { 'nested/c.ts': '1' });
    git(join(directory, 'nested'), ['init', '--quiet']);
    commit(join(directory, 'nested'), {});
    commit(join(directory, 'nested'), { 'c.ts': '2' });

    assert.deepEqual(await changes(directory, ['a.ts', 'nested/c.ts']), [2, 2]);
  });

  test('a file of a submodule is counted in the submodule', async (t) => {
    const library = temporaryRepository(t, { 'lib.ts': '1' });
    commit(library, { 'lib.ts': '2' });
    const directory = history(t);
    const allow = ['-c', 'protocol.file.allow=always'];
    git(directory, [...allow, 'submodule', '--quiet', 'add', library, 'library']);
    commit(directory, {});

    assert.deepEqual(await changes(directory, ['library/lib.ts', 'a.ts']), [2, 2]);
  });

  test('a file reached through a linked directory is found, also next to its real path', async (t) => {
    const directory = history(t);
    const link = join(temporaryDirectory(t), 'link');
    symlinkSync(join(directory, 'src'), link);
    const files = [join(link, 'b.ts'), join(directory, 'src/b.ts')];

    const { changes: counted } = await countChanges(files, SINCE);

    assert.deepEqual(
      [...counted],
      files.map((file) => [file, 1]),
    );
  });

  test('a shallow clone is named', async (t) => {
    const origin = history(t);
    const clone = temporaryDirectory(t);
    git(clone, ['clone', '--quiet', '--depth', '1', `file://${origin}`, '.']);

    const counted = await countChanges([join(clone, 'a.ts')], SINCE);

    assert.deepEqual(counted.shallowRepositories, [realpathSync(clone)]);
    assert.deepEqual([...counted.changes.values()], [1]);
  });

  test('a complete clone is not', async (t) => {
    const counted = await countChanges([join(history(t), 'a.ts')], SINCE);

    assert.deepEqual(counted.shallowRepositories, []);
  });

  test('a file outside of a repository is an error', async (t) => {
    const directory = temporaryDirectory(t, { 'a.ts': '1' });

    await assert.rejects(countChanges([join(directory, 'a.ts')], SINCE), {
      message: `Not a git repository: ${realpathSync(directory)}`,
    });
  });

  test('a missing git is explained', async (t) => {
    const directory = history(t);
    setEnvironment(t, { PATH: '' });

    await assert.rejects(countChanges([join(directory, 'a.ts')], SINCE), {
      message: 'Git is not installed; the churn command needs it.',
    });
  });
});

describe('since', () => {
  /** One commit in 2020 and one shortly after midnight of 2024-06-15. */
  function dated(t: TestContext): string {
    const directory = temporaryDirectory(t);
    git(directory, ['init', '--quiet']);
    commit(directory, { 'a.ts': '1' }, '2020-03-01T12:00:00Z');
    commit(directory, { 'a.ts': '2' }, '2024-06-15T00:30:00Z');
    return directory;
  }

  const dates = [
    { since: '2000-01-01', count: 2 },
    { since: '2020-03-02', count: 1 },
    { since: '2024-06-15', count: 1 },
    { since: '2024-06-16', count: 0 },
    { since: '1970-01-01', count: 2 },
    { since: '1900-01-01', count: 2 },
    { since: '2100-01-01', count: 0 },
    { since: '2999-01-01', count: 0 },
    { since: 'June 1 2021', count: 1 },
    { since: 'never', count: 2 },
    { since: '1 day ago', count: 0 },
    { since: 'yesterday', count: 0 },
  ];
  for (const { since, count } of dates) {
    test(`${since} is accepted`, async (t) => {
      assert.deepEqual(await changes(dated(t), ['a.ts'], since), [count]);
    });
  }

  const invalid = ['nonsense', 'last wendsday', '2024-13-01', '2024-02-30', '2020', '', '!!'];
  for (const since of invalid) {
    test(`${JSON.stringify(since)} is rejected`, async (t) => {
      await assert.rejects(changes(dated(t), ['a.ts'], since), {
        message: `Invalid date "${since}": use YYYY-MM-DD or a phrase such as "2 weeks ago".`,
      });
    });
  }
});
