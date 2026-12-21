import { Frame } from './decode';
import { RemoteImage } from './source';
import { Stack } from './stack';

const image = (frames: number, fail = new Set<number>()) =>
  ({
    info: { frames },
    frame: async (i: number) => {
      if (fail.has(i)) throw new Error('network');
      return Uint8Array.of(i);
    },
  }) as unknown as RemoteImage;
const decode = async (bytes: Uint8Array): Promise<Frame> => ({
  width: 1,
  height: 1,
  pixels: Uint16Array.of(bytes[0]),
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Stack', () => {
  it('loads the frames nearest the one in view first', async () => {
    const order: number[] = [];
    const stack = new Stack(image(20), decode, 6, (i) => order.push(i));
    stack.focus(10);
    for (let i = 0; i < 5; i++) await settle();
    // The first 10 is the preview.
    expect(order.slice(0, 5)).toEqual([10, 10, 11, 9, 12]);
    expect([...stack.decoded].sort((a, b) => a - b)).toEqual([8, 9, 10, 11, 12, 13]);
  });

  it('shows a preview of the frame in view, then loads that frame before the others', async () => {
    const asked: string[] = [];
    const source = image(20);
    const frame = source.frame.bind(source);
    const stack = new Stack(source, decode, 6, () => undefined);
    source.frame = (i: number, share?: number) => {
      const shown = stack.decoded.join() || (stack.preview ? 'preview' : 'nothing');
      asked.push(`${share ? 'start of ' : ''}${i} with ${shown} shown`);
      return frame(i);
    };
    stack.focus(10);
    for (let i = 0; i < 5; i++) await settle();
    expect(asked.slice(0, 3)).toEqual([
      'start of 10 with nothing shown',
      '10 with preview shown',
      '11 with 10 shown',
    ]);
    expect(stack.preview).toBeUndefined();
  });

  it('makes room by dropping the frames farthest from the one in view', async () => {
    const stack = new Stack(image(20), decode, 3, () => undefined);
    stack.focus(2);
    for (let i = 0; i < 5; i++) await settle();
    stack.focus(15);
    for (let i = 0; i < 5; i++) await settle();
    expect([2, 3, 14, 15, 16].map((i) => stack.get(i) !== undefined)).toEqual([
      false,
      false,
      true,
      true,
      true,
    ]);
    expect(stack.nearest(5)).toBe(14);
  });

  it('does not ask again for a frame that failed', async () => {
    const asked: number[] = [];
    const source = image(5, new Set([1]));
    const frame = source.frame.bind(source);
    source.frame = (i: number) => (asked.push(i), frame(i));
    const stack = new Stack(source, decode, 5, () => undefined);
    stack.focus(0);
    for (let i = 0; i < 5; i++) await settle();
    stack.focus(0);
    await settle();
    expect(asked.filter((i) => i === 1)).toHaveLength(1);
  });
});
