import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { errorCode, fileErrorReason, replaceFile } from '../../src/file-system.ts';
import { tempDir } from '../support/unit.ts';

const failure = (code: string) => Object.assign(new Error(`${code}: raw`), { code });

describe('fileErrorReason', () => {
  const reasons: [code: string, reason: string][] = [
    ['ENOENT', 'no such file or directory'],
    ['EISDIR', 'it is a directory, not a file'],
    ['ENOTDIR', 'a part of the path is a file, not a directory'],
    ['EEXIST', 'a file is in the way'],
    ['EACCES', 'permission denied'],
    ['EPERM', 'permission denied'],
    ['EMFILE', 'EMFILE: raw'],
  ];
  for (const [code, reason] of reasons) {
    it(`words ${code}`, () => assert.equal(fileErrorReason(failure(code)), reason));
  }

  it('keeps the message of other errors', () => {
    assert.equal(fileErrorReason(new SyntaxError('Unexpected token')), 'Unexpected token');
    assert.equal(fileErrorReason('text'), 'text');
  });

  it('has no code for what is not a system error', () => {
    assert.equal(errorCode(new Error('x')), '');
    assert.equal(errorCode({ code: 'ENOENT' }), '');
  });
});

describe('replaceFile', () => {
  it('creates and replaces a file without leaving the temporary one', (t) => {
    const directory = tempDir(t);
    const file = join(directory, 'x');
    replaceFile(file, 'first');
    replaceFile(file, 'second');
    assert.equal(readFileSync(file, 'utf8'), 'second');
    assert.deepEqual(readdirSync(directory), ['x']);
  });

  it('removes the temporary file when the target cannot be replaced', (t) => {
    const directory = tempDir(t, { 'x/keep': '' });
    assert.throws(() => replaceFile(join(directory, 'x'), 'content'), { code: 'EISDIR' });
    assert.deepEqual(readdirSync(directory), ['x']);
  });
});
