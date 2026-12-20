/**
 * A small reader for the header of DICOM Part 10 files encoded in Explicit VR Little Endian, the
 * encoding of every compressed transfer syntax. It stops at the pixel data and keeps each value as
 * a byte range, decoded on request.
 */

export type Tag = number;

interface Element {
  readonly vr: string;
  readonly offset: number;
  readonly length: number;
  readonly items?: readonly DataSet[];
}

/** Thrown when the header runs past the bytes received: fetch more and read again. */
export class Truncated extends Error {
  constructor() {
    super('DICOM header truncated');
  }
}

export class DataSet {
  constructor(
    private readonly bytes: Uint8Array,
    private readonly elements: ReadonlyMap<Tag, Element>,
  ) {}

  has(tag: Tag): boolean {
    return this.elements.has(tag);
  }

  text(tag: Tag): string | undefined {
    const e = this.elements.get(tag);
    return e && ascii(this.bytes, e.offset, e.length).replace(/[\s\0]+$/, '');
  }

  /** Values of a numeric string (DS, IS), or of a binary VR (US, UV). */
  numbers(tag: Tag): number[] {
    const e = this.elements.get(tag);
    if (!e) return [];
    const view = new DataView(this.bytes.buffer, this.bytes.byteOffset + e.offset, e.length);
    switch (e.vr) {
      case 'US':
        return Array.from({ length: e.length / 2 }, (_, i) => view.getUint16(i * 2, true));
      case 'OV':
      case 'UV':
        return Array.from({ length: e.length / 8 }, (_, i) =>
          Number(view.getBigUint64(i * 8, true)),
        );
      default:
        return (this.text(tag) ?? '').split('\\').filter(Boolean).map(Number);
    }
  }

  number(tag: Tag): number | undefined {
    return this.numbers(tag)[0];
  }

  /** The first item of a sequence. */
  item(tag: Tag): DataSet | undefined {
    return this.elements.get(tag)?.items?.[0];
  }
}

export interface Header {
  readonly dataSet: DataSet;
  readonly transferSyntax: string;
  /** Offset of the first fragment item, after the basic offset table. */
  readonly fragments: number;
}

const TRANSFER_SYNTAX: Tag = 0x00020010;
const PIXEL_DATA: Tag = 0x7fe00010;
const ITEM: Tag = 0xfffee000;
const ITEM_END: Tag = 0xfffee00d;
const SEQUENCE_END: Tag = 0xfffee0dd;
const UNDEFINED = 0xffffffff;
const LONG_LENGTH = new Set([
  'OB', 'OD', 'OF', 'OL', 'OV', 'OW', 'SQ', 'SV', 'UC', 'UN', 'UR', 'UT', 'UV',
]); // prettier-ignore
const IMPLICIT_OR_BIG_ENDIAN = new Set(['1.2.840.10008.1.2', '1.2.840.10008.1.2.2']);

/** Read the file meta information and the data set up to encapsulated pixel data. */
export function readHeader(bytes: Uint8Array): Header {
  if (bytes.length < 132) throw new Truncated();
  if (ascii(bytes, 128, 4) !== 'DICM') throw new Error('Not a DICOM Part 10 file');
  const cursor = new Cursor(bytes, 132);
  const elements = new Map<Tag, Element>();
  readElements(cursor, Infinity, elements, (tag) => tag >>> 16 !== 0x0002);
  const transferSyntax = new DataSet(bytes, elements).text(TRANSFER_SYNTAX) ?? '';
  if (IMPLICIT_OR_BIG_ENDIAN.has(transferSyntax)) {
    throw new Error(`Unsupported transfer syntax ${transferSyntax}`);
  }
  readElements(cursor, Infinity, elements, (tag) => tag === PIXEL_DATA);
  cursor.skip(8); // pixel data tag, VR and reserved bytes
  if (cursor.u32() !== UNDEFINED) throw new Error('Pixel data is not encapsulated');
  if (cursor.tag() !== ITEM) throw new Error('Missing basic offset table');
  cursor.skip(cursor.u32());
  return { dataSet: new DataSet(bytes, elements), transferSyntax, fragments: cursor.offset };
}

function readElements(
  cursor: Cursor,
  end: number,
  into: Map<Tag, Element>,
  stop: (tag: Tag) => boolean = () => false,
): void {
  while (cursor.offset < end) {
    const start = cursor.offset;
    const tag = cursor.tag();
    if (tag === ITEM_END) {
      cursor.skip(4);
      return;
    }
    if (stop(tag)) {
      cursor.offset = start;
      return;
    }
    const vr = ascii(cursor.bytes, cursor.offset, 2);
    cursor.skip(2);
    let length: number;
    if (LONG_LENGTH.has(vr)) {
      cursor.skip(2);
      length = cursor.u32();
    } else {
      length = cursor.u16();
    }
    if (vr === 'SQ') {
      into.set(tag, { vr, offset: cursor.offset, length, items: readItems(cursor, length) });
    } else if (length === UNDEFINED) {
      throw new Error(`Undefined length on ${vr} element ${tag.toString(16)}`);
    } else {
      cursor.need(length);
      into.set(tag, { vr, offset: cursor.offset, length });
      cursor.skip(length);
    }
  }
}

function readItems(cursor: Cursor, length: number): DataSet[] {
  const end = length === UNDEFINED ? Infinity : cursor.offset + length;
  const items: DataSet[] = [];
  while (cursor.offset < end) {
    const tag = cursor.tag();
    const itemLength = cursor.u32();
    if (tag === SEQUENCE_END) break;
    if (tag !== ITEM) throw new Error(`Unexpected tag ${tag.toString(16)} in a sequence`);
    const elements = new Map<Tag, Element>();
    readElements(
      cursor,
      itemLength === UNDEFINED ? Infinity : cursor.offset + itemLength,
      elements,
    );
    items.push(new DataSet(cursor.bytes, elements));
  }
  return items;
}

class Cursor {
  private readonly view: DataView;

  constructor(
    readonly bytes: Uint8Array,
    public offset: number,
  ) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  need(length: number): void {
    if (this.offset + length > this.bytes.length) throw new Truncated();
  }

  skip(length: number): void {
    this.need(length);
    this.offset += length;
  }

  u16(): number {
    this.need(2);
    const value = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return value;
  }

  u32(): number {
    this.need(4);
    const value = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return value;
  }

  tag(): Tag {
    return ((this.u16() << 16) | this.u16()) >>> 0;
  }
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  if (offset + length > bytes.length) throw new Truncated();
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}
