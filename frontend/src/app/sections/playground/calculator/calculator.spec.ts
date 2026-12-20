import { TestBed } from '@angular/core/testing';
import { Calculator } from './calculator';

describe('Calculator', () => {
  it('should compute savings from the default inputs', () => {
    const calculator = TestBed.createComponent(Calculator).componentInstance;

    const unoptimized = 8 * 144 + 12 * 23 + 4 * 260;
    const optimized = Math.round(unoptimized * 0.72);

    expect(calculator['unoptimizedCost']()).toBe(unoptimized);
    expect(calculator['optimizedCost']()).toBe(optimized);
    expect(calculator['monthlySavings']()).toBe(unoptimized - optimized);
    expect(calculator['annualSavings']()).toBe((unoptimized - optimized) * 12);
  });

  it('should recompute when an input changes', () => {
    const calculator = TestBed.createComponent(Calculator).componentInstance;

    calculator['ec2Instances'].set(0);
    calculator['s3Storage'].set(0);
    calculator['auroraInstances'].set(1);

    expect(calculator['unoptimizedCost']()).toBe(260);
    expect(calculator['annualSavings']()).toBe((260 - Math.round(260 * 0.72)) * 12);
  });
});
