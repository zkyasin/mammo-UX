import { httpResource } from '@angular/common/http';
import { Injectable } from '@angular/core';

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Finding extends Box {
  /** The frame where the lesion is sharpest. */
  readonly slice: number;
  readonly class: string;
  readonly distortion: boolean;
}

/** One view of a study, as described by the dataset manifest. Coordinates are image pixels,
 *  after the optional 180 degree rotation that puts the chest wall at the image edge. */
export interface CaseView {
  readonly view: string;
  readonly laterality: 'L' | 'R';
  readonly position: 'CC' | 'MLO';
  readonly file: string;
  readonly rotate180: boolean;
  readonly crop: Box;
  /** The breast's point farthest from the chest wall: the nipple in a well positioned view. */
  readonly nipple: { readonly x: number; readonly y: number };
  /** Where each block of 16 x 16 pixels is in focus. */
  readonly focus: {
    readonly file: string;
    readonly block: number;
    readonly width: number;
    readonly height: number;
  };
  /** A simulated stereotactic pair: see the dataset card. */
  readonly stereo: {
    readonly file: string;
    readonly angle: number;
    /** How far a structure moves sideways per frame of height, in pixels. */
    readonly shiftPerFrame: number;
    readonly frameSpacing: number;
  };
  readonly findings: readonly Finding[];
}

export interface Study {
  readonly id: string;
  readonly patient: string;
  readonly views: readonly CaseView[];
}

interface Manifest {
  readonly studies: readonly Study[];
}

/** The published cases: https://huggingface.co/datasets/Ya-SinZ/pinpoint-cases */
@Injectable({ providedIn: 'root' })
export class Dataset {
  readonly url = 'https://huggingface.co/datasets/Ya-SinZ/pinpoint-cases/resolve/main/';
  readonly studies = httpResource<readonly Study[]>(() => this.url + 'manifest.json', {
    parse: (manifest) => (manifest as Manifest).studies,
    defaultValue: [],
  });
}
