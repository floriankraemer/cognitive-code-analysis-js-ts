import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { UserError } from '../../src/types.ts';
import { className, errorMessage, hasCode, isExpected, isObject, sha256 } from '../../src/util.ts';

const systemError = Object.assign(new Error('no'), { code: 'ENOENT', syscall: 'open' });

describe('util', () => {
  it('takes the message of errors and the text of anything else', () => {
    assert.equal(errorMessage(new Error('boom')), 'boom');
    assert.equal(errorMessage(42), '42');
  });

  it('compares the code of an error', () => {
    assert.equal(hasCode(systemError, 'ENOENT'), true);
    assert.equal(hasCode(systemError, 'EEXIST'), false);
    assert.equal(hasCode(new Error('x'), 'ENOENT'), false);
    assert.equal(hasCode({ code: 'ENOENT' }, 'ENOENT'), false);
  });

  it('expects user and system errors, but no programming errors', () => {
    assert.equal(isExpected(new UserError('x')), true);
    assert.equal(isExpected(systemError), true);
    assert.equal(isExpected(new TypeError('x')), false);
    assert.equal(isExpected('x'), false);
  });

  it('treats only non-array objects as objects', () => {
    assert.equal(isObject({}), true);
    for (const value of [null, [], 'a', 1, undefined]) {
      assert.equal(isObject(value), false);
    }
  });

  it('hashes with SHA-256', () => {
    assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('names only classes', () => {
    assert.equal(className({ kind: 'class', name: 'A' }), 'A');
    assert.equal(className({ kind: 'module' }), undefined);
  });
});
