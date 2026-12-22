import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { describe, it, type TestContext } from 'node:test';

import { clearCache, NO_CACHE, openCache } from '../../src/cache.ts';
import { methods, tempDir } from '../support/unit.ts';

const asRoot = process.getuid?.() === 0;
const CODE = 'class A { f(x) { if (x) return 1; } }\nfunction g() {}';
const NAME = `${'0'.repeat(32)}.cache`;
const ENTRY = `ab/${NAME}`;

function source(directory: string, displayPath = 'src/a.ts') {
  return { path: join(directory, 'src/a.ts'), displayPath };
}

function files(directory: string): string[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' }).toSorted();
}

/** A cache with one entry for CODE, and the path of that entry. */
function filled(t: TestContext) {
  const directory = tempDir(t);
  const cache = openCache(directory, '1');
  cache.set(source(directory), CODE, methods(CODE));
  const name = files(directory).find((file) => file.endsWith('.cache')) ?? '';
  return { directory, cache, entry: join(directory, name) };
}

/** Restores the mode before the hook that removes the temporary directory runs. */
function restricted(path: string, mode: number, action: () => void): void {
  chmodSync(path, mode);
  try {
    action();
  } finally {
    chmodSync(path, 0o755);
  }
}

describe('openCache', () => {
  it('returns what was stored, with the display path of this run', (t) => {
    const { directory, cache } = filled(t);
    assert.deepEqual(cache.get(source(directory), CODE), methods(CODE));
    assert.deepEqual(cache.get(source(directory, '../a.ts'), CODE), methods(CODE, '../a.ts'));
    assert.equal(cache.failure, undefined);
  });

  it('does not store the display path and leaves no temporary file', (t) => {
    const { directory, entry } = filled(t);
    assert.doesNotMatch(readFileSync(entry, 'utf8'), /src\/a\.ts/);
    assert.equal(files(directory).filter((file) => file.endsWith('.tmp')).length, 0);
  });

  it('misses for changed content, another version, another file and no entry', (t) => {
    const { directory, cache } = filled(t);
    assert.equal(cache.get(source(directory), `${CODE} `), undefined);
    assert.equal(openCache(directory, '2').get(source(directory), CODE), undefined);
    const other = { path: join(directory, 'src/b.ts'), displayPath: 'src/a.ts' };
    assert.equal(cache.get(other, CODE), undefined);
    assert.equal(openCache(tempDir(t), '1').get(source(directory), CODE), undefined);
  });

  type Json = Record<string, unknown>;
  const method = (change: Json) => (entry: Json) => ({
    ...entry,
    methods: [{ ...(entry.methods as Json[])[0], ...change }],
  });
  const damaged: [name: string, damage: (entry: Json) => unknown][] = [
    ['null as its content', () => null],
    ['an array as its content', () => []],
    ['another format', (entry) => ({ ...entry, format: 0 })],
    ['methods that are no array', (entry) => ({ ...entry, methods: {} })],
    ['a method that is no object', (entry) => ({ ...entry, methods: [1] })],
    ['no scope', method({ scope: null })],
    ['an unknown scope', method({ scope: { kind: 'file' } })],
    ['a class without a name', method({ scope: { kind: 'class' } })],
    ['no method name', method({ method: 1 })],
    ['no line', method({ line: '1' })],
    ['no end line', method({ endLine: null })],
    ['no counts', method({ counts: null })],
    ['incomplete counts', method({ counts: { lineCount: 1 } })],
    ['incomplete Halstead values', method({ halstead: {} })],
    ['no cyclomatic complexity', method({ cyclomatic: 1 })],
    ['a complexity that is no number', method({ cyclomatic: { riskLevel: 'low' } })],
    ['an unknown risk level', method({ understandability: { complexity: 1, riskLevel: 'x' } })],
  ];
  for (const [name, damage] of damaged) {
    it(`misses for an entry with ${name}`, (t) => {
      const { directory, cache, entry } = filled(t);
      const stored = JSON.parse(readFileSync(entry, 'utf8')) as Json;
      writeFileSync(entry, JSON.stringify(damage(stored)));
      assert.equal(cache.get(source(directory), CODE), undefined);
    });
  }

  for (const content of ['', '{"format":1', '\x00']) {
    it(`misses for the content ${JSON.stringify(content)} and replaces it`, (t) => {
      const { directory, cache, entry } = filled(t);
      writeFileSync(entry, content);
      assert.equal(cache.get(source(directory), CODE), undefined);
      cache.set(source(directory), CODE, methods(CODE));
      assert.deepEqual(cache.get(source(directory), CODE), methods(CODE));
    });
  }

  it('records the first failure and stops writing, without throwing', (t) => {
    const directory = tempDir(t, { blocked: '' });
    const cache = openCache(join(directory, 'blocked'), '1');
    cache.set(source(directory), CODE, []);
    const { failure } = cache;
    assert.match(failure ?? '', /a part of the path is a file|a file is in the way/);
    cache.set({ path: '/other', displayPath: 'o' }, CODE, []);
    assert.equal(cache.failure, failure);
    assert.equal(cache.get(source(directory), CODE), undefined);
  });

  it('records a failure for an unwritable directory', { skip: asRoot }, (t) => {
    const directory = tempDir(t);
    const cache = openCache(directory, '1');
    restricted(directory, 0o500, () => cache.set(source(directory), CODE, []));
    assert.equal(cache.failure, 'permission denied');
  });

  it('does nothing when disabled', () => {
    NO_CACHE.set(source('/p'), CODE, []);
    assert.equal(NO_CACHE.get(source('/p'), CODE), undefined);
    assert.equal(NO_CACHE.failure, undefined);
  });
});

describe('clearCache', () => {
  it('removes entries, temporary files and the emptied directories', (t) => {
    const directory = tempDir(t, { [`c/${ENTRY}`]: '', [`c/${ENTRY}.123.tmp`]: '' });
    assert.equal(clearCache(join(directory, 'c')), true);
    assert.equal(existsSync(join(directory, 'c')), false);
  });

  it('is fine without a cache directory', (t) => {
    const directory = tempDir(t, { plain: 'keep' });
    assert.equal(clearCache(join(directory, 'none')), true);
    assert.equal(clearCache(join(directory, 'plain')), true);
    assert.equal(readFileSync(join(directory, 'plain'), 'utf8'), 'keep');
  });

  it('never deletes files that the cache does not write', (t) => {
    const foreign = [
      'package.json',
      'ab/notes.txt',
      `ab/${NAME.slice(1)}`,
      `${ENTRY}.bak`,
      `src/${NAME}`,
      NAME,
      `ab/cd/${NAME}`,
    ];
    const own = `ab/${'1'.repeat(32)}.cache`;
    const names = [...foreign, own];
    const directory = tempDir(t, Object.fromEntries(names.map((name) => [name, ''])));
    assert.equal(clearCache(directory), true);
    assert.deepEqual(
      names.filter((name) => existsSync(join(directory, name))),
      foreign,
    );
  });

  it('does not follow a symbolic link as the cache directory', (t) => {
    const directory = tempDir(t, { [`real/${ENTRY}`]: '' });
    symlinkSync(join(directory, 'real'), join(directory, 'link'));
    assert.equal(clearCache(join(directory, 'link')), false);
    assert.ok(existsSync(join(directory, 'real', ENTRY)));
  });

  it('does not follow symbolic links inside the cache', (t) => {
    const directory = tempDir(t, { [`outside/${NAME}`]: '', 'c/cd/keep': '' });
    symlinkSync(join(directory, 'outside'), join(directory, 'c/ab'));
    symlinkSync(join(directory, 'outside', NAME), join(directory, 'c/cd', NAME));
    assert.equal(clearCache(join(directory, 'c')), true);
    assert.ok(existsSync(join(directory, 'outside', NAME)));
    assert.deepEqual(files(join(directory, 'c/cd')), [NAME, 'keep']);
  });

  it('reports entries that it cannot delete', { skip: asRoot }, (t) => {
    const directory = tempDir(t, { [ENTRY]: '' });
    restricted(join(directory, 'ab'), 0o500, () => assert.equal(clearCache(directory), false));
  });

  it('reports a directory that it cannot read', { skip: asRoot }, (t) => {
    const directory = tempDir(t, { [ENTRY]: '' });
    restricted(join(directory, 'ab'), 0o000, () => assert.equal(clearCache(directory), false));
  });
});
