import { Component, computed, input, signal } from '@angular/core';

import { Study } from '../dataset';
import { Aimed, Reading, Trial } from '../reading/reading';
import { order, Result, shuffle, summary, Target, targets, toCsv } from './protocol';

const PER_CONDITION = 8;
const STORE = 'pinpoint.results';
const SESSIONS = 'pinpoint.sessions';
/** The shot grouping spans this many image pixels either side of the target. */
const SPREAD = 60;

interface Step {
  readonly condition: ReturnType<typeof order>[number];
  readonly target: Target;
}

/**
 * The aiming task: the same targets, aimed at with each technique in the order of a Latin square
 * row, one session after another. Results stay on this device and export as CSV.
 */
@Component({
  selector: 'app-lab',
  imports: [Reading],
  template: `
    @if (step(); as s) {
      <p class="progress">
        <strong>{{ s.condition.label }}</strong> · target {{ (index() % perCondition) + 1 }} of
        {{ perCondition }} · aim at the blue ring, lift, then slide from the mark to confirm
      </p>
      <app-reading
        [study]="study()"
        [trial]="trial()"
        [aimVariant]="s.condition.aim"
        [magnet]="s.condition.magnet"
        (aimed)="record($event)"
      />
    } @else {
      <section>
        <h1>Aiming task</h1>
        <p>
          {{ perCondition }} targets on {{ study().id }}, aimed at with each technique: direct
          touch, the loupe, and the loupe with its magnet, in the order of session
          {{ session() + 1 }}. Zoom and pan as you like; the time runs from the first touch to the
          confirmation.
        </p>
        <button type="button" class="primary" (click)="start()">
          Start session {{ session() + 1 }}
        </button>
        @if (rows().length) {
          <h2>Results on this device, {{ results().length }} trials</h2>
          <div class="rows">
            @for (row of rows(); track row.condition.id) {
              <figure>
                <svg
                  viewBox="-60 -60 120 120"
                  role="img"
                  [attr.aria-label]="row.condition.label + ' shot grouping'"
                >
                  <circle r="0.5" class="center" />
                  <circle [attr.r]="row.error" class="median" />
                  @for (shot of shots(row.condition.id); track $index) {
                    <circle [attr.cx]="shot.x" [attr.cy]="shot.y" r="1.6" class="shot" />
                  }
                </svg>
                <figcaption>
                  <strong>{{ row.condition.label }}</strong><br />
                  median {{ row.error.toFixed(1) }} px · {{ row.seconds.toFixed(1) }} s ·
                  {{ row.n }} trials
                </figcaption>
              </figure>
            }
          </div>
          <button type="button" (click)="download()">Export CSV</button>
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-rows: auto 1fr;
      min-height: 0;
    }
    .progress {
      margin: 0;
      padding: 10px 16px;
      font-size: 13px;
      color: var(--muted);
    }
    .progress strong {
      color: var(--ink);
    }
    section {
      grid-row: 1 / -1;
      max-width: 760px;
      padding: 32px 24px;
      overflow: auto;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 22px;
    }
    h2 {
      margin: 32px 0 12px;
      font-size: 15px;
    }
    p {
      color: var(--muted);
      line-height: 1.5;
    }
    button {
      height: 36px;
      padding: 0 16px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: none;
      color: var(--ink);
      font: inherit;
    }
    .primary {
      border-color: var(--accent);
      background: var(--accent);
      color: #000;
      font-weight: 600;
    }
    .rows {
      display: flex;
      gap: 24px;
      margin-bottom: 16px;
    }
    figure {
      margin: 0;
      font-size: 13px;
    }
    svg {
      width: 200px;
      height: 200px;
      background: var(--surface);
      border-radius: 8px;
    }
    .center {
      fill: var(--ink);
    }
    .median {
      fill: none;
      stroke: var(--muted);
      stroke-dasharray: 2 2;
    }
    .shot {
      fill: var(--accent);
    }
  `,
})
export class Lab {
  readonly study = input.required<Study>();

  protected readonly perCondition = PER_CONDITION;
  protected readonly session = signal(Number(localStorage.getItem(SESSIONS) ?? 0));
  protected readonly results = signal<Result[]>(JSON.parse(localStorage.getItem(STORE) ?? '[]'));
  private readonly steps = signal<Step[]>([]);
  protected readonly index = signal(0);
  protected readonly step = computed<Step | undefined>(() => this.steps()[this.index()]);
  protected readonly trial = computed<Trial | undefined>(() => {
    const step = this.step();
    return step && { id: this.index(), ...step.target };
  });
  protected readonly rows = computed(() => summary(this.results()));

  protected start(): void {
    const session = this.session();
    const points = targets(this.study().views, PER_CONDITION, session + 1);
    this.steps.set(
      order(session).flatMap((condition, k) =>
        shuffle(points, session * 10 + k).map((target) => ({ condition, target })),
      ),
    );
    this.index.set(0);
  }

  protected record(aimed: Aimed): void {
    const step = this.step();
    if (!step) return;
    const { target, condition } = step;
    const result: Result = {
      session: this.session(),
      study: this.study().id,
      condition: condition.id,
      trial: this.index(),
      view: this.study().views[target.view].view,
      targetX: round(target.x),
      targetY: round(target.y),
      aimedX: round(aimed.x),
      aimedY: round(aimed.y),
      error: round(Math.hypot(aimed.x - target.x, aimed.y - target.y)),
      seconds: round((aimed.end - aimed.start) / 1000),
    };
    this.results.update((results) => [...results, result]);
    localStorage.setItem(STORE, JSON.stringify(this.results()));
    if (this.index() + 1 < this.steps().length) return this.index.update((i) => i + 1);
    this.steps.set([]);
    this.session.update((s) => s + 1);
    localStorage.setItem(SESSIONS, String(this.session()));
  }

  /** Each aim's offset from its target, clipped to the plot. */
  protected shots(condition: string): { x: number; y: number }[] {
    const clip = (v: number) => Math.max(-SPREAD, Math.min(SPREAD, v));
    return this.results()
      .filter((r) => r.condition === condition)
      .map((r) => ({ x: clip(r.aimedX - r.targetX), y: clip(r.aimedY - r.targetY) }));
  }

  protected download(): void {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([toCsv(this.results())], { type: 'text/csv' }));
    link.download = 'pinpoint-aiming.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  }
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
