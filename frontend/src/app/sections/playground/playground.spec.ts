import { TestBed } from '@angular/core/testing';
import { PIPELINE_STEPS } from './pipeline/pipeline.data';
import { Playground } from './playground';

describe('Playground', () => {
  it('should say that it is a simulated demo, on every tab', async () => {
    const fixture = TestBed.createComponent(Playground);
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const tabs = Array.from(el.querySelectorAll<HTMLButtonElement>('.tab-btn'));

    expect(tabs.length).toBe(4);
    for (const tab of tabs) {
      tab.click();
      await fixture.whenStable();
      expect(el.querySelector('.demo-note')?.textContent).toMatch(
        /Interactive demo.*simulated.*mocked/,
      );
    }
  });

  it('should not show run numbers, account IDs, test counts or timings as if real', () => {
    const logs = PIPELINE_STEPS.map((step) => step.log).join('\n');

    expect(logs).not.toMatch(/#\d+|\d{12}|\d+ test cases|\d+(\.\d+)?\s?m?s\b/);
  });

  it('should label the cost figures as assumed and the API response as mocked', async () => {
    const fixture = TestBed.createComponent(Playground);
    const el = fixture.nativeElement as HTMLElement;
    const open = async (name: string) => {
      Array.from(el.querySelectorAll<HTMLButtonElement>('.tab-btn'))
        .find((tab) => tab.textContent?.includes(name))!
        .click();
      await fixture.whenStable();
    };

    await open('Savings Calculator');
    expect(el.textContent).toContain('assumes 28% less');
    expect(el.textContent).toContain('not a quote');

    await open('Mock API Client');
    expect(el.textContent).toContain('Mock response');
  });
});
