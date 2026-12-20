import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { CaseView, Dataset, Study } from '../dataset';
import { Decoder } from '../dicom/decoder';
import { ImageInfo } from '../dicom/image';
import { openImage } from '../dicom/source';
import { ImageTexture, Layer, Renderer } from '../render/renderer';
import { Area, hang, Transform } from './layout';

interface Loaded {
  readonly view: CaseView;
  readonly info: ImageInfo;
  readonly texture: ImageTexture;
}

/** Shows the four views of a study, hung back to back at the same physical size. */
@Component({
  selector: 'app-reading',
  template: `
    <canvas #canvas role="img" [attr.aria-label]="description()"></canvas>
    @for (label of labels(); track label.text) {
      <span
        class="label"
        [class.outer-right]="label.right"
        [style.left.px]="label.x"
        [style.top.px]="label.y"
      >
        {{ label.text }}
      </span>
    }
    @if (error(); as message) {
      <p class="status">{{ message }}</p>
    } @else if (loaded().length < study().views.length) {
      <p class="status">Loading {{ study().id }}</p>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      overflow: hidden;
    }
    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    .label {
      position: absolute;
      padding: 8px 10px;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.04em;
      color: var(--ink);
      pointer-events: none;
    }
    .outer-right {
      translate: -100% 0;
    }
    .status {
      position: absolute;
      inset: auto 0 16px;
      margin: 0;
      text-align: center;
      color: var(--muted);
    }
  `,
})
export class Reading {
  readonly study = input.required<Study>();

  private readonly dataset = inject(Dataset);
  private readonly decoder = inject(Decoder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private renderer?: Renderer;

  private readonly area = signal<Area>({ width: 0, height: 0 });
  protected readonly loaded = signal<readonly Loaded[]>([]);
  protected readonly error = signal('');

  private readonly placements = computed(() => hang(this.study().views, this.area()));

  private readonly layers = computed<Layer[]>(() =>
    this.loaded().map(({ view, info, texture }) => {
      const { cell, transform } = this.placements()[this.study().views.indexOf(view)];
      return {
        texture,
        info,
        cell,
        transform: view.rotate180 ? rotated(transform, info) : transform,
      };
    }),
  );

  /** Each view's name in the top corner away from the chest wall. */
  protected readonly labels = computed(() =>
    this.loaded().map(({ view }) => {
      const { transform: t } = this.placements()[this.study().views.indexOf(view)];
      const right = view.laterality === 'L';
      const { x, y, width } = view.crop;
      return {
        text: view.view.toUpperCase(),
        right,
        x: t.tx + (right ? x + width : x) * t.sx,
        y: t.ty + y * t.sy,
      };
    }),
  );

  protected readonly description = computed(
    () =>
      `${this.study()
        .views.map((v) => v.view.toUpperCase())
        .join(', ')} views of study ${this.study().id}`,
  );

  constructor() {
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      this.area.set({ width, height });
    });
    resize.observe(this.host);
    inject(DestroyRef).onDestroy(() => resize.disconnect());

    effect((onCleanup) => {
      const study = this.study();
      let stale = false;
      onCleanup(() => {
        stale = true;
        untracked(this.loaded).forEach(({ texture }) => this.renderer?.release(texture));
        this.loaded.set([]);
      });
      untracked(() => {
        this.error.set('');
        study.views.forEach((view) => this.load(view, () => stale));
      });
    });

    effect(() => {
      const layers = this.layers();
      const { width, height } = this.area();
      if (layers.length) this.renderer?.draw(layers, width, height, devicePixelRatio);
    });
  }

  /** Show the central frame of a view. */
  private async load(view: CaseView, stale: () => boolean): Promise<void> {
    try {
      const image = await openImage(this.dataset.url + view.file);
      const bytes = await image.frame(Math.floor(image.info.frames / 2));
      const frame = await this.decoder.decode(bytes);
      if (stale()) return;
      this.renderer ??= new Renderer(this.canvas().nativeElement);
      const texture = this.renderer.upload(frame);
      this.loaded.update((loaded) => [...loaded, { view, info: image.info, texture }]);
    } catch (error) {
      if (!stale()) this.error.set(`Could not show ${view.view.toUpperCase()}: ${error}`);
    }
  }
}

/** The transform of the stored frame when the manifest asks for a 180 degree rotation. */
function rotated(t: Transform, info: ImageInfo): Transform {
  return { sx: -t.sx, sy: -t.sy, tx: t.tx + t.sx * info.columns, ty: t.ty + t.sy * info.rows };
}
