import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { DecimalPipe, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-playground-calculator',
  imports: [NgIf, DecimalPipe, FormsModule],
  templateUrl: './calculator.html',
  styleUrl: './calculator.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Calculator {
  /** The tab stays mounted while hidden so the slider values survive tab switches. */
  readonly active = input(false);

  protected readonly ec2Instances = signal<number>(8);
  protected readonly s3Storage = signal<number>(12); // in TB
  protected readonly auroraInstances = signal<number>(4);

  protected readonly unoptimizedCost = computed(() => {
    return (this.ec2Instances() * 144) + (this.s3Storage() * 23) + (this.auroraInstances() * 260);
  });

  protected readonly optimizedCost = computed(() => {
    // 28% AWS savings based on solutions architecture optimization rules
    return Math.round(this.unoptimizedCost() * 0.72);
  });

  protected readonly monthlySavings = computed(() => {
    return this.unoptimizedCost() - this.optimizedCost();
  });

  protected readonly annualSavings = computed(() => {
    return this.monthlySavings() * 12;
  });
}
