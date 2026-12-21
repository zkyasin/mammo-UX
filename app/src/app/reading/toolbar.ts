import { Component, input, model, output } from '@angular/core';

import { Voi } from '../dicom/image';
import { AimVariant } from '../motion/aim';
import { ContrastVariant } from '../motion/gestures';
import { Histogram } from './histogram';

const CONTRAST: { id: ContrastVariant; label: string }[] = [
  { id: 'slide', label: 'Slide' },
  { id: 'thumb', label: 'Thumb' },
  { id: 'tap', label: 'Tap' },
];
/** Which views to show: all four, a projection's pair, or the view being read. */
export type Arrangement = 'all' | 'MLO' | 'CC' | 'one';
const ARRANGEMENTS: { id: Arrangement; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'MLO', label: 'MLO' },
  { id: 'CC', label: 'CC' },
  { id: 'one', label: 'One' },
];
const AIM: { id: AimVariant; label: string }[] = [
  { id: 'loupe', label: 'Loupe' },
  { id: 'direct', label: 'Direct' },
];

/** The window and its histogram, and the interaction variants in use. */
@Component({
  selector: 'app-toolbar',
  imports: [Histogram],
  template: `
    @if (contrast() === 'thumb') {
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
    <span class="spacer"></span>
    <div role="group" aria-label="Layout">
      <span class="name">Show</span>
      @for (v of arrangements; track v.id) {
        <button
          type="button"
          [attr.aria-pressed]="arrangement() === v.id"
          (click)="arrangement.set(v.id)"
        >
          {{ v.label }}
        </button>
      }
    </div>
    <div role="group" aria-label="Contrast gesture">
      <span class="name">Contrast</span>
      @for (v of contrasts; track v.id) {
        <button
          type="button"
          [attr.aria-pressed]="contrast() === v.id"
          (click)="contrast.set(v.id)"
        >
          {{ v.label }}
        </button>
      }
    </div>
    <div role="group" aria-label="Aiming">
      <span class="name">Aim</span>
      @for (v of aims; track v.id) {
        <button type="button" [attr.aria-pressed]="aim() === v.id" (click)="aim.set(v.id)">
          {{ v.label }}
        </button>
      }
      <button type="button" [attr.aria-pressed]="magnet()" (click)="magnet.set(!magnet())">
        Magnet
      </button>
    </div>
    <button type="button" [attr.aria-pressed]="findings()" (click)="findings.set(!findings())">
      Findings
    </button>
    <button type="button" [attr.aria-pressed]="coverage()" (click)="coverage.set(!coverage())">
      Coverage
    </button>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 12px;
      height: 64px;
      padding-inline: max(16px, env(safe-area-inset-left)) max(16px, env(safe-area-inset-right));
      background: var(--surface);
      border-top: 1px solid var(--line);
      font-size: 13px;
    }
    app-histogram {
      width: 160px;
      height: 40px;
    }
    output {
      min-width: 104px;
    }
    .spacer {
      flex: 1;
    }
    [role='group'] {
      display: flex;
      align-items: center;
      gap: 2px;
    }
    .name {
      margin-right: 6px;
      color: var(--muted);
    }
    button {
      height: 32px;
      padding: 0 10px;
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
export class Toolbar {
  readonly voi = input.required<Voi>();
  readonly counts = input.required<Uint32Array>();
  readonly max = input.required<number>();
  readonly arrangement = model.required<Arrangement>();
  readonly contrast = model.required<ContrastVariant>();
  readonly aim = model.required<AimVariant>();
  readonly magnet = model.required<boolean>();
  /** Whether to show the Duke annotations. */
  readonly findings = model.required<boolean>();
  /** Whether to show what of each breast has been seen at full resolution. */
  readonly coverage = model.required<boolean>();
  readonly voiChange = output<{ center: number; width: number }>();
  /** Back to the window of the header. */
  readonly restore = output();
  /** Whether the thumb holds the button, for the thumb variant. */
  readonly thumb = output<boolean>();

  protected readonly arrangements = ARRANGEMENTS;
  protected readonly contrasts = CONTRAST;
  protected readonly aims = AIM;
  protected readonly round = Math.round;

  protected hold(event: PointerEvent, held: boolean): void {
    if (held) (event.currentTarget as Element).setPointerCapture(event.pointerId);
    this.thumb.emit(held);
  }
}
