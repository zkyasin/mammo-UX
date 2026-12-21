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
    expect(order.slice(0, 4)).toEqual([10, 11, 9, 12]);
    expect(order.sort((a, b) => a - b)).toEqual([8, 9, 10, 11, 12, 13]);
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
