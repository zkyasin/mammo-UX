import { DestroyRef, inject, Injectable } from '@angular/core';

import type { DecodeRequest, DecodeResponse, Frame } from './decode';

/** Decodes frames on a few workers, so that decoding never delays a gesture. */
@Injectable({ providedIn: 'root' })
export class Decoder {
  private workers: Worker[] = [];
  private readonly pending = new Map<
    number,
    { resolve: (frame: Frame) => void; reject: (error: Error) => void }
  >();
  private nextId = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.workers.forEach((worker) => worker.terminate()));
  }

  /**
   * Decode an HTJ2K frame, or its image halved `level` times. The bytes are moved to the worker
   * and can't be used afterwards.
   */
  decode(bytes: Uint8Array, level = 0): Promise<Frame> {
    if (!this.workers.length) this.workers = this.start();
    const id = this.nextId++;
    const worker = this.workers[id % this.workers.length];
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ id, bytes, level } satisfies DecodeRequest, [bytes.buffer]);
    });
  }

  private start(): Worker[] {
    return Array.from(
      { length: Math.min(4, Math.max(1, navigator.hardwareConcurrency - 1)) },
      () => {
        const worker = new Worker(new URL('./decode.worker', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }: MessageEvent<DecodeResponse>) => this.settle(data);
        return worker;
      },
    );
  }

  private settle(response: DecodeResponse): void {
    const request = this.pending.get(response.id);
    this.pending.delete(response.id);
    if ('frame' in response) request?.resolve(response.frame);
    else request?.reject(new Error(response.error));
  }
}
