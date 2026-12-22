import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { parseClover } from '../../src/coverage/clover.ts';
import { parseCobertura } from '../../src/coverage/cobertura.ts';
import { applyCoverage, coverageWarning, loadCoverage } from '../../src/coverage/coverage.ts';
import { parseLcov } from '../../src/coverage/lcov.ts';
import { type CoverageReport, type ScoredMethod, UserError } from '../../src/types.ts';
import { repository } from '../support/e2e.ts';
import { coverageReport, methodAt, plainFiles, tempDir } from '../support/unit.ts';

const fixtures = join(repository, 'tests/fixtures/coverage');
const fixture = (name: string) => readFileSync(join(fixtures, name), 'utf8');

/** The statements of the coverage map that the istanbul fixtures were generated from. */
const CART = [
  [3, 3],
  [4, 3],
  [5, 0],
  [7, 3],
  [11, 0],
];
const MONEY = [[2, 1]];

describe('reports written by istanbul', () => {
  const reports: [name: string, report: () => CoverageReport, root: string][] = [
    ['Clover', () => parseClover(fixture('istanbul-clover.xml')), '/home/ci/project/'],
    ['Cobertura', () => parseCobertura(fixture('istanbul-cobertura.xml')), ''],
    ['LCOV', () => parseLcov(fixture('istanbul.lcov')), ''],
  ];
  for (const [name, report, root] of reports) {
    it(`reads the statement lines from ${name}`, () => {
      assert.deepEqual(plainFiles(report()), {
        [`${root}src/cart.ts`]: CART,
        [`${root}src/util/money.ts`]: MONEY,
      });
    });

    it(`gives each function its share from ${name}`, () => {
      const methods = [
        methodAt('src/cart.ts', 2, 8),
        methodAt('src/cart.ts', 10, 12),
        methodAt('src/util/money.ts', 1, 3),
      ];
      const covered = applyCoverage(methods, report(), '/home/ci/project');
      assert.deepEqual(
        covered.map((m) => m.coverage),
        [0.75, 0, 1],
      );
    });
  }

  it('takes the source directory of Cobertura as a root', () => {
    assert.deepEqual(parseCobertura(fixture('istanbul-cobertura.xml')).roots, ['/home/ci/project']);
  });
});

describe('LCOV written by Node', () => {
  it('gives each function its share', () => {
    const methods = [methodAt('src/cart.js', 1, 11), methodAt('src/cart.js', 13, 15)];
    const covered = applyCoverage(methods, parseLcov(fixture('node.lcov')), '/anywhere');
    assert.deepEqual(
      covered.map((m) => m.coverage),
      [10 / 11, 1 / 3],
    );
  });
});

describe('parseClover', () => {
  const project = (body: string) => `<coverage><project>${body}</project></coverage>`;

  it('falls back to the name, ignores method lines and adds up repeated lines', () => {
    const report = parseClover(
      project(
        '<file name="a.js"><line num="1" count="9" type="method"/><line num="2" count="0"/></file>' +
          '<package><file name="a.js"><line num="2" count="4" type="stmt"/></file></package>',
      ),
    );
    assert.deepEqual(plainFiles(report), { 'a.js': [[2, 4]] });
  });

  it('counts the outcomes of an OpenClover condition without a count', () => {
    const body = '<file path="/a"><line num="3" truecount="2" falsecount="1" type="cond"/></file>';
    assert.deepEqual(plainFiles(parseClover(project(body))), { '/a': [[3, 3]] });
  });

  const invalid: [name: string, xml: string, message: RegExp][] = [
    ['another root', '<report><project/></report>', /not a Clover report/],
    ['no project', '<coverage><packages/></coverage>', /not a Clover report/],
    ['a file without a name', project('<file/>'), /<file> without a name/],
    [
      'no line number',
      project('<file name="a"><line count="1"/></file>'),
      /invalid line number ""/,
    ],
    ['no counts', project('<file name="a"><line num="1"/></file>'), /invalid hit count "NaN"/],
  ];
  for (const [name, xml, message] of invalid) {
    it(`rejects ${name}`, () => assert.throws(() => parseClover(xml), message));
  }
});

describe('parseCobertura', () => {
  const classes = (body: string, sources = '') =>
    `<coverage>${sources}<packages><package><classes>${body}</classes></package></packages></coverage>`;

  it('merges the classes of one file and ignores empty sources', () => {
    const report = parseCobertura(
      classes(
        '<class filename="a.js"><lines><line number="1" hits="0"/></lines></class>' +
          '<class filename="a.js"><lines><line number="1" hits="2"/><other/></lines></class>',
        '<sources><source> </source><source>\n /src \n</source></sources>',
      ),
    );
    assert.deepEqual(plainFiles(report), { 'a.js': [[1, 2]] });
    assert.deepEqual(report.roots, ['/src']);
  });

  const negative = '<class filename="a"><lines><line number="1" hits="-1"/></lines></class>';
  const invalid: [name: string, xml: string, message: RegExp][] = [
    ['another root', '<report><packages/></report>', /not a Cobertura report/],
    ['no packages', '<coverage><project/></coverage>', /not a Cobertura report/],
    ['a class without a filename', classes('<class/>'), /<class> without a filename/],
    ['negative hits', classes(negative), /invalid hit count "-1"/],
  ];
  for (const [name, xml, message] of invalid) {
    it(`rejects ${name}`, () => assert.throws(() => parseCobertura(xml), message));
  }
});

describe('parseLcov', () => {
  it('accepts Windows line ends and checksums, and adds up repeated records', () => {
    const record = 'SF:C:\\p\\a.js\r\nDA:1,2,abc\r\nBRDA:1,0,0,-\r\nend_of_record\r\n';
    assert.deepEqual(plainFiles(parseLcov(record + record)), { 'C:\\p\\a.js': [[1, 4]] });
  });

  const invalid: [name: string, content: string, message: RegExp][] = [
    ['an empty file', '', /no LCOV records found/],
    ['another format', '<coverage/>', /no LCOV records found/],
    ['a truncated record', 'SF:a\nDA:1,1\n', /no end_of_record/],
    ['data before a file', 'DA:1,1\n', /DA record without a source file/],
    ['data after a record', 'SF:a\nend_of_record\nDA:1,1\n', /without a source file/],
    ['a bad line number', 'SF:a\nDA:x,1\n', /invalid line number "x"/],
    ['missing hits', 'SF:a\nDA:1\n', /invalid hit count ""/],
  ];
  for (const [name, content, message] of invalid) {
    it(`rejects ${name}`, () => assert.throws(() => parseLcov(content), message));
  }
});

describe('loadCoverage', () => {
  const failsWith = (action: () => unknown, message: string) =>
    assert.throws(
      action,
      (error: Error) => error instanceof UserError && error.message === message,
    );

  it('reads a report in the given format', () => {
    assert.equal(loadCoverage(join(fixtures, 'istanbul.lcov'), 'lcov').files.size, 2);
  });

  it('reports a missing file', (t) => {
    const path = join(tempDir(t), 'none.xml');
    failsWith(() => loadCoverage(path, 'clover'), `Coverage file not found: ${path}`);
  });

  it('reports content that is not of the format', (t) => {
    const path = join(tempDir(t, { 'r.xml': '<a/>' }), 'r.xml');
    const message = `Invalid coverage file ${path}: not a Cobertura report`;
    failsWith(() => loadCoverage(path, 'cobertura'), message);
  });

  it('reports an unreadable path', (t) => {
    assert.throws(
      () => loadCoverage(tempDir(t), 'lcov'),
      /Invalid coverage file .*: it is a directory, not a file$/,
    );
  });
});

describe('applyCoverage', () => {
  const report = coverageReport({
    'a.js': [
      [1, 0],
      [2, 1],
      [3, 0],
      [5, 1],
      [6, 0],
    ],
  });
  const share = (first: number, last: number, file = 'a.js'): ScoredMethod => {
    const [covered] = applyCoverage([methodAt(file, first, last)], report, '/p');
    return covered as ScoredMethod;
  };

  it('counts the first and the last line of a function and nothing around them', () => {
    assert.equal(share(2, 5).coverage, 2 / 3);
    assert.equal(share(2, 2).coverage, 1);
    assert.equal(share(3, 3).coverage, 0);
  });

  it('leaves out functions without executable lines and unknown files', () => {
    assert.equal('coverage' in share(4, 4), false);
    assert.equal('coverage' in share(1, 6, 'b.js'), false);
  });
});

describe('coverageWarning', () => {
  const report = coverageReport({ 'a.js': [[1, 1]] });
  const warning = (...files: string[]) => {
    const methods = files.map((file) => methodAt(file, 1, 1));
    return coverageWarning(methods, report, 'cov/lcov.info', '/p');
  };
  const text = (rest: string) => `Coverage report cov/lcov.info matched ${rest}.`;

  it('is silent when every analysed file is in the report', () => {
    assert.equal(warning('a.js', 'a.js'), undefined);
    assert.equal(warning(), undefined);
  });

  it('counts each file once', () => {
    assert.equal(warning('a.js', 'a.js', 'b.js'), text('1 of 2 analysed files'));
    assert.equal(warning('c.js', 'b.js'), text('none of the 2 analysed files'));
  });

  it('does not count when there is only one analysed file', () => {
    assert.equal(
      warning('b.js'),
      'Coverage report cov/lcov.info does not match the analysed file.',
    );
  });
});
