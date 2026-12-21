import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';

import { Dataset, Study } from '../dataset';
import { Reading } from '../reading/reading';
import { Outcome } from '../reading/trial';
import { Result, Step, summary, Task, toCsv } from './protocol';
import { AIMING, TASKS } from './tasks';

/** The shot grouping spans this many image pixels either side of the target. */
const SPREAD = 60;

/**
 * The lab: a task's trials, done with each of its techniques in the order of a Latin square row,
 * one session after another. Results stay on this device and export as CSV.
 */
@Component({
  selector: 'app-lab',
  imports: [Reading],
  template: `
    @if (step(); as s) {
      <p class="progress">
        <strong>{{ s.condition.label }}</strong> · trial {{ index() + 1 }} of {{ steps().length }} ·
        {{ task().instruction }}
      </p>
      <app-reading
        [study]="s.study"
        [trial]="s.trial"
        [aimVariant]="s.condition.settings.aim"
        [magnet]="s.condition.settings.magnet"
        [contrastVariant]="s.condition.settings.contrast"
        [focusOnTap]="s.condition.settings.focusOnTap"
        (done)="record($event)"
      />
    } @else {
      <section>
        <div role="group" aria-label="Task">
          @for (t of tasks; track t.id) {
            <button type="button" [attr.aria-pressed]="task() === t" (click)="task.set(t)">
              {{ t.title }}
            </button>
          }
        </div>
        <h1>{{ task().title }} task</h1>
        <p>{{ task().about }}</p>
        <button type="button" class="primary" (click)="start()">
          Start session {{ session() + 1 }}
        </button>
        @if (rows().length) {
          <h2>Results on this device, {{ results().length }} trials</h2>
          <div class="rows">
            @for (row of rows(); track row.condition.id) {
              <figure>
                @if (task() === aiming) {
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
                }
                <figcaption>
                  <strong>{{ row.condition.label }}</strong><br />
                  median {{ row.error.toFixed(1) }} {{ task().unit }} ·
                  {{ row.seconds.toFixed(1) }} s · {{ row.n }} trials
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
      grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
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
    [role='group'] {
      display: flex;
      gap: 4px;
      margin-bottom: 24px;
    }
    [role='group'] button {
      height: 32px;
      border: 0;
      color: var(--muted);
    }
    [role='group'] button[aria-pressed='true'] {
      background: var(--line);
      color: var(--ink);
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

  private readonly dataset = inject(Dataset);
  protected readonly tasks = TASKS;
  protected readonly aiming = AIMING;
  protected readonly task = signal<Task>(AIMING);
  protected readonly session = linkedSignal(() =>
    Number(localStorage.getItem(key(this.task(), 'sessions')) ?? 0),
  );
  protected readonly results = linkedSignal<Result[]>(() =>
    JSON.parse(localStorage.getItem(key(this.task(), 'results')) ?? '[]'),
  );
  protected readonly steps = signal<Step[]>([]);
  protected readonly index = signal(0);
  protected readonly step = computed<Step | undefined>(() => this.steps()[this.index()]);
  protected readonly rows = computed(() => summary(this.task().conditions, this.results()));

  protected start(): void {
    this.steps.set(this.task().plan(this.session(), this.study(), this.dataset.studies.value()));
    this.index.set(0);
  }

  protected record(outcome: Outcome): void {
    const step = this.step();
    if (!step) return;
    const { error, details } = step.score(outcome);
    const result: Result = {
      session: this.session(),
      study: step.study.id,
      condition: step.condition.id,
      trial: this.index(),
      view: step.study.views[step.trial.view].view,
      error: round(error),
      seconds: round((outcome.end - outcome.start) / 1000),
      details: Object.fromEntries(Object.entries(details).map(([k, v]) => [k, round(v)])),
    };
    const task = this.task();
    this.results.update((results) => [...results, result]);
    localStorage.setItem(key(task, 'results'), JSON.stringify(this.results()));
    if (this.index() + 1 < this.steps().length) return this.index.update((i) => i + 1);
    this.steps.set([]);
    this.session.update((s) => s + 1);
    localStorage.setItem(key(task, 'sessions'), String(this.session()));
  }

  /** Each aim's offset from its target, clipped to the plot. */
  protected shots(condition: string): { x: number; y: number }[] {
    const clip = (v: number) => Math.max(-SPREAD, Math.min(SPREAD, v));
    return this.results()
      .filter((r) => r.condition === condition)
      .map(({ details: d }) => ({
        x: clip(d['aimedX'] - d['targetX']),
        y: clip(d['aimedY'] - d['targetY']),
      }));
  }

  protected download(): void {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([toCsv(this.results())], { type: 'text/csv' }));
    link.download = `pinpoint-${this.task().id}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }
}

/** Where a task's results and session count stay on this device. */
function key(task: Task, what: 'results' | 'sessions'): string {
  return `pinpoint.${task.id}.${what}`;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
