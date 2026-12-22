import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { stripVTControlCharacters } from 'node:util';

import { defaultConfig } from '../../src/config.ts';
import { createColors } from '../../src/console/colors.ts';
import { buildColumns } from '../../src/console/columns.ts';
import {
  formatCoverage,
  formatRanked,
  formatRated,
  formatScore,
  formatWeighted,
  withDelta,
} from '../../src/console/formatter.ts';
import { renderReport } from '../../src/console/reporter.ts';
import { renderTable } from '../../src/console/table.ts';
import type { Config, RiskLevel } from '../../src/types.ts';
import { scored } from '../support/unit.ts';

const plain = createColors(false);
/** Marks styled text readably. */
const marked = {
  info: (text: string) => `<i>${text}</i>`,
  error: (text: string) => `<e>${text}</e>`,
  comment: (text: string) => `<c>${text}</c>`,
};
const ESC = String.fromCharCode(27);

describe('colours', () => {
  const codes: [name: keyof typeof marked, open: string[]][] = [
    ['info', ['[32m']],
    ['comment', ['[33m']],
    ['error', ['[37m', '[41m']],
  ];
  for (const [name, open] of codes) {
    it(`paints ${name} when enabled`, () => {
      const painted = createColors(true)[name]('x');
      assert.ok(painted.startsWith(`${open.map((code) => ESC + code).join('')}x`));
      assert.equal(stripVTControlCharacters(painted), 'x');
    });

    it(`leaves ${name} alone when disabled`, () => assert.equal(plain[name]('x'), 'x'));
  }
});

describe('formatter', () => {
  it('highlights a score only above the threshold', () => {
    assert.equal(formatScore(0.5, 0.5, marked), '<i>0.5</i>');
    assert.equal(formatScore(0.501, 0.5, marked), '<e>0.501</e>');
  });

  it('shows count and rounded weight', () => {
    assert.equal(formatWeighted(3, Math.log(2)), '3 (0.693)');
    assert.equal(formatWeighted(0, 0), '0 (0)');
  });

  const limits = { comment: 10, error: 50 };
  const ranks: [value: number, expected: string][] = [
    [9.999, '9.999'],
    [9.9996, '<c>10</c>'],
    [49.9994, '<c>49.999</c>'],
    [50, '<e>50</e>'],
  ];
  for (const [value, expected] of ranks) {
    it(`ranks ${value} as ${expected}`, () => {
      assert.equal(formatRanked(value, limits, marked), expected);
    });
  }

  const risks: [level: RiskLevel, expected: string][] = [
    ['low', '1 (low)'],
    ['medium', '1 (<c>medium</c>)'],
    ['high', '1 (<e>high</e>)'],
    ['very_high', '1 (<e>very_high</e>)'],
  ];
  for (const [riskLevel, expected] of risks) {
    it(`paints the risk level ${riskLevel}`, () => {
      assert.equal(formatRated({ complexity: 1, riskLevel }, marked), expected);
    });
  }
});

describe('renderTable', () => {
  const lines = (...rows: string[]) => rows.map((row) => `${row}\n`).join('');

  it('draws exact borders and pads cells to the widest one', () => {
    assert.equal(
      renderTable(['A', 'Long'], [['value', '1']]),
      lines(
        '┌───────┬──────┐',
        '│ A     │ Long │',
        '├───────┼──────┤',
        '│ value │ 1    │',
        '└───────┴──────┘',
      ),
    );
  });

  it('has no separator without rows', () => {
    assert.equal(renderTable(['A'], []), lines('┌───┐', '│ A │', '└───┘'));
  });

  it('spans multi-line headers and cells over several lines', () => {
    assert.equal(
      renderTable(['Two\nlines', 'B'], [['x', 'y\nzz']]),
      lines(
        '┌───────┬────┐',
        '│ Two   │ B  │',
        '│ lines │    │',
        '├───────┼────┤',
        '│ x     │ y  │',
        '│       │ zz │',
        '└───────┴────┘',
      ),
    );
  });

  it('treats a missing cell as empty', () => {
    assert.ok(renderTable(['A', 'B'], [['1']]).includes('│ 1 │   │'));
  });

  it('ignores ANSI sequences when measuring', () => {
    const red = createColors(true).error('ab');
    assert.ok(renderTable(['abc'], [[red]]).includes(`│ ${red}  │`));
  });

  const widths: [what: string, text: string, width: number][] = [
    ['CJK', '漢字', 4],
    ['an emoji', '🚀', 2],
    ['a fullwidth letter', 'Ａ', 2],
    ['a combining mark', `e${String.fromCodePoint(0x301)}`, 1],
    ['a zero width joiner', `a${String.fromCodePoint(0x200d)}b`, 2],
  ];
  for (const [what, text, width] of widths) {
    it(`measures ${what} as ${width} columns`, () => {
      const [top] = renderTable([text], []).split('\n');
      assert.equal(top, `┌${'─'.repeat(width + 2)}┐`);
    });
  }

  it('styles header cells only', () => {
    const table = renderTable(['H'], [['v']], marked.info);
    assert.ok(table.includes('│<i> H </i>│'));
    assert.ok(table.includes('│ v │'));
  });
});

function config(changes: Partial<Config> = {}): Config {
  return { ...defaultConfig(), showOnlyMethodsExceedingThreshold: false, ...changes };
}

describe('columns', () => {
  const headers = (changes: Partial<Config>) =>
    buildColumns(config(changes), plain).map((column) => column.header.replace('\n', ' '));
  const metrics = ['Lines', 'Arguments', 'Returns', 'Variables', 'Property Accesses', 'If'];
  const detailed = [...metrics, 'If Nesting Level', 'Else'];

  it('shows the metrics and the score by default', () => {
    assert.deepEqual(headers({}), ['Method Name', ...detailed, 'Cognitive Complexity']);
  });

  it('adds the optional columns', () => {
    const all = {
      showDetailedCognitiveMetrics: false,
      showHalsteadComplexity: true,
      showCyclomaticComplexity: true,
      showUnderstandability: true,
      groupByClass: false,
    };
    assert.deepEqual(headers(all), [
      'Class',
      'Method Name',
      'Cognitive Complexity',
      'Halstead Volume',
      'Halstead Difficulty',
      'Halstead Effort',
      'Cyclomatic Complexity',
      'Understandability',
    ]);
  });

  it('fills every cell, with the file for functions without a class', () => {
    const all = config({
      groupByClass: false,
      showHalsteadComplexity: true,
      showCyclomaticComplexity: true,
      showUnderstandability: true,
      showDetailedCognitiveMetrics: false,
    });
    const method = scored({ halstead: { volume: 100, difficulty: 50, effort: 499 } });
    assert.deepEqual(
      buildColumns(all, marked).map((column) => column.cell(method)),
      ['src/a.ts', 'f', '<i>0</i>', '<c>100</c>', '<e>50</e>', '499', '1 (low)', '0 (low)'],
    );
  });
});

describe('renderReport', () => {
  const inClass = (name: string, file: string, method: string, score = 1) =>
    scored({ scope: { kind: 'class', name }, file, method, score });
  const titles = (report: string) =>
    report.split('\n').filter((line) => /^(Class|File|Module|All)/.test(line));

  it('prints one table per class and module, ordered by class name and file', () => {
    const report = renderReport(
      [
        inClass('B', 'b.ts', 'm'),
        inClass('A', 'z.ts', 'm'),
        scored({ file: 'mod.ts' }),
        inClass('A', 'a.ts', 'first'),
        inClass('A', 'a.ts', 'second'),
      ],
      config(),
      plain,
    );
    assert.deepEqual(titles(report), [
      'Module: mod.ts',
      'Class: A',
      'File: a.ts',
      'Class: A',
      'File: z.ts',
      'Class: B',
      'File: b.ts',
    ]);
    assert.equal(report.match(/┌/g)?.length, 4);
    assert.match(report, /first .*\n│ second /);
  });

  it('separates tables with an empty line', () => {
    const report = renderReport([inClass('A', 'a.ts', 'm')], config(), plain);
    assert.ok(report.startsWith('Class: A\nFile: a.ts\n┌'));
    assert.ok(report.endsWith('┘\n\n'));
  });

  it('prints a single table without grouping', () => {
    const report = renderReport(
      [inClass('B', 'b.ts', 'm'), scored({ file: 'mod.ts' })],
      config({ groupByClass: false }),
      plain,
    );
    assert.deepEqual(titles(report), ['All Methods (2 total)']);
    assert.equal(report.match(/┌/g)?.length, 1);
  });

  it('hides functions at or below the threshold', () => {
    const report = renderReport(
      [inClass('A', 'a.ts', 'quiet', 0.5), inClass('A', 'a.ts', 'loud', 0.501)],
      config({ showOnlyMethodsExceedingThreshold: true }),
      plain,
    );
    assert.match(report, /loud/);
    assert.doesNotMatch(report, /quiet/);
  });

  it('is empty when nothing is visible', () => {
    assert.equal(renderReport([scored()], defaultConfig(), plain), '');
    assert.equal(renderReport([], config(), plain), '');
  });
});

describe('delta cells', () => {
  const cases: [delta: number | undefined, expected: string][] = [
    [undefined, 'x'],
    [0, 'x'],
    [0.0004, 'x'],
    [-0.0004, 'x'],
    [0.4054, 'x\n<e>Δ +0.405</e>'],
    [-2, 'x\n<i>Δ -2</i>'],
  ];
  for (const [delta, expected] of cases) {
    it(`renders a change of ${delta}`, () => assert.equal(withDelta('x', delta, marked), expected));
  }

  it('shows the change of each measure in its column', () => {
    const config = {
      ...defaultConfig(),
      showHalsteadComplexity: true,
      showCyclomaticComplexity: true,
      showUnderstandability: true,
    };
    const method = scored();
    method.deltas = {
      weights: { ...method.weights, ifCount: 1 },
      score: 2,
      cyclomatic: -3,
      halstead: { volume: 4, difficulty: -5, effort: 6 },
      understandability: 7,
    };
    const second = Object.fromEntries(
      buildColumns(config, plain).map(({ header, cell }) => [header, cell(method).split('\n')[1]]),
    );
    assert.partialDeepStrictEqual(second, {
      If: 'Δ +1',
      Else: undefined,
      'Cognitive\nComplexity': 'Δ +2',
      'Halstead\nVolume': 'Δ +4',
      'Halstead\nDifficulty': 'Δ -5',
      'Halstead\nEffort': 'Δ +6',
      'Cyclomatic\nComplexity': 'Δ -3',
      Understandability: 'Δ +7',
    });
  });

  it('colours each line of a cell on its own and leaves the padding plain', () => {
    const colors = createColors(true);
    const cell = withDelta(colors.info('1'), 2.5, colors);
    const table = renderTable(['A long header'], [[cell]]);
    assert.ok(table.includes(`│ ${colors.info('1')}             │\n`));
    assert.ok(table.includes(`│ ${colors.error('Δ +2.5')}        │\n`));
  });
});

describe('coverage cells', () => {
  const cases: [share: number | undefined, expected: string][] = [
    [undefined, 'N/A'],
    [0, '0.00%'],
    [1, '100.00%'],
    [13 / 18, '72.22%'],
    [2 / 3, '66.67%'],
  ];
  for (const [share, expected] of cases) {
    it(`shows ${share} as ${expected}`, () => assert.equal(formatCoverage(share), expected));
  }

  const lastHeader = (groupByClass: boolean, hasCoverage: boolean) =>
    buildColumns({ ...defaultConfig(), groupByClass }, plain, hasCoverage).at(-1)?.header;

  it('adds the column only with coverage, headed by the mode', () => {
    assert.equal(lastHeader(true, true), 'Line\nCoverage');
    assert.equal(lastHeader(false, true), 'Coverage');
    assert.equal(lastHeader(true, false), 'Cognitive\nComplexity');
  });

  const report = (...methods: ReturnType<typeof scored>[]) =>
    renderReport(methods, { ...defaultConfig(), showOnlyMethodsExceedingThreshold: false }, plain);

  it('shows N/A for methods the report does not know', () => {
    const output = report(scored({ coverage: 0.5 }), scored({ method: 'g', file: 'src/b.ts' }));
    assert.match(output, /50\.00%/);
    assert.match(output, /N\/A/);
  });

  it('leaves the column out when no method has a value', () => {
    assert.doesNotMatch(report(scored()), /Coverage|N\/A/);
  });
});
