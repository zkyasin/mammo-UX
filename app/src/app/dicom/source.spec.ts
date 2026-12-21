import fixture from '../../testing/fixture.dcm';
import reference from '../../testing/fixture.u16';
import { decodeHTJ2K } from './decode';
import { openImage } from './source';

/** Serves the fixture like a static server that honours range requests. */
const server: typeof fetch = async (_, init) => {
  const range = new Headers(init?.headers).get('Range');
  const [start, end] = range!.match(/\d+/g)!.map(Number);
  return new Response(fixture.slice(start, end + 1), { status: 206 });
};

describe('openImage', () => {
  it('fetches each frame on its own and decodes it to the pixels pydicom reads', async () => {
    const image = await openImage('fixture.dcm', server);
    const expected = new Uint16Array(reference.slice().buffer);
    const size = image.info.rows * image.info.columns;
    for (let i = 0; i < image.info.frames; i++) {
      const frame = await decodeHTJ2K(await image.frame(i));
      expect([frame.width, frame.height]).toEqual([64, 48]);
      expect(frame.pixels).toEqual(expected.subarray(i * size, (i + 1) * size));
    }
  });

  it('reads the start of a frame, which holds the image at a lower resolution', async () => {
    const image = await openImage('fixture.dcm', server);
    const whole = await image.frame(1);
    const start = await image.frame(1, 1 / 2);
    expect(start.length).toBeLessThan(whole.length * 0.6);
    const preview = await decodeHTJ2K(start, 1);
    expect([preview.width, preview.height]).toEqual([32, 24]);
    expect(preview.pixels).toEqual((await decodeHTJ2K(whole, 1)).pixels);
  });

  it('reads from the address it was redirected to, until that address is refused', async () => {
    const asked: string[] = [];
    const refused = new Set<string>();
    let redirects = 0;
    const cdn: typeof fetch = async (input, init) => {
      const target = String(input);
      asked.push(target);
      if (refused.has(target)) return new Response(null, { status: 403 });
      const response = await server(input, init);
      if (target !== 'fixture.dcm') return response;
      return Object.defineProperties(response, {
        redirected: { value: true },
        url: { value: `signed-${redirects++}` },
      });
    };
    const image = await openImage('fixture.dcm', cdn);
    await image.frame(0);
    refused.add('signed-0');
    const frame = await decodeHTJ2K(await image.frame(1));
    await image.frame(2);
    expect(asked).toEqual(['fixture.dcm', 'signed-0', 'signed-0', 'fixture.dcm', 'signed-1']);
    const size = image.info.rows * image.info.columns;
    expect(frame.pixels).toEqual(new Uint16Array(reference.slice().buffer, size * 2, size));
  });

  it('works with a server that ignores ranges', async () => {
    const whole: typeof fetch = async () => new Response(fixture.slice());
    const image = await openImage('fixture.dcm', whole);
    expect((await image.frame(2)).length).toBeGreaterThan(0);
  });
});
