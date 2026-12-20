import { Component } from '@angular/core';

@Component({
  selector: 'app-root',
  template: `
    <header>
      <span class="brand">Pinpoint</span>
    </header>
    <main>
      <p class="empty">No study open</p>
    </main>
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
      height: 44px;
      padding-inline: max(16px, env(safe-area-inset-left)) max(16px, env(safe-area-inset-right));
      background: var(--surface);
      border-bottom: 1px solid var(--line);
    }

    .brand {
      font-weight: 600;
      letter-spacing: -0.01em;
    }

    main {
      display: grid;
      place-items: center;
      background: var(--field);
    }

    .empty {
      color: var(--muted);
    }
  `,
})
export class App {}
