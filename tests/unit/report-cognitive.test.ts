import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { csvReport } from '../../src/report/cognitive/csv.ts';
import { htmlReport } from '../../src/report/cognitive/html.ts';
import { jsonReport } from '../../src/report/cognitive/json.ts';
import { markdownReport } from '../../src/report/cognitive/markdown.ts';
import type { Config, ScoredMethod } from '../../src/types.ts';
import {
  all,
  assertSelfContained,
  attributes,
  classMethod,
  context,
  deltas,
  htmlRows,
  markdownRows,
  parseCsv,
  parseHtml,
  textOf,
} from '../support/report.ts';
import { scored } from '../support/unit.ts';

const ALL_COLUMNS: Partial<Config> = {
  showHalsteadComplexity: true,
  showCyclomaticComplexity: true,
  showUnderstandability: true,
};
const METRICS = [
  'Lines',
  'Arguments',
  'Returns',
  'Variables',
  'Property Accesses',
  'If',
  'If Nesting Level',
  'Else',
];
const EXTRA = [
  'Halstead Volume',
  'Halstead Difficulty',
  'Halstead Effort',
  'Cyclomatic Complexity',
  'Understandability',
];

const total = classMethod('Order', 'total', { score: 1.386, line: 8, endLine: 22 });
const helper = scored({ method: 'helper', file: 'src/b.ts', score: 0 });

/** A method with a change since the baseline and coverage. */
function changed(): ScoredMethod {
  return {
    ...total,
    counts: { ...total.counts, ifNestingLevel: 2 },
    weights: { ...total.weights, ifNestingLevel: Math.log(2) },
    coverage: 13 / 18,
    deltas: deltas({
      score: 0.4064,
      cyclomatic: -1,
      weights: { ...deltas().weights, ifNestingLevel: -0.40546 },
    }),
  };
}

describe('JSON report', () => {
  const render = async (items: ScoredMethod[]) =>
    JSON.parse(await jsonReport(items, context({ scoreThreshold: 0.5 })));

  it('holds the context and a flat list of all functions in the given order', async () => {
    const { functions, ...head } = await render([total, helper]);
    assert.deepEqual(head, {
      createdAt: '2026-01-02T03:04:05.678Z',
      version: '1.2.3',
      scoreThreshold: 0.5,
    });
    assert.equal(functions.length, 2);
    assert.partialDeepStrictEqual(functions, [
      { file: 'src/a.ts', class: 'Order', method: 'total', line: 8, endLine: 22, score: 1.386 },
      { file: 'src/b.ts', class: null, method: 'helper', score: 0, coverage: null, deltas: null },
    ]);
  });

  it('rounds every number to three places', async () => {
    const halstead = { volume: 125.81467, difficulty: 7.8125, effort: 982.92711 };
    const [entry] = (await render([{ ...changed(), halstead }])).functions;
    assert.deepEqual(entry.halstead, { volume: 125.815, difficulty: 7.813, effort: 982.927 });
    assert.equal(entry.coverage, 0.722);
    assert.equal(entry.weights.ifNestingLevel, Number(Math.LN2.toFixed(3)));
    assert.equal(entry.counts.ifNestingLevel, 2);
    assert.equal(entry.deltas.score, 0.406);
    assert.equal(entry.deltas.cyclomatic, -1);
    assert.equal(entry.deltas.weights.ifNestingLevel, -0.405);
    assert.deepEqual(entry.cyclomatic, total.cyclomatic);
    assert.deepEqual(entry.understandability, total.understandability);
  });

  it('is valid without functions', async () => {
    assert.deepEqual((await render([])).functions, []);
  });
});

describe('CSV report', () => {
  const labels = [
    'Line Count',
    'Argument Count',
    'Return Count',
    'Variable Count',
    'Property Call Count',
    'If Count',
    'If Nesting Level',
    'Else Count',
  ];
  const header = [
    'Class',
    'Method',
    ...labels.flatMap((label) => [label, `${label} Weight`, `${label} Weight Delta`]),
    'Combined Cognitive Complexity',
    'File',
    'Line',
    'Coverage',
  ];
  const render = async (items: ScoredMethod[]) => parseCsv(await csvReport(items, context()));
  const record = (row: string[] = []) =>
    Object.fromEntries(header.map((name, index) => [name, row[index]]));

  it('has one row per function under the header', async () => {
    const rows = await render([changed(), helper]);
    assert.deepEqual(rows[0], header);
    assert.ok(rows.every((row) => row.length === header.length));
    assert.partialDeepStrictEqual(record(rows[1]), {
      Class: 'Order',
      Method: 'total',
      'If Nesting Level': '2',
      'If Nesting Level Weight': '0.693',
      'If Nesting Level Weight Delta': '-0.405',
      'Combined Cognitive Complexity': '1.386',
      File: 'src/a.ts',
      Line: '8',
      Coverage: '0.722',
    });
    assert.partialDeepStrictEqual(record(rows[2]), {
      Class: 'src/b.ts',
      'If Nesting Level Weight Delta': '',
      Coverage: '',
    });
  });

  it('quotes names that would split a cell', async () => {
    const name = 'a,"b"\nc';
    const rows = await render([classMethod(name, name, { file: name })]);
    assert.equal(rows.length, 2);
    assert.partialDeepStrictEqual(record(rows[1]), { Class: name, Method: name, File: name });
  });

  it('is the header alone without functions', async () => {
    assert.deepEqual(await render([]), [header]);
  });
});

describe('Markdown report', () => {
  const render = async (items: ScoredMethod[], changes: Partial<Config> = {}) =>
    markdownReport(items, context({ showOnlyMethodsExceedingThreshold: false, ...changes }));

  it('prints one section per module and class', async () => {
    const items = [classMethod('A', 'm', { score: 1.386 }), helper];
    assert.equal(
      await render(items, { showDetailedCognitiveMetrics: false }),
      `# Cognitive Metrics Report

**Generated:** 2026-01-02 03:04:05 UTC

**Total Classes:** 1

**Total Modules:** 1

---

* **Module:** src/b.ts

| Method Name | Cognitive Complexity |
| --- | --- |
| helper | 0 |

---

* **Class:** A
* **File:** src/a.ts

| Method Name | Cognitive Complexity |
| --- | --- |
| m | 1.386 |

---
`,
    );
  });

  it('adds every optional column, the changes and the coverage', async () => {
    const [head, row] = markdownRows(await render([changed()], ALL_COLUMNS));
    assert.deepEqual(head, [
      'Method Name',
      ...METRICS,
      'Cognitive Complexity',
      ...EXTRA,
      'Line Coverage',
    ]);
    assert.equal(row?.[7], '2 (0.693) Δ -0.405');
    assert.equal(row?.[9], '1.386 Δ +0.406');
    assert.match(row?.[13] ?? '', /Δ -1$/);
    assert.equal(row?.at(-1), '72.22%');
  });

  it('prints one table with the class of every function without grouping', async () => {
    const text = await render([total, helper], {
      groupByClass: false,
      showDetailedCognitiveMetrics: false,
    });
    assert.ok(text.includes('## All Methods (2 total)'));
    assert.doesNotMatch(text, /Total Classes|\*\*Class:/);
    assert.deepEqual(markdownRows(text), [
      ['Class', 'Method Name', 'Cognitive Complexity'],
      ['Order', 'total', '1.386'],
      ['src/b.ts', 'helper', '0'],
    ]);
  });

  it('lists only functions above the threshold and says so, but counts all', async () => {
    const text = await render([total, helper], { showOnlyMethodsExceedingThreshold: true });
    assert.ok(text.includes('**Note:** Only showing methods exceeding threshold of 0.5'));
    assert.ok(text.includes('**Total Modules:** 1'));
    assert.doesNotMatch(text, /helper|src\/b\.ts/);
  });

  for (const groupByClass of [true, false]) {
    it(`has no table when nothing is visible, grouped: ${groupByClass}`, async () => {
      const changes = { showOnlyMethodsExceedingThreshold: true, groupByClass };
      const text = await render([helper], changes);
      assert.deepEqual(markdownRows(text), []);
      assert.ok(text.startsWith('# Cognitive Metrics Report\n'));
    });
  }

  it('escapes markup in names and paths', async () => {
    const hostile = classMethod('<b>|A', '__proto__', { file: 'src/[x]*.ts' });
    const text = await render([hostile]);
    assert.ok(text.includes('* **Class:** \\<b\\>\\|A\n* **File:** src/\\[x\\]\\*.ts'));
    const [head, row] = markdownRows(text);
    assert.equal(row?.[0], '\\_\\_proto\\_\\_');
    assert.equal(row?.length, head?.length);
  });
});

describe('HTML report', () => {
  const render = async (items: ScoredMethod[], changes: Partial<Config> = {}) => {
    const settings = { showOnlyMethodsExceedingThreshold: false, ...changes };
    const html = await htmlReport(items, context(settings));
    assertSelfContained(html);
    return parseHtml(html);
  };
  const firstTable = async (items: ScoredMethod[], changes: Partial<Config> = {}) => {
    const [table] = all(await render(items, changes), 'table');
    assert.ok(table);
    return table;
  };

  it('summarises all functions', async () => {
    const items = [total, classMethod('Order', 'id', { score: 0.5 }), helper];
    const stats = all(await render(items), 'div')
      .filter((div) => div.children[0]?.name === 'dt')
      .map((div) => div.children.map(textOf));
    assert.deepEqual(stats, [
      ['Functions', '3'],
      ['Classes', '1'],
      ['Modules', '1'],
      ['Above threshold of 0.5', '1'],
      ['Highest score', '1.386'],
    ]);
  });

  it('has a captioned table per module and class with column and row headers', async () => {
    const root = await render([total, helper], { showDetailedCognitiveMetrics: false });
    assert.deepEqual(all(root, 'caption').map(textOf), [
      'Module: src/b.ts',
      'Class: Order src/a.ts',
    ]);
    const [, table] = all(root, 'table');
    assert.ok(table);
    assert.deepEqual(htmlRows(table), [
      ['Method Name', 'Cognitive Complexity'],
      // The parser keeps the value apart from the marks around it.
      ['total', ' 1.386▲ (above threshold)'],
    ]);
    assert.deepEqual(
      all(table, 'td').map((cell) => [cell.attributes.get('class'), cell.children.map(textOf)]),
      [['over', ['▲', ' (above threshold)']]],
    );
    const scopes = all(table, 'th').map((cell) => attributes(cell).scope);
    assert.deepEqual(scopes, ['col', 'col', 'row']);
    const ids = all(root, 'span').flatMap((span) => span.attributes.get('id') ?? []);
    const labelled = all(root, 'div').flatMap((div) => div.attributes.get('aria-labelledby') ?? []);
    assert.deepEqual(labelled, ids);
    assert.equal(new Set(ids).size, 2);
  });

  it('does not mark a score at the threshold', async () => {
    const table = await firstTable([{ ...total, score: 0.5 }]);
    assert.ok(all(table, 'td').every((cell) => cell.attributes.get('class') !== 'over'));
  });

  it('adds every optional column, the changes and the coverage', async () => {
    const table = await firstTable([changed()], ALL_COLUMNS);
    const [head, row] = htmlRows(table);
    assert.deepEqual(head, [
      'Method Name',
      ...METRICS,
      'Cognitive Complexity',
      ...EXTRA,
      'Line Coverage',
    ]);
    assert.equal(row?.at(-1), '72.22%');
    const changes = all(table, 'span')
      .filter((span) => span.attributes.get('class')?.startsWith('delta'))
      .map((span) => [span.attributes.get('class'), span.text]);
    assert.deepEqual(changes, [
      ['delta down', 'Δ -0.405'],
      ['delta up', 'Δ +0.406'],
      ['delta down', 'Δ -1'],
    ]);
  });

  it('heads rows by the function name in a single table', async () => {
    const changes = { groupByClass: false, showDetailedCognitiveMetrics: false };
    const root = await render([total, helper], changes);
    assert.deepEqual(all(root, 'caption').map(textOf), ['All Methods (2 total)']);
    const names = all(root, 'tr')
      .slice(1)
      .map((row) => row.children.slice(0, 2).map((cell) => `${cell.name} ${textOf(cell)}`));
    assert.deepEqual(names, [
      ['td Order', 'th total'],
      ['td src/b.ts', 'th helper'],
    ]);
  });

  it('lists only functions above the threshold when asked to', async () => {
    const root = await render([total, helper], { showOnlyMethodsExceedingThreshold: true });
    assert.deepEqual(all(root, 'caption').map(textOf), ['Class: Order src/a.ts']);
    assert.match(textOf(root), /Only those functions are listed\./);
  });

  const nothing: [what: string, items: ScoredMethod[]][] = [
    ['nothing exceeds the threshold', [helper]],
    ['there are no functions', []],
  ];
  for (const [what, items] of nothing) {
    it(`says so when ${what}`, async () => {
      const root = await render(items, { showOnlyMethodsExceedingThreshold: true });
      assert.deepEqual(all(root, 'table'), []);
      assert.match(textOf(root), /There are no functions to list\./);
    });
  }

  it('shows markup in names and paths as text', async () => {
    const name = '"><script>alert(1)</script>&';
    const root = await render([classMethod(name, name, { file: name })]);
    assert.deepEqual(all(root, 'script'), []);
    assert.deepEqual(all(root, 'caption').map(textOf), [`Class: ${name} ${name}`]);
    assert.equal(all(root, 'th').at(-1)?.text, name);
  });

  it('names the time and the version', async () => {
    const root = await render([]);
    assert.equal(attributes(all(root, 'time')[0]).datetime, '2026-01-02T03:04:05.678Z');
    assert.deepEqual(all(root, 'time').map(textOf), ['2026-01-02 03:04:05 UTC']);
    assert.deepEqual(
      all(root, 'p')
        .filter((paragraph) => paragraph.children.some((child) => child.name === 'time'))
        .map((paragraph) => paragraph.text),
      ['Generated  by tscca 1.2.3'],
    );
  });
});
