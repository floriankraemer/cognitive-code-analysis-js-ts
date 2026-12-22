import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { stripVTControlCharacters } from 'node:util';

import { calculateChurn } from '../../src/churn/churn.ts';
import { renderChurn } from '../../src/churn/console.ts';
import { churnTable } from '../../src/churn/table.ts';
import { createColors } from '../../src/console/colors.ts';
import type { ChurnMetrics, ChurnRisk, CoverageReport } from '../../src/types.ts';
import { churnEntry, classMethod } from '../support/report.ts';
import { coverageReport, scored } from '../support/unit.ts';

const changedTimes = (counts: Record<string, number>) => (file: string) => counts[file] ?? 0;
const once = () => 1;
const covered = (report: CoverageReport) => ({ report, cwd: '/work' });
const owner = ({ file, scope }: ChurnMetrics) =>
  `${file}:${scope.kind === 'class' ? scope.name : '-'}`;

describe('calculateChurn', () => {
  it('sums the scores per class and per file for the other functions', () => {
    const entries = calculateChurn(
      [
        classMethod('A', 'x', { score: 0.1 }),
        classMethod('A', 'y', { score: 0.2 }),
        classMethod('A', 'x', { score: 5, file: 'src/b.ts' }),
        scored({ method: 'f', score: 1 }),
        scored({ method: 'g', score: 1.5 }),
      ],
      changedTimes({ 'src/a.ts': 3, 'src/b.ts': 2 }),
    );
    assert.deepEqual(entries, [
      churnEntry({ file: 'src/b.ts', score: 5, timesChanged: 2, churn: 10 }),
      { file: 'src/a.ts', scope: { kind: 'module' }, score: 2.5, timesChanged: 3, churn: 7.5 },
      churnEntry({ score: 0.3, timesChanged: 3, churn: 0.9 }),
    ]);
  });

  it('orders by churn, then file, then class with the module first', () => {
    const at = (name: string, file: string, score = 1) => classMethod(name, 'm', { file, score });
    const methods = [
      at('B', 'b.ts'),
      at('B', 'a.ts'),
      at('A', 'a.ts'),
      scored({ file: 'a.ts', score: 1 }),
      at('Z', 'z.ts', 2),
    ];
    const entries = calculateChurn(methods, once);
    assert.deepEqual(entries.map(owner), ['z.ts:Z', 'a.ts:-', 'a.ts:A', 'a.ts:B', 'b.ts:B']);
  });

  it('keeps entries of unchanged files with a churn of 0', () => {
    const [entry] = calculateChurn([classMethod('A', 'm', { score: 2 })], () => 0);
    assert.deepEqual(entry, churnEntry({ timesChanged: 0, churn: 0 }));
  });

  it('is empty without functions', () => {
    assert.deepEqual(calculateChurn([], once), []);
  });

  /** A function of 100 executable lines, of which `percent` ran, changed once. */
  function riskOf(churn: number, percent: number) {
    const lines = Array.from({ length: 100 }, (_, index) => [index + 1, index < percent ? 1 : 0]);
    const method = classMethod('A', 'm', { score: churn, line: 1, endLine: 100 });
    const report = coverageReport({ 'src/a.ts': lines });
    return calculateChurn([method], once, covered(report))[0]?.risk;
  }

  const limits: [churn: number, percent: number, level: ChurnRisk][] = [
    [30.001, 49, 'critical'],
    [30, 49, 'high'],
    [30.001, 50, 'high'],
    [20.001, 69, 'high'],
    [20, 69, 'medium'],
    [20.001, 70, 'medium'],
    [31, 70, 'medium'],
    [10.001, 79, 'medium'],
    [10, 0, 'low'],
    [10.001, 80, 'low'],
    [100, 80, 'low'],
  ];
  for (const [churn, percent, level] of limits) {
    it(`rates a churn of ${churn} with ${percent}% coverage as ${level}`, () => {
      assert.equal(riskOf(churn, percent)?.level, level);
    });
  }

  it('lowers the churn by the covered share and rounds it', () => {
    // 16.633 * 0.13 = 2.16229
    assert.deepEqual(riskOf(16.633, 87), { coverage: 0.87, churn: 2.162, level: 'low' });
  });

  it('counts a line that several functions share only once', () => {
    const methods = [
      classMethod('A', 'outer', { score: 6, line: 1, endLine: 4 }),
      classMethod('A', 'inner', { score: 6, line: 3, endLine: 6 }),
    ];
    // Lines 1, 2 and 5 ran: 3 of 6, while counting lines 3 and 4 twice would give 3 of 8.
    const hits = [1, 1, 0, 0, 1, 0].map((count, index) => [index + 1, count]);
    const report = coverageReport({ 'src/a.ts': hits });
    const [entry] = calculateChurn(methods, once, covered(report));
    assert.deepEqual(entry?.risk, { coverage: 0.5, churn: 6, level: 'medium' });
  });

  const unknown: [what: string, report: CoverageReport][] = [
    ['the report does not know the file', coverageReport({ 'src/other.ts': [[1, 1]] })],
    ['the function has no executable line', coverageReport({ 'src/a.ts': [[500, 1]] })],
  ];
  for (const [what, report] of unknown) {
    it(`counts the code as not covered when ${what}`, () => {
      const method = classMethod('A', 'm', { score: 31, line: 1, endLine: 2 });
      const [entry] = calculateChurn([method], once, covered(report));
      assert.deepEqual(entry?.risk, { coverage: 0, churn: 31, level: 'critical' });
    });
  }
});

describe('churn table', () => {
  const risk = { coverage: 13 / 15, churn: 2.218, level: 'low' } as const;
  const identity = (text: string) => text;

  it('has the columns of the README, with and without coverage', () => {
    assert.deepEqual(churnTable([churnEntry()], identity), {
      headers: ['Class', 'File', 'Score', 'Churn', 'Times Changed'],
      rows: [['A', 'src/a.ts', '2', '6', '3']],
    });
    assert.deepEqual(churnTable([churnEntry({ risk })], identity), {
      headers: [
        'Class',
        'File',
        'Score',
        'Churn',
        'Risk Churn',
        'Times Changed',
        'Coverage',
        'Risk Level',
      ],
      rows: [['A', 'src/a.ts', '2', '6', '2.218', '3', '86.67%', 'LOW']],
    });
  });

  it('shows N/A for an entry without risk among entries with one', () => {
    const { rows } = churnTable([churnEntry({ risk }), churnEntry()], identity);
    assert.deepEqual(rows[1], ['A', 'src/a.ts', '2', '6', 'N/A', '3', 'N/A', 'N/A']);
  });

  it('leaves out entries without churn and names modules', () => {
    const module = churnEntry({ scope: { kind: 'module' } });
    const unchanged = churnEntry({ timesChanged: 0, churn: 0 });
    const trivial = churnEntry({ score: 0, churn: 0 });
    const { rows } = churnTable([unchanged, module, trivial], identity);
    assert.deepEqual(rows, [['(module)', 'src/a.ts', '2', '6', '3']]);
  });

  it('draws a console table with coloured headers', () => {
    const output = renderChurn([churnEntry()], createColors(true));
    assert.notEqual(output, stripVTControlCharacters(output));
    assert.equal(
      stripVTControlCharacters(output),
      [
        '┌───────┬──────────┬───────┬───────┬───────────────┐',
        '│ Class │ File     │ Score │ Churn │ Times Changed │',
        '├───────┼──────────┼───────┼───────┼───────────────┤',
        '│ A     │ src/a.ts │ 2     │ 6     │ 3             │',
        '└───────┴──────────┴───────┴───────┴───────────────┘',
        '',
      ].join('\n'),
    );
  });

  it('does not let names control the terminal', () => {
    const esc = String.fromCodePoint(27);
    const name = `a\n\t${esc}[31mb${String.fromCodePoint(0x9b)}`;
    const entry = churnEntry({ file: name, scope: { kind: 'class', name } });
    const output = renderChurn([entry], createColors(false));
    assert.equal(output.split('\n').length, 6);
    assert.ok(output.includes('│ a   [31mb  │'));
    assert.doesNotMatch(output.replaceAll('\n', ''), /\p{Cc}/u);
  });
});
