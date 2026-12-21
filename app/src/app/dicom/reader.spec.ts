import fixture from '../../testing/fixture.dcm';
import { describe as describeImage } from './image';
import { readHeader, Truncated } from './reader';

describe('readHeader', () => {
  it('reads the header of a tomosynthesis file up to its pixel data', () => {
    const header = readHeader(fixture);
    expect(header.transferSyntax).toBe('1.2.840.10008.1.2.4.202');
    expect(header.dataSet.text(0x00080060)).toBe('MG');
    expect(fixture.length).toBeGreaterThan(header.fragments);
  });

  it('asks for more bytes when the header is cut', () => {
    expect(() => readHeader(fixture.subarray(0, 2000))).toThrow(Truncated);
  });

  it('rejects files that are not DICOM', () => {
    expect(() => readHeader(new Uint8Array(200))).toThrow('Not a DICOM Part 10 file');
  });
});

describe('describe', () => {
  it('finds the window in the shared functional groups and one range per frame', () => {
    const { info, frames } = describeImage(readHeader(fixture));
    expect(info).toMatchObject({
      rows: 48,
      columns: 64,
      frames: 3,
      bitsStored: 10,
      inverted: false,
      rescale: { slope: 1, intercept: 0 },
      window: { center: 512, width: 512, fn: 'LINEAR' },
      thickness: 64,
    });
    expect(frames).toHaveLength(3);
    expect(frames.at(-1)!.offset + frames.at(-1)!.length).toBeLessThanOrEqual(fixture.length);
  });
});
