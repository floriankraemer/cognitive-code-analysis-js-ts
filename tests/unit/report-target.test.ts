import assert from 'node:assert/strict';
import { chmodSync, lstatSync, readdirSync, readFileSync, statSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import type { CognitiveReporter } from '../../src/report/report.ts';
import { CHURN_REPORTERS, COGNITIVE_REPORTERS, selectReporter } from '../../src/report/select.ts';
import { assertReportTarget, writeReport } from '../../src/report/write.ts';
import { UserError } from '../../src/types.ts';
import { context } from '../support/report.ts';
import { scored, tempDir } from '../support/unit.ts';

const userError = (message: string | RegExp) => (error: unknown) => {
  assert.ok(error instanceof UserError, String(error));
  if (typeof message === 'string') {
    assert.equal(error.message, message);
  } else {
    assert.match(error.message, message);
  }
  return true;
};
const unprivileged = process.getuid?.() === 0 ? 'root may write anywhere' : false;
const devices = process.platform === 'win32' ? 'needs /dev/null and links' : false;

describe('assertReportTarget', () => {
  it('accepts a new and an existing file', (t) => {
    const directory = tempDir(t, { old: '' });
    assertReportTarget(join(directory, 'new'));
    assertReportTarget(join(directory, 'old'));
  });

  const cases: [what: string, target: string, reason: (directory: string) => string][] = [
    ['a directory', 'dir', () => 'it is a directory'],
    ['a missing directory', 'none/x', (d) => `${join(d, 'none')} does not exist`],
    ['a file as directory', 'file/x', (d) => `${join(d, 'file')} is not a directory`],
    ['a file further up', 'file/sub/x', (d) => `${join(d, 'file/sub')} does not exist`],
  ];
  for (const [what, target, reason] of cases) {
    it(`rejects ${what}`, (t) => {
      const directory = tempDir(t, { file: '', 'dir/keep': '' });
      const file = join(directory, target);
      assert.throws(
        () => assertReportTarget(file),
        userError(`Cannot write report file ${file}: ${reason(directory)}`),
      );
    });
  }

  it('rejects an unwritable directory', { skip: unprivileged }, (t) => {
    const directory = tempDir(t);
    const file = join(directory, 'x');
    chmodSync(directory, 0o500);
    try {
      assert.throws(
        () => assertReportTarget(file),
        userError(`Cannot write report file ${file}: permission denied`),
      );
    } finally {
      chmodSync(directory, 0o700);
    }
  });

  it('reports a link that leads to itself', { skip: devices }, (t) => {
    const file = join(tempDir(t), 'loop');
    symlinkSync(file, file);
    assert.throws(() => assertReportTarget(file), userError(/^Cannot write report file .*ELOOP/));
  });

  it('accepts a device', { skip: devices }, () => assertReportTarget('/dev/null'));
});

describe('writeReport', () => {
  const content: CognitiveReporter = () => 'new';
  const write = (file: string, reporter = content) =>
    writeReport(file, reporter, [scored()], context());

  it('gives the reporter the items and the context, and replaces the file', async (t) => {
    const directory = tempDir(t, { report: 'old' });
    const file = join(directory, 'report');
    await write(file, async (items, { version }) => `${items.length} ${version}`);
    assert.equal(readFileSync(file, 'utf8'), '1 1.2.3');
    assert.deepEqual(readdirSync(directory), ['report']);
  });

  it('leaves the old file alone when the reporter fails', async (t) => {
    const directory = tempDir(t, { report: 'old' });
    const file = join(directory, 'report');
    await assert.rejects(
      write(file, () => Promise.reject(new Error('boom'))),
      /^Error: boom$/,
    );
    assert.equal(readFileSync(file, 'utf8'), 'old');
    assert.deepEqual(readdirSync(directory), ['report']);
  });

  it('explains a target that cannot be written after all', async (t) => {
    const directory = tempDir(t, { 'report/keep': '' });
    const file = join(directory, 'report');
    await assert.rejects(
      write(file),
      userError(`Cannot write report file ${file}: it is a directory, not a file`),
    );
    assert.deepEqual(readdirSync(directory), ['report']);
  });

  it('writes through a link and keeps the link', { skip: devices }, async (t) => {
    const directory = tempDir(t, { 'real/report': 'old' });
    const link = join(directory, 'link');
    symlinkSync(join(directory, 'real/report'), link);
    await write(link);
    assert.ok(lstatSync(link).isSymbolicLink());
    assert.equal(readFileSync(join(directory, 'real/report'), 'utf8'), 'new');
    assert.deepEqual(readdirSync(join(directory, 'real')), ['report']);
  });

  it('writes to a device instead of replacing it', { skip: devices }, async (t) => {
    const directory = tempDir(t);
    const link = join(directory, 'null');
    symlinkSync('/dev/null', link);
    await write(link);
    assert.ok(lstatSync(link).isSymbolicLink());
    assert.ok(statSync(link).isCharacterDevice());
    assert.deepEqual(readdirSync(directory), ['null']);
  });
});

const COGNITIVE_TYPES =
  'json, csv, html, markdown, checkstyle, junit, sarif, gitlab-codequality, github-actions';

describe('selectReporter', () => {
  it('knows the report types of the README', () => {
    assert.equal([...COGNITIVE_REPORTERS.builtIn.keys()].join(', '), COGNITIVE_TYPES);
    assert.deepEqual(
      [...CHURN_REPORTERS.builtIn.keys()],
      ['json', 'csv', 'html', 'markdown', 'svg-treemap'],
    );
  });

  it('returns the built-in reporter without loading custom modules', async () => {
    const custom = { cognitive: { mine: './missing.ts' }, churn: {} };
    const reporter = await selectReporter('json', COGNITIVE_REPORTERS, custom, '/c/tscca.json');
    assert.equal(reporter, COGNITIVE_REPORTERS.builtIn.get('json'));
  });

  it('lists the built-in and custom types of the command for an unknown one', async () => {
    const custom = { cognitive: { mine: 'a.ts' }, churn: { other: 'b.ts' } };
    await assert.rejects(
      selectReporter('nope', COGNITIVE_REPORTERS, custom, '/c/tscca.json'),
      userError(`Unknown report type "nope". Available types: ${COGNITIVE_TYPES}, mine`),
    );
    await assert.rejects(
      selectReporter('constructor', CHURN_REPORTERS, { cognitive: {}, churn: {} }, undefined),
      userError(/^Unknown report type "constructor"/),
    );
  });

  it('rejects a custom type named like a built-in one, whatever type is asked for', async () => {
    const custom = { cognitive: {}, churn: { csv: 'a.ts' } };
    await assert.rejects(
      selectReporter('json', CHURN_REPORTERS, custom, '/c/tscca.json'),
      userError(
        'Invalid config: "cognitive.customReporters.churn.csv" has the name of a built-in report type.',
      ),
    );
  });
});

describe('custom reporters', () => {
  /** Loads `module` as the type `mine` of a configuration in `directory`. */
  const select = (directory: string, module = './mine.mjs') =>
    selectReporter(
      'mine',
      COGNITIVE_REPORTERS,
      { cognitive: { mine: module }, churn: {} },
      join(directory, 'tscca.json'),
    );
  const run = async (directory: string, module?: string) => {
    const reporter = await select(directory, module);
    return reporter([scored()], context());
  };

  it('runs a TypeScript module relative to the configuration', async (t) => {
    const source = [
      'export default (items: unknown[], context: { version: string }): string =>',
      '  [items.length, context.version].join();',
    ].join('\n');
    const directory = tempDir(t, { 'tools/mine.ts': source });
    assert.equal(await run(directory, './tools/mine.ts'), '1,1.2.3');
  });

  it('awaits a promised string', async (t) => {
    const directory = tempDir(t, { 'mine.mjs': 'export default async () => "later";' });
    assert.equal(await run(directory), 'later');
  });

  const unloadable: [what: string, files: Record<string, string>, message: RegExp][] = [
    ['a missing module', {}, /: cannot read the module .*mine\.mjs: no such file or directory$/],
    ['a directory', { 'mine.mjs/keep': '' }, /: the module .*mine\.mjs is not a file\.$/],
    [
      'a syntax error',
      { 'mine.mjs': 'export default (' },
      /^Custom reporter "mine" could not be loaded from .*mine\.mjs: SyntaxError: /,
    ],
    [
      'a module that throws',
      { 'mine.mjs': 'throw new Error("at import");' },
      /could not be loaded from .*mine\.mjs: at import$/,
    ],
    [
      'no default export',
      { 'mine.mjs': 'export const x = 1;' },
      /mine\.mjs has no default export that is a function\.$/,
    ],
    [
      'a default export that is no function',
      { 'mine.mjs': 'export default "x";' },
      /has no default export that is a function\.$/,
    ],
  ];
  for (const [what, files, message] of unloadable) {
    it(`reports ${what}`, async (t) => {
      await assert.rejects(select(tempDir(t, files)), userError(message));
    });
  }

  const failing: [what: string, body: string, message: string][] = [
    ['throws', 'throw new Error("boom")', 'failed: boom'],
    ['throws a named error', 'throw new TypeError("bad")', 'failed: TypeError: bad'],
    ['rejects with a string', 'return Promise.reject("no")', 'failed: no'],
    ['returns a number', 'return 1', 'must return a string or a promise of one, not number.'],
    ['returns null', 'return null', 'must return a string or a promise of one, not null.'],
    ['returns nothing', '', 'must return a string or a promise of one, not undefined.'],
  ];
  for (const [what, body, message] of failing) {
    it(`reports a reporter that ${what}`, async (t) => {
      const directory = tempDir(t, { 'mine.mjs': `export default () => { ${body} };` });
      await assert.rejects(run(directory), userError(`Custom reporter "mine" ${message}`));
    });
  }
});
