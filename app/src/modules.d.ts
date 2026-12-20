/** The part of the OpenJPH WebAssembly build that the viewer uses. */
declare module '@cornerstonejs/codec-openjph' {
  interface FrameInfo {
    width: number;
    height: number;
    bitsPerSample: number;
    componentCount: number;
    isSigned: boolean;
  }
  interface HTJ2KDecoder {
    getEncodedBuffer(length: number): Uint8Array;
    decode(): void;
    getFrameInfo(): FrameInfo;
    getDecodedBuffer(): Uint8Array;
    delete(): void;
  }
  export interface OpenJPH {
    HTJ2KDecoder: new () => HTJ2KDecoder;
  }
  export default function openjph(options: { wasmBinary: Uint8Array }): Promise<OpenJPH>;
}

/** Files that the build inlines as bytes (see "loader" in angular.json). */
declare module '@cornerstonejs/codec-openjph/wasm' {
  const bytes: Uint8Array;
  export default bytes;
}
declare module '*.dcm' {
  const bytes: Uint8Array;
  export default bytes;
}
declare module '*.u16' {
  const bytes: Uint8Array;
  export default bytes;
}
