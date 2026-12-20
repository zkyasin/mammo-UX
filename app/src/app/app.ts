import { Component, inject, linkedSignal } from '@angular/core';

import { Dataset } from './dataset';
import { Reading } from './reading/reading';

@Component({
  selector: 'app-root',
  imports: [Reading],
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
      <a class="source" href="https://doi.org/10.7937/E4WT-CD02" target="_blank" rel="noopener">
        Duke Breast Cancer Screening DBT · CC BY-NC 4.0
      </a>
    </header>
    @if (selected(); as study) {
      <app-reading [study]="study" />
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
      grid-template-rows: auto 1fr;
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
}
