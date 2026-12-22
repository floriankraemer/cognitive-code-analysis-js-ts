import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { churnTreemapReport } from '../../src/churn/report/svg-treemap.ts';
import { layoutTreemap, type Tile } from '../../src/churn/report/treemap.ts';
import { parseXml, type XmlElement } from '../../src/coverage/xml.ts';
import type { ChurnMetrics } from '../../src/types.ts';
import { all, attributes, churnEntry, context } from '../support/report.ts';

function close(actual: number, expected: number): void {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} instead of ${expected}`);
}

function overlap(a: Tile<number>, b: Tile<number>): boolean {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 1e-6 && height > 1e-6;
}

describe('layoutTreemap', () => {
  const box = { x: 10, y: 20, width: 400, height: 100 };
  const layout = (weights: number[], area = box) =>
    layoutTreemap(weights, (weight) => weight, area);

  it('cuts the longer side in proportion to the weights', () => {
    assert.deepEqual(layout([3, 1]), [
      { item: 3, x: 10, y: 20, width: 300, height: 100 },
      { item: 1, x: 310, y: 20, width: 100, height: 100 },
    ]);
    assert.deepEqual(layout([1, 1], { x: 0, y: 0, width: 10, height: 30 }), [
      { item: 1, x: 0, y: 0, width: 10, height: 15 },
      { item: 1, x: 0, y: 15, width: 10, height: 15 },
    ]);
  });

  it('fills the box with a single item and shows nothing without items', () => {
    assert.deepEqual(layout([7]), [{ item: 7, ...box }]);
    assert.deepEqual(layout([]), []);
  });

  const sets: number[][] = [
    [6, 6, 4, 3, 2, 2, 1],
    [1000, 1, 1],
    [5, 5, 5, 5, 5],
    [0.009, 0.005, 0.001],
    Array.from({ length: 60 }, (_, index) => 60 - index),
  ];
  for (const weights of sets) {
    it(`tiles the box without overlap for ${weights.length} items from ${weights[0]}`, () => {
      const tiles = layout(weights);
      const sum = weights.reduce((total, weight) => total + weight, 0);
      assert.deepEqual(
        tiles.map((tile) => tile.item),
        weights,
      );
      for (const [index, tile] of tiles.entries()) {
        close(tile.width * tile.height, (box.width * box.height * tile.item) / sum);
        assert.ok(tile.x >= box.x - 1e-6 && tile.x + tile.width <= box.x + box.width + 1e-6);
        assert.ok(tile.y >= box.y - 1e-6 && tile.y + tile.height <= box.y + box.height + 1e-6);
        assert.ok(tiles.slice(index + 1).every((other) => !overlap(tile, other)));
      }
    });
  }
});

describe('SVG treemap', () => {
  const entry = (name: string, churn: number, score = 5): ChurnMetrics =>
    churnEntry({ scope: { kind: 'class', name }, churn, score });
  const render = async (entries: ChurnMetrics[]) =>
    parseXml(await churnTreemapReport(entries, context()));
  const tiles = (root: XmlElement) => all(root, 'g');
  const title = (tile: XmlElement | undefined) =>
    tile ? all(tile, 'title')[0]?.text.split('\n') : undefined;
  const fill = (tile: XmlElement) => attributes(all(tile, 'rect')[0]).fill;
  const labels = (tile: XmlElement | undefined) =>
    tile ? all(tile, 'text').map((text) => text.text) : undefined;

  it('is a 1200 by 800 image with a heading and no external content', async () => {
    const root = await render([entry('A', 1)]);
    assert.partialDeepStrictEqual(attributes(root), {
      xmlns: 'http://www.w3.org/2000/svg',
      width: '1200',
      height: '800',
      viewBox: '0 0 1200 800',
    });
    assert.ok(all(root, 'text').some((text) => text.text === 'Churn Treemap'));
    assert.deepEqual(all(root, 'script'), []);
  });

  it('draws the entries with churn, largest first, with areas in proportion', async () => {
    const root = await render([entry('B', 10), entry('None', 0), entry('A', 30)]);
    const boxes = tiles(root).map((tile) => attributes(all(tile, 'rect')[0]));
    assert.deepEqual(
      tiles(root).map((tile) => title(tile)?.[0]),
      ['A', 'B'],
    );
    // The box of 1200 by 752 below the heading, split 3 to 1, with a gap of 2.
    assert.partialDeepStrictEqual(boxes, [
      { x: '1.00', y: '49.00', width: '898.00', height: '750.00' },
      { x: '901.00', y: '49.00', width: '298.00', height: '750.00' },
    ]);
  });

  it('describes a tile in its tooltip', async () => {
    const [tile] = tiles(await render([entry('A', 6, 2)]));
    const lines = ['A', 'File: src/a.ts', 'Churn: 6', 'Score: 2', 'Times changed: 3'];
    assert.deepEqual(title(tile), lines);
  });

  it('adds the risk to the tooltip and names a module by its file only once', async () => {
    const module = churnEntry({
      scope: { kind: 'module' },
      risk: { coverage: 0.25, churn: 4.5, level: 'low' },
    });
    const [tile] = tiles(await render([module]));
    assert.deepEqual(title(tile), [
      'src/a.ts',
      'File: src/a.ts',
      'Churn: 6',
      'Score: 2',
      'Times changed: 3',
      'Coverage: 25.00%',
      'Risk churn: 4.5',
      'Risk level: LOW',
    ]);
  });

  it('colours by score from green to red, with readable labels', async () => {
    const root = await render([entry('Low', 3, 1), entry('Mid', 2, 2), entry('High', 1, 3)]);
    assert.deepEqual(tiles(root).map(fill), ['rgb(0,180,80)', 'rgb(127,90,80)', 'rgb(255,0,80)']);
    const colours = tiles(root).map((tile) => attributes(all(tile, 'text')[0]).fill);
    assert.deepEqual(colours, ['#000', '#fff', '#000']);
  });

  it('rates equal scores on a scale from 0 to 10', async () => {
    const colours = async (score: number) =>
      tiles(await render([entry('A', 2, score), entry('B', 1, score)])).map(fill);
    assert.deepEqual(await colours(5), ['rgb(127,90,80)', 'rgb(127,90,80)']);
    assert.deepEqual(await colours(20), ['rgb(255,0,80)', 'rgb(255,0,80)']);
  });

  it('labels as much as fits into the tile', async () => {
    // Widths of 1138 and 58: room for two lines and for the name alone.
    const wide = tiles(await render([entry('Wide', 95), entry('Narrow', 5)]));
    assert.deepEqual(wide.map(labels), [['Wide', 'Churn 95'], ['Narrow']]);
    const tiny = tiles(await render([entry('Big', 1000), entry('Tiny', 1)]));
    assert.deepEqual(labels(tiny[1]), []);
    assert.equal(title(tiny[1])?.[0], 'Tiny');
  });

  it('keeps the end of a name that is too long', async () => {
    const [tile] = tiles(await render([entry(`${'x'.repeat(200)}END`, 1)]));
    // (1198 - 12) / 7.5 leaves room for 158 characters.
    assert.equal(labels(tile)?.[0], `…${'x'.repeat(154)}END`);
  });

  it('shows markup in names as text', async () => {
    const name = '<script>"&';
    const [tile] = tiles(await render([entry(name, 1)]));
    assert.equal(title(tile)?.[0], name);
    assert.equal(labels(tile)?.[0], name);
  });

  const nothing: [what: string, entries: ChurnMetrics[]][] = [
    ['there are no entries', []],
    ['no entry has churn', [entry('A', 0)]],
  ];
  for (const [what, entries] of nothing) {
    it(`says so when ${what}`, async () => {
      const root = await render(entries);
      assert.deepEqual(tiles(root), []);
      assert.ok(all(root, 'text').some((text) => text.text === 'No churn to show.'));
    });
  }
});
