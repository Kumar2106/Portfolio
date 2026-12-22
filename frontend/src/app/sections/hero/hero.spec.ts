import { TestBed } from '@angular/core/testing';
import { Contact } from '../contact/contact';
import { Hero } from './hero';

describe('GitHub profile link', () => {
  it.each([
    ['hero', Hero],
    ['contact', Contact],
  ])('is in the %s section and opens safely in a new tab', async (_name, component) => {
    const fixture = TestBed.createComponent<unknown>(component);
    await fixture.whenStable();
    const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(
      'a[href="https://github.com/Kumar2106"]',
    )!;
    expect(link.textContent).toMatch(/GitHub|github\.com\/Kumar2106/);
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener');
    expect(link.closest('section')?.querySelector('svg:not([aria-hidden])')).toBeNull();
  });
});
