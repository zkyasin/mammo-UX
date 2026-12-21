import { CaseView } from '../dataset';
import { ImageInfo } from '../dicom/image';
import { Stack } from '../dicom/stack';
import { Pane } from './pane';

const frames = new Map(
  [3, 4, 5].map((i) => [i, { width: 2, height: 1, pixels: Uint16Array.of(i * 10, 0) }]),
);
const stack = {
  get: (i: number) => frames.get(i),
  nearest: () => 5,
} as unknown as Stack;

const pane = (frames = stack) => {
  const p = new Pane({} as CaseView);
  p.info = { frames: 10 } as ImageInfo;
  p.stack = frames;
  return p;
};

describe('Pane', () => {
  it('shows the frame in view once, then nothing new until it changes', () => {
    const p = pane();
    p.slice.set(4);
    expect([...p.compose()!.pixels]).toEqual([40, 0]);
    expect(p.compose()).toBeUndefined();
  });

  it('averages the frames of a slab', () => {
    const p = pane();
    p.slice.set(4);
    p.slab = 3;
    expect([...p.compose()!.pixels]).toEqual([40, 0]);
    p.slice.set(3);
    expect([...p.compose()!.pixels]).toEqual([35, 0]);
  });

  it('shows the nearest decoded frame while the one in view loads', () => {
    const p = pane();
    p.slice.set(9);
    expect([...p.compose()!.pixels]).toEqual([50, 0]);
  });

  it('shows the preview, once it comes, until a frame is decoded', () => {
    const loading = { get: () => undefined, nearest: () => undefined } as unknown as Stack;
    const p = pane(loading);
    expect(p.compose()).toBeUndefined();
    loading.preview = { width: 1, height: 1, pixels: Uint16Array.of(7) };
    expect(p.compose()).toBe(loading.preview);
    expect(p.compose()).toBeUndefined();
    expect(p.pixels).toBeUndefined();
  });

  it('reads the focus map at an image point', () => {
    const p = pane();
    p.focus = {
      block: 16,
      width: 2,
      height: 1,
      slices: Uint8Array.of(7, 8),
      confidence: Uint8Array.of(51, 255),
    };
    expect(p.focusAt(20, 5)).toEqual({ slice: 8, confidence: 1 });
    expect(p.focusAt(40, 5)).toBeUndefined();
  });

  it('keeps a flick on the rail within the stack', () => {
    const p = pane();
    p.scrub(5, 0);
    p.scrub(8, 40);
    p.release(45);
    for (let i = 0; i < 200 && p.slice.moving; i++) p.slice.step(1 / 60, 0.001);
    expect(p.frame).toBe(9);
  });
});
