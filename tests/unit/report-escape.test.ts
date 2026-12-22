import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { csvLine, escapeMarkdown, escapeMarkup } from '../../src/report/escape.ts';
import { parseCsv } from '../support/report.ts';

const char = String.fromCodePoint;
const REPLACEMENT = char(0xfffd);

describe('escapeMarkup', () => {
  const forbidden = [0, 8, 11, 12, 14, 31, 0xfffe, 0xffff].map((code) => char(code)).join('');
  const cases: [what: string, text: string, expected: string][] = [
    ['the markup characters', `<a b="c" d='e'>&`, '&lt;a b=&quot;c&quot; d=&#39;e&#39;&gt;&amp;'],
    ['white space that attributes would lose', 'a\tb\nc\rd', 'a&#9;b&#10;c&#13;d'],
    ['an already escaped text again', '&amp;', '&amp;amp;'],
    ['characters that XML forbids', forbidden, REPLACEMENT.repeat(8)],
    ['nothing else', 'Ünïcode 🚀 [x]', 'Ünïcode 🚀 [x]'],
  ];
  for (const [what, text, expected] of cases) {
    it(`replaces ${what}`, () => assert.equal(escapeMarkup(text), expected));
  }
});

describe('escapeMarkdown', () => {
  const cases: [text: string, expected: string][] = [
    ['__proto__', '\\_\\_proto\\_\\_'],
    ['a|b', 'a\\|b'],
    ['<img>', '\\<img\\>'],
    ['*a* [b] ~c~ `d` &amp;', '\\*a\\* \\[b\\] \\~c\\~ \\`d\\` \\&amp;'],
    ['back\\slash', 'back\\\\slash'],
    ['two\r\n\n  lines\there', 'two lines here'],
    ['plain.name()', 'plain.name()'],
  ];
  for (const [text, expected] of cases) {
    it(`escapes ${JSON.stringify(text)}`, () => assert.equal(escapeMarkdown(text), expected));
  }
});

describe('csvLine', () => {
  const cases: [cells: (string | number)[], expected: string][] = [
    [['a', 1.5, ''], 'a,1.5,\n'],
    [['a,b', 'say "hi"'], '"a,b","say ""hi"""\n'],
    [['two\nlines', 'cr\r'], '"two\nlines","cr\r"\n'],
  ];
  for (const [cells, expected] of cases) {
    it(`writes ${JSON.stringify(cells)}`, () => assert.equal(csvLine(cells), expected));
  }

  it('can be read back', () => {
    const cells = ['a,b', '"', '""', 'x\r\ny', ' padded ', ''];
    assert.deepEqual(parseCsv(csvLine(cells) + csvLine(cells)), [cells, cells]);
  });
});
