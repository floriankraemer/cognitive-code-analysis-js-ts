export interface XmlElement {
  name: string;
  attributes: ReadonlyMap<string, string>;
  children: XmlElement[];
  text: string;
}

interface Reader {
  readonly input: string;
  position: number;
  root: XmlElement | undefined;
  readonly open: XmlElement[];
}

const BYTE_ORDER_MARK = String.fromCharCode(0xfeff);
const NAME = /[^\s/>=<"'&]+/y;
const SPACE = /\s*/y;
const REFERENCE = /&(?:([^&;<\s]*);)?/g;
const DOCTYPE_DELIMITER = /["'[\]>]|<!--/g;
const NAMED_ENTITIES = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
]);

/**
 * Reads the subset of XML that coverage reports use. DTDs are skipped, so only the predefined
 * and numeric entities exist. Every construct is scanned forward once.
 */
export function parseXml(input: string): XmlElement {
  const reader: Reader = { input, position: 0, root: undefined, open: [] };
  if (input.startsWith(BYTE_ORDER_MARK)) {
    reader.position = 1;
  }
  while (reader.position < input.length) {
    readNext(reader);
  }
  const unclosed = reader.open.at(-1);
  if (unclosed !== undefined) {
    throw new Error(`unclosed element <${unclosed.name}>`);
  }
  if (reader.root === undefined) {
    throw new Error('no root element');
  }
  return reader.root;
}

/** All elements of that name below `element`, at any depth, in document order. */
export function descendants(element: XmlElement, name: string): XmlElement[] {
  const found: XmlElement[] = [];
  const pending = element.children.toReversed();
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (next.name === name) {
      found.push(next);
    }
    for (const child of next.children.toReversed()) {
      pending.push(child);
    }
  }
  return found;
}

function readNext(reader: Reader): void {
  const { input, position } = reader;
  if (input[position] !== '<') {
    readText(reader);
  } else if (input.startsWith('<!--', position)) {
    readUntil(reader, '<!--', '-->', 'comment');
  } else if (input.startsWith('<![CDATA[', position)) {
    appendText(reader, readUntil(reader, '<![CDATA[', ']]>', 'CDATA section'));
  } else if (input.startsWith('<!DOCTYPE', position)) {
    skipDoctype(reader);
  } else if (input.startsWith('<?', position)) {
    readUntil(reader, '<?', '?>', 'processing instruction');
  } else if (input.startsWith('</', position)) {
    readEndTag(reader);
  } else {
    readStartTag(reader);
  }
}

function readUntil(reader: Reader, start: string, end: string, construct: string): string {
  const from = reader.position + start.length;
  const to = reader.input.indexOf(end, from);
  if (to === -1) {
    throw new Error(`unterminated ${construct}`);
  }
  reader.position = to + end.length;
  return reader.input.slice(from, to);
}

function readText(reader: Reader): void {
  const next = reader.input.indexOf('<', reader.position);
  const end = next === -1 ? reader.input.length : next;
  const text = reader.input.slice(reader.position, end);
  reader.position = end;
  if (reader.open.length === 0 && text.trim() !== '') {
    throw new Error('text outside of the root element');
  }
  appendText(reader, decode(text));
}

function appendText(reader: Reader, text: string): void {
  const element = reader.open.at(-1);
  if (element !== undefined) {
    element.text += text;
  }
}

function skipDoctype(reader: Reader): void {
  let subsetDepth = 0;
  reader.position += '<!DOCTYPE'.length;
  for (;;) {
    const delimiter = nextDoctypeDelimiter(reader);
    if (delimiter === '>' && subsetDepth === 0) {
      return;
    }
    if (delimiter === '[') {
      subsetDepth += 1;
    } else if (delimiter === ']') {
      subsetDepth -= 1;
    }
  }
}

/** Skips quoted literals and comments, which may contain brackets. */
function nextDoctypeDelimiter(reader: Reader): string {
  DOCTYPE_DELIMITER.lastIndex = reader.position;
  const match = DOCTYPE_DELIMITER.exec(reader.input);
  if (match === null) {
    throw new Error('unterminated DOCTYPE');
  }
  const [delimiter] = match;
  reader.position = match.index;
  if (delimiter === '<!--') {
    readUntil(reader, delimiter, '-->', 'comment');
  } else if (delimiter === '"' || delimiter === "'") {
    readUntil(reader, delimiter, delimiter, 'DOCTYPE');
  } else {
    reader.position += 1;
  }
  return delimiter;
}

function readStartTag(reader: Reader): void {
  reader.position += 1;
  const name = readName(reader);
  const attributes = readAttributes(reader);
  const selfClosing = reader.input.startsWith('/>', reader.position);
  if (!selfClosing && reader.input[reader.position] !== '>') {
    throw new Error(`unterminated tag <${name}>`);
  }
  reader.position += selfClosing ? 2 : 1;
  const element: XmlElement = { name, attributes, children: [], text: '' };
  attach(reader, element);
  if (!selfClosing) {
    reader.open.push(element);
  }
}

function attach(reader: Reader, element: XmlElement): void {
  const parent = reader.open.at(-1);
  if (parent !== undefined) {
    parent.children.push(element);
    return;
  }
  if (reader.root !== undefined) {
    throw new Error('more than one root element');
  }
  reader.root = element;
}

function readEndTag(reader: Reader): void {
  reader.position += 2;
  const name = readName(reader);
  skipSpace(reader);
  if (reader.input[reader.position] !== '>') {
    throw new Error(`unterminated tag </${name}>`);
  }
  reader.position += 1;
  if (reader.open.pop()?.name !== name) {
    throw new Error(`mismatched closing tag </${name}>`);
  }
}

function readName(reader: Reader): string {
  NAME.lastIndex = reader.position;
  const name = NAME.exec(reader.input)?.[0];
  if (name === undefined) {
    throw new Error(`invalid markup at offset ${reader.position}`);
  }
  reader.position += name.length;
  return name;
}

function skipSpace(reader: Reader): void {
  SPACE.lastIndex = reader.position;
  reader.position += SPACE.exec(reader.input)?.[0].length ?? 0;
}

function readAttributes(reader: Reader): Map<string, string> {
  const attributes = new Map<string, string>();
  for (;;) {
    skipSpace(reader);
    const next = reader.input[reader.position];
    if (next === undefined || next === '>' || next === '/') {
      return attributes;
    }
    const name = readName(reader);
    attributes.set(name, readAttributeValue(reader, name));
  }
}

function readAttributeValue(reader: Reader, name: string): string {
  skipSpace(reader);
  if (reader.input[reader.position] !== '=') {
    throw new Error(`attribute "${name}" has no value`);
  }
  reader.position += 1;
  skipSpace(reader);
  const quote = reader.input[reader.position];
  if (quote !== '"' && quote !== "'") {
    throw new Error(`attribute "${name}" is not quoted`);
  }
  return decode(readUntil(reader, quote, quote, 'attribute value'));
}

function decode(text: string): string {
  return text.replace(REFERENCE, (reference: string, entity: string | undefined) => {
    const decoded = entity === undefined ? undefined : decodeEntity(entity);
    if (decoded === undefined) {
      throw new Error(`invalid entity reference "${reference}"`);
    }
    return decoded;
  });
}

function decodeEntity(entity: string): string | undefined {
  const numeric = /^#(?:x([\da-fA-F]+)|(\d+))$/.exec(entity);
  if (numeric === null) {
    return NAMED_ENTITIES.get(entity);
  }
  const [, hex, decimal] = numeric;
  const code = hex === undefined ? Number(decimal) : Number.parseInt(hex, 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : undefined;
}
