import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { churnCsvReport } from '../../src/churn/report/csv.ts';
import { churnHtmlReport } from '../../src/churn/report/html.ts';
import { churnJsonReport } from '../../src/churn/report/json.ts';
import { churnMarkdownReport } from '../../src/churn/report/markdown.ts';
import type { ChurnMetrics } from '../../src/types.ts';
import {
  all,
  assertSelfContained,
  attributes,
  churnEntry,
  context,
  htmlRows,
  markdownRows,
  parseCsv,
  parseHtml,
  textOf,
} from '../support/report.ts';

/** The example of the README, and a module that never changed. */
const checkout = churnEntry({
  file: 'src/order.ts',
  scope: { kind: 'class', name: 'Checkout' },
  score: 1.386,
  timesChanged: 12,
  churn: 16.632,
});
const module = churnEntry({ scope: { kind: 'module' }, timesChanged: 0, churn: 0 });
const risk = { coverage: 13 / 15, churn: 2.218, level: 'low' } as const;
const HOSTILE = '"><script>,|\n';
const hostile = churnEntry({ file: HOSTILE, scope: { kind: 'class', name: HOSTILE } });

describe('churn JSON report', () => {
  const render = async (entries: ChurnMetrics[]) =>
    JSON.parse(await churnJsonReport(entries, context()));

  it('lists every entry with null for what is not known', async () => {
    const unknown = { coverage: null, riskChurn: null, riskLevel: null };
    assert.deepEqual(await render([{ ...checkout, risk }, module]), {
      createdAt: '2026-01-02T03:04:05.678Z',
      version: '1.2.3',
      entries: [
        {
          file: 'src/order.ts',
          class: 'Checkout',
          score: 1.386,
          timesChanged: 12,
          churn: 16.632,
          coverage: 0.867,
          riskChurn: 2.218,
          riskLevel: 'low',
        },
        { file: 'src/a.ts', class: null, score: 2, timesChanged: 0, churn: 0, ...unknown },
      ],
    });
  });

  it('is valid without entries', async () => {
    assert.deepEqual((await render([])).entries, []);
  });
});

describe('churn CSV report', () => {
  const header = ['Class', 'File', 'Score', 'Churn', 'Times Changed'];
  const render = async (entries: ChurnMetrics[]) =>
    parseCsv(await churnCsvReport(entries, context()));

  it('lists every entry, with the file as the class of a module', async () => {
    assert.deepEqual(await render([checkout, module]), [
      header,
      ['Checkout', 'src/order.ts', '1.386', '16.632', '12'],
      ['src/a.ts', 'src/a.ts', '2', '0', '0'],
    ]);
  });

  it('adds the risk columns with coverage', async () => {
    assert.deepEqual(await render([{ ...checkout, risk }]), [
      [...header, 'Coverage', 'Risk Churn', 'Risk Level'],
      ['Checkout', 'src/order.ts', '1.386', '16.632', '12', '0.867', '2.218', 'LOW'],
    ]);
  });

  it('quotes hostile names', async () => {
    const [, row] = await render([hostile]);
    assert.deepEqual(row?.slice(0, 2), [HOSTILE, HOSTILE]);
  });

  it('is the header alone without entries', async () => {
    assert.deepEqual(await render([]), [header]);
  });
});

describe('churn Markdown report', () => {
  const render = async (entries: ChurnMetrics[]) => churnMarkdownReport(entries, context());

  it('counts all entries and lists those with churn', async () => {
    assert.equal(
      await render([{ ...checkout, risk }, module]),
      `# Churn Metrics Report

**Generated:** 2026-01-02 03:04:05 UTC

**Total Entries:** 2

| Class | File | Score | Churn | Risk Churn | Times Changed | Coverage | Risk Level |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Checkout | src/order.ts | 1.386 | 16.632 | 2.218 | 12 | 86.67% | LOW |
`,
    );
  });

  it('keeps hostile names inside their cells', async () => {
    const [header, row] = markdownRows(await render([hostile]));
    assert.equal(row?.length, header?.length);
    assert.equal(row?.[0], '"\\>\\<script\\>,\\| ');
  });
});

describe('churn HTML report', () => {
  const render = async (entries: ChurnMetrics[]) => {
    const html = await churnHtmlReport(entries, context());
    assertSelfContained(html);
    return parseHtml(html);
  };
  const header = ['Class', 'File', 'Score', 'Times Changed', 'Churn'];

  it('lists every entry and marks modules', async () => {
    const root = await render([checkout, module]);
    assert.deepEqual(htmlRows(root), [
      header,
      ['Checkout', 'src/order.ts', '1.386', '12', '16.632'],
      ['(module)', 'src/a.ts', '2', '0', '0'],
    ]);
    assert.match(
      textOf(root),
      /2 entries, highest churn first\. Created 2026-01-02 03:04:05 UTC by tscca 1\.2\.3\./,
    );
  });

  it('adds the risk columns with coverage and colours the level', async () => {
    const root = await render([{ ...checkout, risk }, module]);
    assert.deepEqual(htmlRows(root), [
      [...header, 'Coverage', 'Risk Churn', 'Risk Level'],
      ['Checkout', 'src/order.ts', '1.386', '12', '16.632', '86.67%', '2.218', 'LOW'],
      ['(module)', 'src/a.ts', '2', '0', '0', 'N/A', 'N/A', 'N/A'],
    ]);
    const levels = all(root, 'td').filter((cell) => cell.attributes.get('class') === 'risk low');
    assert.deepEqual(
      levels.map((cell) => cell.text),
      ['LOW'],
    );
  });

  it('heads every column and row', async () => {
    const scopes = all(await render([checkout]), 'th').map((cell) => attributes(cell).scope);
    assert.deepEqual(scopes, ['col', 'col', 'col', 'col', 'col', 'row']);
  });

  it('shows markup in names as text', async () => {
    const root = await render([hostile]);
    assert.deepEqual(all(root, 'script'), []);
    assert.deepEqual(htmlRows(root)[1]?.slice(0, 2), [HOSTILE, HOSTILE]);
  });

  it('counts one entry in the singular', async () => {
    assert.match(textOf(await render([checkout])), /1 entry,/);
  });
});
