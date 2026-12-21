import { Component, inject, linkedSignal, signal } from '@angular/core';

import { Biopsy } from './biopsy/biopsy';
import { Dataset } from './dataset';
import { Lab } from './lab/lab';
import { Reading } from './reading/reading';

@Component({
  selector: 'app-root',
  imports: [Reading, Biopsy, Lab],
  template: `
    <header>
      <span class="brand">Pinpoint</span>
      <nav aria-label="Studies">
        @for (study of dataset.studies.value(); track study.id) {
          <button
            type="button"
            [attr.aria-pressed]="study === selected()"
            (click)="selected.set(study)"
          >
            {{ study.id }}
          </button>
        }
      </nav>
      <nav aria-label="Mode">
        @for (m of modes; track m.id) {
          <button type="button" [attr.aria-pressed]="mode() === m.id" (click)="mode.set(m.id)">
            {{ m.label }}
          </button>
        }
      </nav>
      <a
        class="source"
        href="https://doi.org/10.7937/E4WT-CD02"
        target="_blank"
        rel="noopener"
        title="Duke Breast Cancer Screening DBT"
      >
        Duke BCS-DBT · CC BY-NC 4.0
      </a>
    </header>
    @if (selected(); as study) {
      @if (mode() === 'read') {
        <app-reading [study]="study" />
      } @else if (mode() === 'biopsy') {
        @defer {
          <app-biopsy [study]="study" />
        }
      } @else {
        @defer {
          <app-lab [study]="study" />
        }
      }
    } @else {
      <main>
        <p class="empty">
          {{ dataset.studies.error() ? 'Could not load the studies' : 'Loading studies' }}
        </p>
      </main>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
      height: 100%;
    }
    header {
      display: flex;
      align-items: center;
      gap: 20px;
      height: 44px;
      padding-inline: max(16px, env(safe-area-inset-left)) max(16px, env(safe-area-inset-right));
      background: var(--surface);
      border-bottom: 1px solid var(--line);
    }
    .brand {
      font-weight: 600;
      letter-spacing: -0.01em;
    }
    nav {
      display: flex;
      flex-shrink: 0;
      gap: 4px;
    }
    button {
      height: 28px;
      padding: 0 10px;
      border: 0;
      border-radius: 6px;
      background: none;
      color: var(--muted);
      font: inherit;
      font-size: 13px;
      cursor: pointer;
    }
    button[aria-pressed='true'] {
      background: var(--line);
      color: var(--ink);
    }
    .source {
      margin-left: auto;
      white-space: nowrap;
      color: var(--muted);
      font-size: 12px;
      text-decoration: none;
    }
    main {
      display: grid;
      place-items: center;
    }
    .empty {
      color: var(--muted);
    }
  `,
})
export class App {
  protected readonly dataset = inject(Dataset);
  protected readonly selected = linkedSignal(() => this.dataset.studies.value()[0]);
  protected readonly modes = [
    { id: 'read', label: 'Read' },
    { id: 'biopsy', label: 'Biopsy' },
    { id: 'lab', label: 'Lab' },
  ] as const;
  protected readonly mode = signal<(typeof this.modes)[number]['id']>('read');
}
