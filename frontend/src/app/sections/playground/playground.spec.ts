import { TestBed } from '@angular/core/testing';
import { PIPELINE_STEPS } from './pipeline/pipeline.data';
import { Playground } from './playground';

describe('Playground', () => {
  it('should say that it is a simulated demo, whichever tab is open', async () => {
    const fixture = TestBed.createComponent(Playground);
    await fixture.whenStable();

    const note = (fixture.nativeElement as HTMLElement).querySelector('.section-header .demo-note');

    expect(note?.textContent).toMatch(/Interactive demo.*simulated/);
  });

  it('should not show run numbers, account IDs, test counts or timings as if real', () => {
    const logs = PIPELINE_STEPS.map(step => step.log).join('\n');

    expect(logs).not.toMatch(/#\d+|\d{12}|\d+ test cases|\d+(\.\d+)?s\]/);
  });
});
