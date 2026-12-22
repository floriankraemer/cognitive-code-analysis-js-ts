import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { descendants, parseXml } from '../../src/coverage/xml.ts';

const BYTE_ORDER_MARK = String.fromCharCode(0xfeff);

describe('parseXml', () => {
  it('reads nested elements, attributes and self-closing tags', () => {
    const root = parseXml('<a x="1" y = \'two "2"\'><b/><c d="/>" ><b /></c ></a>');
    assert.equal(root.name, 'a');
    assert.deepEqual(Object.fromEntries(root.attributes), { x: '1', y: 'two "2"' });
    const [b, c] = root.children;
    assert.deepEqual([b?.name, c?.name, c?.children[0]?.name], ['b', 'c', 'b']);
    assert.equal(c?.attributes.get('d'), '/>');
  });

  it('skips byte order mark, declaration, comments and processing instructions', () => {
    const xml = `${BYTE_ORDER_MARK}<?xml version="1.0"?>\n<!-- <x> -->\n<a><!--y--><?pi ?>t</a>\n`;
    assert.equal(parseXml(xml).text, 't');
  });

  it('collects the text of an element around its children, with CDATA taken literally', () => {
    assert.equal(parseXml('<a>1<b/>2<![CDATA[<&amp;>]]></a>').text, '12<&amp;>');
  });

  const doctypes = [
    '<!DOCTYPE a>',
    '<!DOCTYPE a SYSTEM "http://example.test/a>b.dtd">',
    "<!DOCTYPE a PUBLIC '-//x' 'y'>",
    '<!DOCTYPE a [ <!ENTITY e "]>"> <!-- ]> " --> <!ELEMENT a (#PCDATA)> ]>',
  ];
  for (const doctype of doctypes) {
    it(`skips ${doctype}`, () => assert.equal(parseXml(`${doctype}<a/>`).name, 'a'));
  }

  it('decodes predefined and numeric entities', () => {
    const root = parseXml('<a v="&amp;&lt;&gt;&quot;&apos;">&#65;&#x42;&#x1F600;</a>');
    assert.equal(root.attributes.get('v'), '&<>"\'');
    assert.equal(root.text, `AB${String.fromCodePoint(0x1f600)}`);
  });

  const malformed: [input: string, message: RegExp][] = [
    ['', /no root element/],
    ['<!-- only -->', /no root element/],
    ['<a><b></b>', /unclosed element <a>/],
    ['<a></b>', /mismatched closing tag <\/b>/],
    ['</a>', /mismatched closing tag <\/a>/],
    ['<a></a x>', /unterminated tag <\/a>/],
    ['<a></a', /unterminated tag <\/a>/],
    ['<a/><b/>', /more than one root element/],
    ['x<a/>', /text outside of the root element/],
    ['<a/>x', /text outside of the root element/],
    ['<a><!-- </a>', /unterminated comment/],
    ['<a><![CDATA[x</a>', /unterminated CDATA section/],
    ['<?xml <a/>', /unterminated processing instruction/],
    ['<!DOCTYPE a', /unterminated DOCTYPE/],
    ['<!DOCTYPE a [ <a/>', /unterminated DOCTYPE/],
    ['<!DOCTYPE a "x><a/>', /unterminated DOCTYPE/],
    ['<!DOCTYPE a [<!-- ]><a/>', /unterminated comment/],
    ['< a/>', /invalid markup at offset 1/],
    ['<a =""/>', /invalid markup at offset 3/],
    ['<a', /unterminated tag <a>/],
    ['<a b="1"', /unterminated tag <a>/],
    ['<a / >', /unterminated tag <a>/],
    ['<a b/>', /attribute "b" has no value/],
    ['<a b=1/>', /attribute "b" is not quoted/],
    ['<a b="1/>', /unterminated attribute value/],
    ['<a>&nbsp;</a>', /invalid entity reference "&nbsp;"/],
    ['<a>a & b</a>', /invalid entity reference "&"/],
    ['<a b="&#x110000;"/>', /invalid entity reference "&#x110000;"/],
    ['<a>&#;</a>', /invalid entity reference "&#;"/],
  ];
  for (const [input, message] of malformed) {
    it(`rejects ${JSON.stringify(input)}`, () => assert.throws(() => parseXml(input), message));
  }

  it('reads deeply nested documents without recursion limits', () => {
    const depth = 20_000;
    const root = parseXml(`${'<a>'.repeat(depth)}${'</a>'.repeat(depth)}`);
    assert.equal(descendants(root, 'a').length, depth - 1);
  });
});

describe('descendants', () => {
  it('finds elements at any depth in document order', () => {
    const root = parseXml('<r><n i="1"><n i="2"/></n><m><n i="3"/></m><n i="4"/></r>');
    assert.deepEqual(
      descendants(root, 'n').map((element) => element.attributes.get('i')),
      ['1', '2', '3', '4'],
    );
  });
});
