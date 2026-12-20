import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  it('shows the product name and the empty state', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('.brand')?.textContent).toBe('Pinpoint');
    expect(root.querySelector('.empty')?.textContent).toBe('No study open');
  });
});
