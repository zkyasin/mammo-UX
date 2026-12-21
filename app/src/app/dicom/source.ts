import { describe, FrameRange, ImageInfo } from './image';
import { readHeader, Truncated } from './reader';

/** A multi-frame DICOM file on a server, read with HTTP range requests. */
export interface RemoteImage {
  readonly info: ImageInfo;
  /** The compressed bytes of one frame, or of its first `share` of them. */
  frame(index: number, share?: number): Promise<Uint8Array>;
}

const FIRST_READ = 64 * 1024;
const ITEM = 0xfffee000;

export async function openImage(url: string, fetcher: typeof fetch = fetch): Promise<RemoteImage> {
  const read = (offset: number, length: number) => readRange(fetcher, url, offset, length);
  const { info, frames } = describe(await readGrowing(read));
  return {
    info,
    async frame(index: number, share = 1) {
      const range = frames[index];
      if (!range) throw new RangeError(`Frame ${index} of ${frames.length}`);
      const length = 8 + Math.ceil((range.length - 8) * share);
      return fragment(await read(range.offset, length), range);
    },
  };
}

/** Read the header from a first chunk, four times larger at each try until it fits. */
async function readGrowing(read: (offset: number, length: number) => Promise<Uint8Array>) {
  for (let length = FIRST_READ; ; length *= 4) {
    const bytes = await read(0, length);
    try {
      return readHeader(bytes);
    } catch (error) {
      if (!(error instanceof Truncated) || bytes.length < length) throw error;
    }
  }
}

/** The value of the single fragment item holding a frame. */
function fragment(bytes: Uint8Array, range: FrameRange): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = ((view.getUint16(0, true) << 16) | view.getUint16(2, true)) >>> 0;
  if (tag !== ITEM || view.getUint32(4, true) < range.length - 8) {
    throw new Error('Expected each frame in a single fragment');
  }
  return bytes.subarray(8);
}

async function readRange(
  fetcher: typeof fetch,
  url: string,
  offset: number,
  length: number,
): Promise<Uint8Array> {
  const response = await fetcher(url, {
    headers: { Range: `bytes=${offset}-${offset + length - 1}` },
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // A server that ignores the range sends the whole file.
  return response.status === 206 ? bytes : bytes.subarray(offset, offset + length);
}
