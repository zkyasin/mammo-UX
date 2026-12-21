import { DestroyRef } from '@angular/core';

import { Point } from './camera';
import { Gestures } from './gestures';

export type Listen = <K extends keyof HTMLElementEventMap>(
  type: K,
  handle: (event: HTMLElementEventMap[K]) => void,
) => void;

/** A point of an event, in CSS pixels of the canvas. */
export const at = (event: MouseEvent): Point => ({ x: event.offsetX, y: event.offsetY });

/**
 * Send a canvas's pointers to a gesture engine, outside Angular's change detection, and call
 * `changed` after every event. Returns a function to listen to more events the same way.
 */
export function listenTo(
  canvas: HTMLCanvasElement,
  gestures: Gestures,
  destroyRef: DestroyRef,
  changed: () => void,
): Listen {
  const on: Listen = (type, handle) => {
    const listener = (event: HTMLElementEventMap[typeof type]) => {
      handle(event);
      changed();
    };
    canvas.addEventListener(type, listener, { passive: false });
    destroyRef.onDestroy(() => canvas.removeEventListener(type, listener));
  };
  on('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    gestures.down(e.pointerId, at(e), e.timeStamp, e.button, e.pointerType === 'pen');
  });
  on('pointermove', (e) => gestures.move(e.pointerId, at(e), e.timeStamp));
  on('pointerup', (e) => gestures.up(e.pointerId, at(e), e.timeStamp));
  on('pointercancel', (e) => gestures.cancel(e.pointerId, e.timeStamp));
  on('contextmenu', (e) => e.preventDefault());
  return on;
}
