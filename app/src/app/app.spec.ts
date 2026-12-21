import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { App } from './app';

describe('App', () => {
  // jsdom has no layout, so nothing to observe.
  beforeEach(() =>
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    ),
  );

  it('lists the studies of the dataset and opens the first one', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(App);
    const root = fixture.nativeElement as HTMLElement;
    TestBed.tick();
    expect(root.querySelector('.empty')?.textContent?.trim()).toBe('Loading studies');

    const studies = [
      { id: 'DBT-S1', patient: 'P1', views: [] },
      { id: 'DBT-S2', patient: 'P2', views: [] },
    ];
    TestBed.inject(HttpTestingController)
      .expectOne((request) => request.url.endsWith('manifest.json'))
      .flush({ studies });
    await fixture.whenStable();

    const buttons = [...root.querySelectorAll('nav[aria-label="Studies"] button')];
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['DBT-S1', 'DBT-S2']);
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    expect(root.querySelector('app-reading canvas')?.getAttribute('aria-label')).toBe(
      ' views of study DBT-S1',
    );
  });
});
