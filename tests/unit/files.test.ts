import assert from 'node:assert/strict';
import { symlinkSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, it, type TestContext } from 'node:test';

import { displayPath, findSourceFiles } from '../../src/files.ts';
import { UserError } from '../../src/types.ts';
import { tempDir } from '../support/unit.ts';

function project(t: TestContext, names: string[]): string {
  return tempDir(t, Object.fromEntries(names.map((name) => [name, ''])));
}

function found(cwd: string, paths: string[], exclude: RegExp[] = []): string[] {
  return findSourceFiles(paths, exclude, cwd).map((file) => relative(cwd, file));
}

describe('findSourceFiles', () => {
  it('finds every supported extension, sorted, and skips the rest', (t) => {
    const sources = ['a.js', 'b.jsx', 'c.mjs', 'd.cjs', 'e.ts', 'f.tsx', 'g.mts', 'sub/h.cts'];
    const cwd = project(t, [...sources, 'x.json', 'y.md', 'z.jsonc', 'w.mtsx']);
    assert.deepEqual(found(cwd, ['.']), sources);
  });

  it('skips declaration files, node_modules and .git', (t) => {
    const cwd = project(t, [
      'a.ts',
      'a.d.ts',
      'b.d.mts',
      'c.d.cts',
      'node_modules/x.js',
      'sub/node_modules/y.js',
      '.git/z.js',
    ]);
    assert.deepEqual(found(cwd, ['.']), ['a.ts']);
  });

  it('matches exclude patterns against the displayed path', (t) => {
    const cwd = project(t, ['src/a.ts', 'src/a.test.ts', 'dist/b.js']);
    assert.deepEqual(found(cwd, ['.'], [/\.test\.ts$/, /^dist\//]), ['src/a.ts']);
  });

  it('accepts single files and lists each file once', (t) => {
    const cwd = project(t, ['src/a.ts', 'src/b.ts']);
    const paths = ['src/b.ts', 'src', join(cwd, 'src/a.ts')];
    assert.deepEqual(found(cwd, paths), ['src/a.ts', 'src/b.ts']);
  });

  it('follows links to files, but not to directories or nowhere', (t) => {
    const cwd = project(t, ['real/a.ts', 'src/b.ts']);
    symlinkSync(join(cwd, 'real/a.ts'), join(cwd, 'src/link.ts'));
    symlinkSync(join(cwd, 'src'), join(cwd, 'src/cycle.ts'));
    symlinkSync(join(cwd, 'missing'), join(cwd, 'src/broken.ts'));
    assert.deepEqual(found(cwd, ['src']), ['src/b.ts', 'src/link.ts']);
  });

  const errors: [path: string, message: RegExp][] = [
    ['nope', /Path does not exist: nope/],
    ['a.md', /Unsupported file type: a\.md/],
  ];
  for (const [path, message] of errors) {
    it(`rejects ${path}`, (t) => {
      const cwd = project(t, ['a.md']);
      assert.throws(
        () => findSourceFiles([path], [], cwd),
        (error: Error) => error instanceof UserError && message.test(error.message),
      );
    });
  }
});

describe('displayPath', () => {
  const cwd = resolve('/work/project');
  const cases: [file: string, expected: string][] = [
    ['/work/project/src/a.ts', 'src/a.ts'],
    ['src/a.ts', 'src/a.ts'],
    ['/work/project/..a.ts', '..a.ts'],
    ['/work/other/a.ts', '/work/other/a.ts'],
    ['/work', '/work'],
  ];
  for (const [file, expected] of cases) {
    it(`shows ${file} as ${expected}`, () => assert.equal(displayPath(file, cwd), expected));
  }
});
