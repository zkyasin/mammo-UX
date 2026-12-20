import { Component, computed, input, output } from '@angular/core';

import { Voi } from '../dicom/image';

type Handle = 'low' | 'high' | 'band';

/** Edges of the window band are this easy to grab, in CSS pixels. */
const GRAB = 14;

/**
 * The distribution of the study's stored values, log scaled, under the current window. Dragging
 * inside the band moves the level; dragging an edge moves that edge alone.
 */
@Component({
  selector: 'app-histogram',
  template: `
    <svg
      viewBox="0 0 256 100"
      preserveAspectRatio="none"
      role="slider"
      aria-label="Window"
      aria-valuemin="0"
      [attr.aria-valuemax]="max()"
      [attr.aria-valuenow]="round(voi().center)"
      [attr.aria-valuetext]="'Level ' + round(voi().center) + ', width ' + round(voi().width)"
      (pointerdown)="grab($event)"
      (pointermove)="drag($event)"
      (pointerup)="handle = undefined"
      (pointercancel)="handle = undefined"
    >
      <rect class="band" [attr.x]="band().x" [attr.width]="band().width" height="100" />
      <path [attr.d]="path()" />
    </svg>
  `,
  styles: `
    svg {
      display: block;
      width: 100%;
      height: 100%;
      touch-action: none;
      cursor: ew-resize;
    }
    path {
      fill: var(--muted);
      opacity: 0.6;
    }
    .band {
      fill: var(--accent);
      opacity: 0.25;
    }
  `,
})
export class Histogram {
  readonly counts = input.required<Uint32Array>();
  /** Stored values span [0, max). */
  readonly max = input.required<number>();
  readonly voi = input.required<Voi>();
  readonly voiChange = output<{ center: number; width: number }>();

  protected handle?: Handle;
  private last = 0;
  protected readonly round = Math.round;

  protected readonly path = computed(() => {
    const counts = this.counts();
    const top = Math.log1p(Math.max(...counts)) || 1;
    const bars = [...counts].map((count, i) => `H${i}V${100 - (Math.log1p(count) / top) * 100}`);
    return `M0,100${bars.join('')}H${counts.length}V100Z`;
  });

  protected readonly band = computed(() => {
    const { center, width } = this.voi();
    const scale = 256 / this.max();
    const low = Math.max(0, (center - width / 2) * scale);
    const high = Math.min(256, (center + width / 2) * scale);
    return { x: low, width: Math.max(0, high - low) };
  });

  protected grab(event: PointerEvent): void {
    const svg = event.currentTarget as SVGElement;
    svg.setPointerCapture(event.pointerId);
    const { center, width } = this.voi();
    const [low, high] = [center - width / 2, center + width / 2].map((v) => this.toPixels(v, svg));
    const x = (this.last = event.offsetX);
    this.handle = Math.abs(x - low) < GRAB ? 'low' : Math.abs(x - high) < GRAB ? 'high' : 'band';
    if (this.handle === 'band' && (x < low || x > high))
      this.voiChange.emit({ center: this.toValue(x, svg), width });
  }

  protected drag(event: PointerEvent): void {
    if (!this.handle) return;
    const svg = event.currentTarget as SVGElement;
    const value = this.toValue(event.offsetX, svg);
    const shift = value - this.toValue(this.last, svg);
    this.last = event.offsetX;
    const { center, width } = this.voi();
    const [low, high] = [center - width / 2, center + width / 2];
    if (this.handle === 'band') {
      this.voiChange.emit({ center: center + shift, width });
    } else {
      const [a, b] = this.handle === 'low' ? [value, high] : [low, value];
      this.voiChange.emit({ center: (a + b) / 2, width: Math.max(2, b - a) });
    }
  }

  private toValue(x: number, svg: SVGElement): number {
    return (x / svg.clientWidth) * this.max();
  }

  private toPixels(value: number, svg: SVGElement): number {
    return (value / this.max()) * svg.clientWidth;
  }
}
