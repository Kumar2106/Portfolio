import { TestBed } from '@angular/core/testing';
import { Architecture } from './architecture';

describe('Architecture', () => {
  async function render(): Promise<HTMLElement> {
    await TestBed.configureTestingModule({ imports: [Architecture] }).compileComponents();
    const fixture = TestBed.createComponent(Architecture);
    fixture.componentRef.setInput('active', true);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('should present the diagram as one named image with no tab stops inside', async () => {
    const el = await render();
    const svg = el.querySelector('svg.arch-svg')!;

    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toContain('Route 53');
    expect(svg.querySelectorAll('[tabindex]').length).toBe(0);
    // The scrolling wrapper is the one tab stop, so a keyboard can scroll the diagram on a narrow screen
    expect(el.querySelector('.arch-diagram-wrapper')?.getAttribute('tabindex')).toBe('0');
    expect(el.querySelector('.arch-diagram-wrapper')?.getAttribute('aria-label')).toBeTruthy();
    const drawnNodes = Array.from(svg.querySelectorAll('g.arch-node'));
    expect(drawnNodes.length).toBe(6);
    expect(drawnNodes.every((node) => node.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('should describe every node of the diagram in visible text', async () => {
    const el = await render();
    const tooltips = Array.from(el.querySelectorAll('svg.arch-svg title')).map(
      (title) => title.textContent ?? '',
    );
    const cardText = Array.from(el.querySelectorAll('.arch-card'))
      .map((card) => card.textContent ?? '')
      .join(' ');

    expect(el.querySelectorAll('.arch-card').length).toBe(6);
    for (const name of ['Route 53', 'Load Balancer', 'Spring Boot', 'Kafka', 'Aurora', 'Iceberg']) {
      expect(cardText).toContain(name);
    }
    expect(tooltips.length).toBe(6);
  });

  it('should not tell visitors that the diagram needs a mouse', async () => {
    const el = await render();

    expect(el.textContent).not.toMatch(/Hover over/i);
  });
});
