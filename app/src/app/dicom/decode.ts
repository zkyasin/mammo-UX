import openjph, { OpenJPH } from '@cornerstonejs/codec-openjph';
import wasmBinary from '@cornerstonejs/codec-openjph/wasm';

/** A decoded grayscale frame, one unsigned value per pixel, row by row. */
export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint16Array;
}

/** Messages between the decoder and its workers. */
export interface DecodeRequest {
  readonly id: number;
  readonly bytes: Uint8Array;
}

export type DecodeResponse =
  { readonly id: number; readonly frame: Frame } | { readonly id: number; readonly error: string };

let codec: Promise<OpenJPH> | undefined;

export async function decodeHTJ2K(bytes: Uint8Array): Promise<Frame> {
  codec ??= openjph({ wasmBinary });
  const decoder = new (await codec).HTJ2KDecoder();
  try {
    decoder.getEncodedBuffer(bytes.length).set(bytes);
    decoder.decode();
    const { width, height, bitsPerSample, componentCount, isSigned } = decoder.getFrameInfo();
    if (componentCount !== 1 || isSigned || bitsPerSample > 16) {
      throw new Error('Expected one unsigned component of up to 16 bits');
    }
    // Copy out of the WebAssembly memory, which the next decode reuses.
    return { width, height, pixels: new Uint16Array(decoder.getDecodedBuffer().slice().buffer) };
  } finally {
    decoder.delete();
  }
}
