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
  readonly level: number;
}

export type DecodeResponse =
  { readonly id: number; readonly frame: Frame } | { readonly id: number; readonly error: string };

let codec: Promise<OpenJPH> | undefined;

/**
 * Decode an HTJ2K frame, or its image halved `level` times. A reduced image needs only the first
 * bytes of a frame stored in resolution-first (RPCL) order.
 */
export async function decodeHTJ2K(bytes: Uint8Array, level = 0): Promise<Frame> {
  codec ??= openjph({ wasmBinary });
  const decoder = new (await codec).HTJ2KDecoder();
  try {
    decoder.getEncodedBuffer(bytes.length).set(bytes);
    if (level) decoder.decodeSubResolution(level, 0);
    else decoder.decode();
    const { bitsPerSample, componentCount, isSigned } = decoder.getFrameInfo();
    if (componentCount !== 1 || isSigned || bitsPerSample > 16) {
      throw new Error('Expected one unsigned component of up to 16 bits');
    }
    const { width, height } = decoder.calculateSizeAtDecompositionLevel(level);
    // Copy out of the WebAssembly memory, which the next decode reuses.
    return { width, height, pixels: new Uint16Array(decoder.getDecodedBuffer().slice().buffer) };
  } finally {
    decoder.delete();
  }
}
