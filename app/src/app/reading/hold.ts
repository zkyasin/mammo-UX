import { Component, output } from '@angular/core';

/** The button a thumb holds while a finger changes the contrast, in the thumb variant. */
@Component({
  selector: 'app-hold',
  template: `
    <button
      type="button"
      (pointerdown)="hold($event, true)"
      (pointerup)="hold($event, false)"
      (pointercancel)="hold($event, false)"
    >
      Hold
    </button>
  `,
  styles: `
    button {
      width: 56px;
      height: 48px;
      border: 0;
      border-radius: 6px;
      background: var(--line);
      color: var(--ink);
      font: inherit;
      touch-action: none;
    }
    button:active {
      background: var(--accent);
    }
  `,
})
export class Hold {
  readonly held = output<boolean>();

  protected hold(event: PointerEvent, held: boolean): void {
    if (held) (event.currentTarget as Element).setPointerCapture(event.pointerId);
    this.held.emit(held);
  }
}
