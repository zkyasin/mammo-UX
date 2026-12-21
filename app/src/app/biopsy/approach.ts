import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/** Sizes and positions in millimetres: x across the image, y down the image, z above the detector. */
export interface Breast {
  readonly width: number;
  readonly depth: number;
  readonly thickness: number;
}
export interface Target {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** The biopsy window in the compression paddle, and how far past the target the needle fires. */
const WINDOW = 50;
const THROW = 10;
/** A needle tip closer than this to the detector risks going through the breast. */
const SAFE_MARGIN = 4;
const ACCENT = 0xff5a1f;

/**
 * The approach to a target in 3D: the compressed breast on the detector, the paddle with its
 * window over the target, the needle coming straight down, and the margin left between the needle
 * tip, once fired, and the detector. Drawn only when something changes.
 */
@Component({
  selector: 'app-approach',
  template: `
    <canvas #canvas aria-label="3D view of the biopsy approach" role="img"></canvas>
    @if (margin(); as m) {
      <p [class.warn]="m < safe">
        Needle tip {{ m.toFixed(0) }} mm above the detector after firing {{ throw }} mm past the
        target
      </p>
    } @else {
      <p>Place the target on both images to see the approach</p>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      background: var(--surface);
      border-left: 1px solid var(--line);
    }
    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    p {
      position: absolute;
      inset: auto 16px 16px;
      margin: 0;
      font-size: 13px;
      color: var(--muted);
    }
    .warn {
      color: var(--accent);
    }
    @media (orientation: portrait) {
      :host {
        border-left: 0;
        border-top: 1px solid var(--line);
      }
    }
  `,
})
export class Approach {
  readonly breast = input.required<Breast>();
  readonly target = input<Target>();

  protected readonly safe = SAFE_MARGIN;
  protected readonly throw = THROW;
  protected readonly margin = computed(() => {
    const target = this.target();
    return target && target.z - THROW;
  });

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(35, 1, 1, 5000);
  private readonly model = new Group();
  private renderer?: WebGLRenderer;
  private controls?: OrbitControls;
  private flight = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.scene.add(new HemisphereLight(0xffffff, 0x202428, 2.2), this.model);
    const sun = new DirectionalLight(0xffffff, 1.4);
    sun.position.set(1, 2, 1.5);
    this.scene.add(sun);

    afterNextRender(() => {
      const canvas = this.canvas().nativeElement;
      this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
      this.renderer.setPixelRatio(devicePixelRatio);
      this.controls = new OrbitControls(this.camera, canvas);
      this.controls.addEventListener('change', () => this.draw());
      const resize = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        this.renderer?.setSize(width, height, false);
        this.camera.aspect = width / Math.max(1, height);
        this.camera.updateProjectionMatrix();
        this.draw();
      });
      resize.observe(canvas);
      destroyRef.onDestroy(() => {
        resize.disconnect();
        cancelAnimationFrame(this.flight);
        this.controls?.dispose();
        this.renderer?.dispose();
        this.dispose();
      });
      this.build(this.breast(), this.target());
    });

    effect(() => {
      const [breast, target] = [this.breast(), this.target()];
      if (this.renderer) this.build(breast, target);
    });
  }

  private build(breast: Breast, target?: Target): void {
    this.dispose();
    const { width, depth, thickness } = breast;
    const center = target ?? { x: width / 2, y: depth / 2, z: thickness / 2 };
    const at = (x: number, height: number, y: number) => new Vector3(x, height, y);

    const tissue = box(width, thickness, depth, 0xe7e9ec, 0.16);
    tissue.position.copy(at(width / 2, thickness / 2, depth / 2));
    tissue.add(
      new LineSegments(
        new EdgesGeometry(tissue.geometry),
        new LineBasicMaterial({ color: 0x8a9099 }),
      ),
    );
    const detector = box(width + 40, 4, depth + 40, 0x24272d);
    detector.position.copy(at(width / 2, -2, depth / 2));
    this.model.add(tissue, detector, ...paddle(breast, center));

    if (target) {
      const lesion = new Mesh(
        new SphereGeometry(3, 32, 16),
        new MeshStandardMaterial({ color: ACCENT }),
      );
      lesion.position.copy(at(target.x, target.z, target.y));
      const top = thickness + 60;
      const tip = target.z - THROW;
      const needle = new Mesh(
        new CylinderGeometry(1, 1, top - tip, 16),
        new MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.6, roughness: 0.3 }),
      );
      needle.position.copy(at(target.x, (top + tip) / 2, target.y));
      this.model.add(lesion, needle);
    }

    const focus = at(center.x, center.z, center.y);
    const distance = Math.max(width, depth) * (target ? 2.2 : 3.2);
    this.fly(
      focus,
      focus.clone().add(new Vector3(0.9, 0.7, 1).normalize().multiplyScalar(distance)),
    );
  }

  /** Glide the camera toward a new point of view over half a second. */
  private fly(focus: Vector3, position: Vector3): void {
    cancelAnimationFrame(this.flight);
    const [fromFocus, fromPosition] = [this.controls!.target.clone(), this.camera.position.clone()];
    const first = fromPosition.lengthSq() === 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = first ? 1 : Math.min(1, (now - start) / 500);
      const ease = 1 - (1 - t) ** 3;
      this.controls!.target.lerpVectors(fromFocus, focus, ease);
      this.camera.position.lerpVectors(fromPosition, position, ease);
      this.controls!.update();
      this.draw();
      if (t < 1) this.flight = requestAnimationFrame(step);
    };
    this.flight = requestAnimationFrame(step);
  }

  private draw(): void {
    this.renderer?.render(this.scene, this.camera);
  }

  private dispose(): void {
    this.model.traverse((object) => {
      if (object instanceof Mesh || object instanceof LineSegments) {
        object.geometry.dispose();
        object.material.dispose();
      }
    });
    this.model.clear();
  }
}

function box(width: number, height: number, depth: number, color: number, opacity = 1): Mesh {
  const material = new MeshStandardMaterial({
    color: new Color(color),
    transparent: opacity < 1,
    opacity,
  });
  return new Mesh(new BoxGeometry(width, height, depth), material);
}

/** The compression paddle above the breast, open over the target. */
function paddle({ width, depth, thickness }: Breast, { x, y }: { x: number; y: number }): Mesh[] {
  const half = WINDOW / 2;
  const [left, right, front, back] = [x - half, x + half, y - half, y + half];
  const bar = (x0: number, x1: number, y0: number, y1: number) => {
    const mesh = box(x1 - x0, 3, y1 - y0, 0x5ac8fa, 0.12);
    mesh.position.set((x0 + x1) / 2, thickness + 1.5, (y0 + y1) / 2);
    return mesh;
  };
  return [
    bar(-10, left, -10, depth + 10),
    bar(right, width + 10, -10, depth + 10),
    bar(left, right, -10, front),
    bar(left, right, back, depth + 10),
  ];
}
