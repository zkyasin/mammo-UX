/// <reference lib="webworker" />

import { DecodeRequest, DecodeResponse, decodeHTJ2K } from './decode';

addEventListener('message', async ({ data: { id, bytes } }: MessageEvent<DecodeRequest>) => {
  try {
    const frame = await decodeHTJ2K(bytes);
    postMessage({ id, frame } satisfies DecodeResponse, [frame.pixels.buffer]);
  } catch (error) {
    postMessage({ id, error: String(error) } satisfies DecodeResponse);
  }
});
