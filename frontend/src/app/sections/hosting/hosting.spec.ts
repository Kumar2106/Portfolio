import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Hosting } from './hosting';

describe('Hosting', () => {
  let fixture: ComponentFixture<Hosting>;
  let el: HTMLElement;

  const nodes = () => Array.from(el.querySelectorAll<SVGGElement>('g.arch-node'));
  const cards = () => Array.from(el.querySelectorAll<HTMLElement>('.hosting-card'));
  const activePaths = () =>
    Array.from(el.querySelectorAll('.flow-path.active-path')).map((path) => path.id);
  const activeCards = () =>
    cards()
      .filter((card) => card.classList.contains('active'))
      .map((card) => card.id);
  const glowing = () =>
    nodes()
      .filter((node) => node.classList.contains('active-glow'))
      .map((node) => node.getAttribute('aria-label'));

  async function fire(target: Element, type: string): Promise<void> {
    // focus and blur do not bubble; mouseenter and mouseleave do not either
    target.dispatchEvent(new Event(type));
    await fixture.whenStable();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Hosting] }).compileComponents();
    fixture = TestBed.createComponent(Hosting);
    await fixture.whenStable();
    el = fixture.nativeElement as HTMLElement;
  });

  it('should highlight nothing at rest', () => {
    expect(activePaths()).toEqual([]);
    expect(activeCards()).toEqual([]);
    expect(glowing()).toEqual([]);
  });

  it('should highlight the connections and the card of a node that gets keyboard focus', async () => {
    const cloudfront = nodes()[2];

    await fire(cloudfront, 'focus');

    expect(activePaths()).toEqual(['path-https', 'path-ssl', 'path-s3']);
    expect(activeCards()).toEqual(['hosting-card-cloudfront']);
    expect(glowing()).toEqual(['CloudFront, global CDN, cached']);
  });

  it('should clear the highlight when focus leaves the node', async () => {
    const route53 = nodes()[1];
    await fire(route53, 'focus');
    expect(activePaths()).toEqual(['path-dns-query', 'path-dns-reply']);

    await fire(route53, 'blur');

    expect(activePaths()).toEqual([]);
    expect(activeCards()).toEqual([]);
  });

  it('should keep a tapped node highlighted after the mouseleave that follows a tap', async () => {
    const s3 = nodes()[4];

    // The order Chrome sends for a tap on a touch screen
    await fire(s3, 'mouseenter');
    await fire(s3, 'focus');
    await fire(s3, 'click');
    await fire(s3, 'mouseleave');

    expect(activePaths()).toEqual(['path-s3']);
    expect(activeCards()).toEqual(['hosting-card-s3']);
  });

  it('should select a node on click where a tap does not move focus', async () => {
    const acm = nodes()[3];

    await fire(acm, 'click');

    expect(activePaths()).toEqual(['path-ssl']);
    expect(activeCards()).toEqual(['hosting-card-acm']);
  });

  it('should still highlight on mouse hover, and let hover win over the focused node', async () => {
    await fire(nodes()[0], 'focus');
    await fire(nodes()[4], 'mouseenter');
    expect(activeCards()).toEqual(['hosting-card-s3']);

    await fire(nodes()[4], 'mouseleave');
    expect(activeCards()).toEqual(['hosting-card-client']);
  });

  it('should highlight the node of a hovered card', async () => {
    await fire(cards()[1], 'mouseenter');

    expect(glowing()).toEqual(['Route 53, DNS server, 99.999% availability']);
    expect(activePaths()).toEqual(['path-dns-query', 'path-dns-reply']);
  });

  it('should make every node a named, focusable image described by its card', () => {
    expect(nodes().length).toBe(5);
    for (const node of nodes()) {
      expect(node.getAttribute('tabindex')).toBe('0');
      expect(node.getAttribute('role')).toBe('img');
      expect(node.getAttribute('aria-label')).toBeTruthy();
      const card = el.querySelector(`#${node.getAttribute('aria-describedby')}`);
      expect(card?.classList.contains('hosting-card')).toBe(true);
    }
    expect(new Set(nodes().map((node) => node.getAttribute('aria-describedby'))).size).toBe(5);
  });

  it('should name the diagram after the section heading and describe the request flow', () => {
    const svg = el.querySelector('svg.arch-svg')!;
    const title = el.querySelector(`#${svg.getAttribute('aria-labelledby')}`);
    const flow = el.querySelector(`#${svg.getAttribute('aria-describedby')}`);

    expect(svg.getAttribute('role')).toBe('group');
    expect(title?.textContent).toContain('Portfolio AWS Architecture');
    expect(flow?.textContent).toContain('Route 53');
    expect(flow?.classList.contains('sr-only')).toBe(true);
    // Read once, as the description, not a second time as a paragraph before the diagram
    expect(flow?.getAttribute('aria-hidden')).toBe('true');
  });

  it('should hide the drawn labels from assistive technology, since the node names repeat them', () => {
    const texts = Array.from(el.querySelectorAll('svg.arch-svg text'));

    expect(texts.length).toBe(19);
    expect(texts.every((text) => text.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('should not tell visitors that the diagram needs a mouse', () => {
    const intro = el.querySelector('.hosting-intro-card')!.textContent ?? '';

    expect(intro).toContain('tap');
    expect(intro).not.toMatch(/Hover over/i);
  });
});
