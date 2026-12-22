import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { expected, order, temporaryDirectory, tscca } from '../support/e2e.ts';

type Hits = [line: number, hits: number][];

/**
 * `total` spans the lines 8 to 22. Ten of them are executable and eight of those ran: 80.00%.
 * The lines 1 and 30 lie outside of the function and must not count.
 */
const HITS: Hits = [
  [1, 1],
  [9, 1],
  [10, 1],
  [11, 3],
  [12, 3],
  [13, 1],
  [14, 1],
  [15, 0],
  [17, 0],
  [18, 2],
  [21, 1],
  [30, 0],
];

const REPORTS = {
  lcov: (path: string, hits: Hits) =>
    `SF:${path}\n${hits.map(([line, count]) => `DA:${line},${count}\n`).join('')}end_of_record\n`,
  clover: (path: string, hits: Hits) =>
    `<?xml version="1.0"?>\n<coverage><project><file name="order.ts" path="${path}">${hits
      .map(([line, count]) => `<line num="${line}" type="stmt" count="${count}"/>`)
      .join('')}</file></project></coverage>\n`,
  cobertura: (path: string, hits: Hits) =>
    `<?xml version="1.0"?>\n<coverage><packages><package><classes><class filename="${path}"><lines>${hits
      .map(([line, count]) => `<line number="${line}" hits="${count}"/>`)
      .join('')}</lines></class></classes></package></packages></coverage>\n`,
};

const FORMATS = ['lcov', 'clover', 'cobertura'] as const;
const SOURCES = { 'src/order.ts': order.before };

describe('coverage', () => {
  for (const format of FORMATS) {
    test(`a ${format} report adds the line coverage`, (t) => {
      const directory = temporaryDirectory(t, {
        ...SOURCES,
        report: REPORTS[format]('src/order.ts', HITS),
      });

      const result = tscca(['analyse', 'src', `--coverage-${format}`, 'report'], directory);

      assert.deepEqual(result, { status: 0, stdout: expected('coverage'), stderr: '' });
    });
  }

  test('files that the report does not know are N/A and warned about', (t) => {
    const directory = temporaryDirectory(t, {
      ...SOURCES,
      'src/other.ts': 'export function other(a, b, c, d, e) {}\n',
      'lcov.info': REPORTS.lcov('src/order.ts', HITS),
    });

    const { status, stdout, stderr } = tscca(
      ['analyse', 'src', '--coverage-lcov', 'lcov.info'],
      directory,
    );

    assert.equal(status, 0);
    assert.equal(stderr, 'Coverage report lcov.info matched 1 of 2 analysed files.\n');
    assert.match(stdout, /│ other .+│ N\/A +│/);
    assert.match(stdout, /│ total .+│ 80\.00% +│/);
  });

  test('a report that matches no file leaves the column out', (t) => {
    const directory = temporaryDirectory(t, {
      ...SOURCES,
      'lcov.info': REPORTS.lcov('lib/unrelated.ts', HITS),
    });

    const { status, stdout, stderr } = tscca(
      ['analyse', 'src', '--coverage-lcov', 'lcov.info'],
      directory,
    );

    assert.equal(status, 0);
    assert.equal(stderr, 'Coverage report lcov.info does not match the analysed file.\n');
    assert.match(stdout, /│ total /);
    assert.doesNotMatch(stdout, /Coverage/);
  });

  const invalid = [
    {
      title: 'two formats at once',
      args: ['--coverage-lcov', 'lcov.info', '--coverage-clover', 'lcov.info'],
      message: /^Only one coverage format can be specified at a time\.\n$/,
    },
    {
      title: 'a missing report',
      args: ['--coverage-lcov', 'none.info'],
      message: /^Coverage file not found: .+none\.info\n$/,
    },
    {
      title: 'an LCOV report given as Clover',
      args: ['--coverage-clover', 'lcov.info'],
      message: /^Invalid coverage file .+lcov\.info: .+\n$/,
    },
    {
      title: 'a Clover report given as Cobertura',
      args: ['--coverage-cobertura', 'clover.xml'],
      message: /^Invalid coverage file .+clover\.xml: not a Cobertura report\n$/,
    },
    {
      title: 'a Clover report given as LCOV',
      args: ['--coverage-lcov', 'clover.xml'],
      message: /^Invalid coverage file .+clover\.xml: no LCOV records found\n$/,
    },
  ];
  for (const { title, args, message } of invalid) {
    test(`${title} fails before anything is printed`, (t) => {
      const directory = temporaryDirectory(t, {
        ...SOURCES,
        'lcov.info': REPORTS.lcov('src/order.ts', HITS),
        'clover.xml': REPORTS.clover('src/order.ts', HITS),
      });

      const { status, stdout, stderr } = tscca(['analyse', 'src', ...args], directory);

      assert.deepEqual({ status, stdout }, { status: 1, stdout: '' });
      assert.match(stderr, message);
    });
  }
});
