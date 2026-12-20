import { TestBed } from '@angular/core/testing';
import { Header } from './header';

describe('Header', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Header],
    }).compileComponents();
  });

  it('should toggle mobile menu open/closed', () => {
    const fixture = TestBed.createComponent(Header);
    const header = fixture.componentInstance;

    // Default state
    expect(header['mobileMenuOpen']()).toBeFalsy();

    // Toggle menu
    header['toggleMobileMenu']();
    expect(header['mobileMenuOpen']()).toBeTruthy();

    // Close menu
    header['closeMobileMenu']();
    expect(header['mobileMenuOpen']()).toBeFalsy();
  });
});
