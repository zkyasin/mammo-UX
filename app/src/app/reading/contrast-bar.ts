import { Component, computed, input, model, output } from '@angular/core';

import { Voi } from '../dicom/image';
import { ContrastVariant } from '../motion/gestures';
import { Histogram } from './histogram';

const VARIANTS: { id: ContrastVariant; label: string; hint: string }[] = [
  {
    id: 'slide',
    label: 'Two-finger slide',
    hint: 'Slide two fingers: up brightens, right adds contrast',
  },
  { id: 'thumb', label: 'Thumb hold', hint: 'Hold the button and drag one finger on the image' },
  {
    id: 'tap',
    label: 'Two-finger tap',
    hint: 'Tap the tissue with two fingers to fit the window to it',
  },
];

/** The window of the study, the histogram to set it by hand, and the touch variant in use. */
@Component({
  selector: 'app-contrast-bar',
  imports: [Histogram],
  template: `
    @if (variant() === 'thumb') {
      <button
        type="button"
        class="thumb"
        (pointerdown)="hold($event, true)"
        (pointerup)="hold($event, false)"
        (pointercancel)="hold($event, false)"
      >
        Hold
      </button>
    }
    <app-histogram
      [counts]="counts()"
      [max]="max()"
      [voi]="voi()"
      (voiChange)="voiChange.emit($event)"
    />
    <output>L {{ round(voi().center) }} · W {{ round(voi().width) }}</output>
    <button type="button" (click)="restore.emit()">Reset</button>
    <span class="hint">{{ hint() }}</span>
    <div class="variants" role="group" aria-label="Contrast gesture">
      @for (v of variants; track v.id) {
        <button type="button" [attr.aria-pressed]="variant() === v.id" (click)="variant.set(v.id)">
          {{ v.label }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 16px;
      height: 64px;
      padding-inline: max(16px, env(safe-area-inset-left)) max(16px, env(safe-area-inset-right));
      background: var(--surface);
      border-top: 1px solid var(--line);
      font-size: 13px;
    }
    app-histogram {
      width: 200px;
      height: 40px;
    }
    output {
      min-width: 110px;
    }
    .hint {
      flex: 1;
      color: var(--muted);
    }
    .variants {
      display: flex;
      gap: 4px;
    }
    button {
      height: 32px;
      padding: 0 12px;
      border: 0;
      border-radius: 6px;
      background: none;
      color: var(--muted);
      font: inherit;
    }
    button[aria-pressed='true'] {
      background: var(--line);
      color: var(--ink);
    }
    .thumb {
      width: 56px;
      height: 48px;
      background: var(--line);
      color: var(--ink);
      touch-action: none;
    }
    .thumb:active {
      background: var(--accent);
    }
  `,
})
export class ContrastBar {
  readonly voi = input.required<Voi>();
  readonly counts = input.required<Uint32Array>();
  readonly max = input.required<number>();
  readonly variant = model.required<ContrastVariant>();
  readonly voiChange = output<{ center: number; width: number }>();
  /** Back to the window of the header. */
  readonly restore = output();
  /** Whether the thumb holds the button, for the thumb variant. */
  readonly thumb = output<boolean>();

  protected readonly variants = VARIANTS;
  protected readonly round = Math.round;
  protected readonly hint = computed(() => VARIANTS.find((v) => v.id === this.variant())!.hint);

  protected hold(event: PointerEvent, held: boolean): void {
    if (held) (event.currentTarget as Element).setPointerCapture(event.pointerId);
    this.thumb.emit(held);
  }
}
