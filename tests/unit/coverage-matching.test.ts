import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { lineFinder } from '../../src/coverage/matching.ts';
import { coverageReport, tempDir } from '../support/unit.ts';

/** Each entry has its own hit count, so the result tells which one was found. */
function find(paths: string[], file: string, cwd = '/work', roots: string[] = []) {
  const files = Object.fromEntries(paths.map((path, index) => [path, [[1, index]]]));
  return lineFinder(coverageReport(files, roots), cwd)(file)?.get(1);
}

describe('lineFinder', () => {
  const found: [name: string, paths: string[], file: string, cwd: string, entry: number][] = [
    ['a relative path', ['x.js', 'src/a.js'], 'src/a.js', '/work', 1],
    ['an absolute path', ['/work/src/a.js'], 'src/a.js', '/work', 0],
    ['an unnormalised path', ['./src/../src/a.js'], 'src/a.js', '/work', 0],
    ['relative Windows separators', ['src\\a.js'], 'src/a.js', '/work', 0],
    ['another drive letter case', ['C:\\work\\src\\a.js'], 'src/a.js', 'c:\\work', 0],
    ['a report from another machine', ['/ci/build/src/a.js'], 'src/a.js', '/work', 0],
    ['a report from a Windows machine', ['D:\\ci\\src\\a.js'], 'src/a.js', '/work', 0],
    ['an exact path before a suffix', ['/ci/src/a.js', '/work/src/a.js'], 'src/a.js', '/work', 1],
    ['the first of two equal paths', ['src/a.js', '/work/src/a.js'], 'src/a.js', '/work', 0],
  ];
  for (const [name, paths, file, cwd, entry] of found) {
    it(`finds ${name}`, () => assert.equal(find(paths, file, cwd), entry));
  }

  const missing: [name: string, paths: string[], file: string][] = [
    ['an unknown file', ['src/a.js'], 'src/b.js'],
    ['only the name in common', ['/ci/lib/a.js'], 'src/a.js'],
    ['only part of a directory name', ['/ci/mysrc/a.js'], 'src/a.js'],
    ['two entries with that suffix', ['/one/src/a.js', '/two/src/a.js'], 'src/a.js'],
  ];
  for (const [name, paths, file] of missing) {
    it(`finds nothing for ${name}`, () => assert.equal(find(paths, file), undefined));
  }

  it('resolves relative paths against the roots, absolute or relative', () => {
    assert.equal(find(['a.js'], 'lib/a.js', '/work', ['/work/lib']), 0);
    assert.equal(find(['a.js'], 'lib/a.js', '/work', ['lib']), 0);
    assert.equal(find(['a.js'], 'src/a.js', '/work', ['/ci/p/src']), 0);
  });

  it('counts one entry once although several roots give it the suffix', () => {
    assert.equal(find(['src/a.js'], 'src/a.js', '/work', ['/one', '/two']), 0);
  });

  it('does not take an entry of a file that exists here for another file', (t) => {
    const cwd = tempDir(t, { 'packages/one/src/a.js': '', 'src/a.js': '' });
    const other = join(cwd, 'packages/one/src/a.js');
    assert.equal(find([other], 'src/a.js', cwd), undefined);
    assert.equal(find([other, '/ci/src/a.js'], 'src/a.js', cwd), 1);
  });

  it('answers the same when asked again', () => {
    const finder = lineFinder(coverageReport({ 'a.js': [[1, 1]] }), '/work');
    assert.equal(finder('a.js'), finder('a.js'));
    assert.equal(finder('b.js'), finder('b.js'));
  });
});
