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
    /** Decode the image `level` times smaller by half, from as many bytes as there are. */
    decodeSubResolution(level: number, layer: number): void;
    calculateSizeAtDecompositionLevel(level: number): { width: number; height: number };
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

/** The part of dcmjs used to write a structured report. */
declare module 'dcmjs' {
  type Dataset = Record<string, unknown>;
  const dcmjs: {
    data: {
      DicomMetaDictionary: {
        uid(): string;
        denaturalizeDataset(dataset: Dataset): Dataset;
        naturalizeDataset(dataset: Dataset): Dataset;
      };
      DicomDict: new (meta: Dataset) => { dict: Dataset; write(): ArrayBuffer };
      DicomMessage: { readFile(buffer: ArrayBuffer): { dict: Dataset } };
    };
  };
  export default dcmjs;
}
