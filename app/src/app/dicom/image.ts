import { DataSet, Header, Tag } from './reader';

const VOI_FUNCTIONS = ['LINEAR', 'LINEAR_EXACT', 'SIGMOID'] as const;
export type VoiFunction = (typeof VOI_FUNCTIONS)[number];

/** A VOI window: which modality values span the display's gray levels, and how. */
export interface Voi {
  readonly center: number;
  readonly width: number;
  readonly fn: VoiFunction;
}

/** What the viewer needs to know about a grayscale multi-frame image. */
export interface ImageInfo {
  readonly sopInstanceUid: string;
  readonly sopClassUid: string;
  readonly studyInstanceUid: string;
  readonly patientId: string;
  readonly patientName: string;
  readonly rows: number;
  readonly columns: number;
  readonly frames: number;
  readonly bitsStored: number;
  /** MONOCHROME1 shows the lowest value as white. */
  readonly inverted: boolean;
  readonly rescale: { readonly slope: number; readonly intercept: number };
  readonly window?: Voi;
  /** The compressed breast's thickness, in millimetres, when the header gives it. */
  readonly thickness?: number;
}

/** Byte range of one compressed frame in the file, item header included. */
export interface FrameRange {
  readonly offset: number;
  readonly length: number;
}

const HTJ2K = new Set([
  '1.2.840.10008.1.2.4.201',
  '1.2.840.10008.1.2.4.202',
  '1.2.840.10008.1.2.4.203',
]);

const T = {
  sopClassUid: 0x00080016,
  sopInstanceUid: 0x00080018,
  patientName: 0x00100010,
  patientId: 0x00100020,
  studyInstanceUid: 0x0020000d,
  samplesPerPixel: 0x00280002,
  photometric: 0x00280004,
  frames: 0x00280008,
  rows: 0x00280010,
  columns: 0x00280011,
  bitsAllocated: 0x00280100,
  bitsStored: 0x00280101,
  pixelRepresentation: 0x00280103,
  windowCenter: 0x00281050,
  windowWidth: 0x00281051,
  rescaleIntercept: 0x00281052,
  rescaleSlope: 0x00281053,
  voiFunction: 0x00281056,
  frameVoiLut: 0x00289132,
  pixelValueTransformation: 0x00289145,
  sharedFunctionalGroups: 0x52009229,
  xray3dAcquisition: 0x00189507,
  bodyPartThickness: 0x001811a0,
  extendedOffsetTable: 0x7fe00001,
  extendedOffsetTableLengths: 0x7fe00002,
} satisfies Record<string, Tag>;

export function describe({ dataSet: ds, transferSyntax, fragments }: Header): {
  info: ImageInfo;
  frames: FrameRange[];
} {
  if (!HTJ2K.has(transferSyntax)) throw new Error(`Expected HTJ2K, got ${transferSyntax}`);
  const photometric = ds.text(T.photometric);
  if (
    ds.number(T.samplesPerPixel) !== 1 ||
    ds.number(T.bitsAllocated) !== 16 ||
    ds.number(T.pixelRepresentation) !== 0 ||
    (photometric !== 'MONOCHROME1' && photometric !== 'MONOCHROME2')
  ) {
    throw new Error('Expected unsigned 16-bit grayscale pixels');
  }

  const shared = ds.item(T.sharedFunctionalGroups);
  /** A value of the image, or of a functional group macro shared by all its frames. */
  const value = (macro: Tag, tag: Tag) => ds.number(tag) ?? shared?.item(macro)?.number(tag);
  const voi = ds.has(T.windowCenter) ? ds : shared?.item(T.frameVoiLut);

  const offsets = ds.numbers(T.extendedOffsetTable);
  const lengths = ds.numbers(T.extendedOffsetTableLengths);
  const frames = ds.number(T.frames) ?? 1;
  if (offsets.length !== frames || lengths.length !== frames) {
    throw new Error('Expected an extended offset table with one entry per frame');
  }

  return {
    info: {
      sopInstanceUid: ds.text(T.sopInstanceUid) ?? '',
      sopClassUid: ds.text(T.sopClassUid) ?? '',
      studyInstanceUid: ds.text(T.studyInstanceUid) ?? '',
      patientId: ds.text(T.patientId) ?? '',
      patientName: ds.text(T.patientName) ?? '',
      rows: ds.number(T.rows) ?? 0,
      columns: ds.number(T.columns) ?? 0,
      frames,
      bitsStored: ds.number(T.bitsStored) ?? 16,
      inverted: photometric === 'MONOCHROME1',
      rescale: {
        slope: value(T.pixelValueTransformation, T.rescaleSlope) ?? 1,
        intercept: value(T.pixelValueTransformation, T.rescaleIntercept) ?? 0,
      },
      window: voi && voiWindow(voi),
      thickness: ds.item(T.xray3dAcquisition)?.number(T.bodyPartThickness),
    },
    frames: offsets.map((offset, i) => ({ offset: fragments + offset, length: 8 + lengths[i] })),
  };
}

function voiWindow(voi: DataSet): Voi | undefined {
  const center = voi.number(T.windowCenter);
  const width = voi.number(T.windowWidth);
  const fn = voi.text(T.voiFunction) || 'LINEAR';
  if (center === undefined || width === undefined) return undefined;
  if (!VOI_FUNCTIONS.includes(fn as VoiFunction)) throw new Error(`Unknown VOI function ${fn}`);
  return { center, width, fn: fn as VoiFunction };
}

/** The window of the header, or one that spans every value the pixels can hold. */
export function defaultVoi(info: ImageInfo): Voi {
  if (info.window) return info.window;
  const { slope, intercept } = info.rescale;
  const high = ((1 << info.bitsStored) - 1) * slope + intercept;
  return { center: (intercept + high + 1) / 2, width: high - intercept + 1, fn: 'LINEAR' };
}
