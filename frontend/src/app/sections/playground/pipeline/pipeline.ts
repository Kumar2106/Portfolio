import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterRenderEffect,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { PIPELINE_STEPS } from './pipeline.data';

@Component({
  selector: 'app-playground-pipeline',
  imports: [],
  templateUrl: './pipeline.html',
  styleUrl: './pipeline.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Pipeline implements OnDestroy {
  /** The tab stays mounted while hidden so a running pipeline keeps going across tab switches. */
  readonly active = input(false);

  protected readonly pipelineStatus = signal<'idle' | 'running' | 'success'>('idle');
  protected readonly pipelineProgress = signal<number>(0);
  protected readonly pipelineLogs = signal<string[]>([]);
  protected readonly activeStage = signal<number>(0); // 0: Idle, 1: Lint, 2: Test, 3: Build, 4: Push, 5: Deploy

  private pipelineTimerRefs: ReturnType<typeof setTimeout>[] = [];

  private readonly console = viewChild<ElementRef<HTMLElement>>('console');
  /** Off while the visitor has scrolled up to read earlier lines. */
  private followLog = true;

  constructor() {
    // Keep the newest line in view, also after coming back to this tab
    afterRenderEffect(() => {
      this.pipelineLogs();
      const el = this.console()?.nativeElement;
      if (el && this.followLog) {
        el.scrollTop = el.scrollHeight;
      }
    });
  }

  ngOnDestroy(): void {
    this.clearPipelineTimers();
  }

  protected onConsoleScroll(): void {
    const el = this.console()?.nativeElement;
    if (el) {
      this.followLog = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    }
  }

  protected triggerPipelineDemo(): void {
    this.clearPipelineTimers();
    this.followLog = true;
    this.pipelineStatus.set('running');
    this.pipelineProgress.set(0);
    this.pipelineLogs.set([]);
    this.activeStage.set(1);

    PIPELINE_STEPS.forEach((step, idx) => {
      const timer = setTimeout(() => {
        this.pipelineProgress.set(step.progress);
        this.pipelineLogs.update((prev) => [...prev, step.log]);

        // Update stage thresholds
        if (step.progress >= 90) {
          this.activeStage.set(5); // Deploy
        } else if (step.progress >= 70) {
          this.activeStage.set(4); // Push
        } else if (step.progress >= 50) {
          this.activeStage.set(3); // Build
        } else if (step.progress >= 25) {
          this.activeStage.set(2); // Test
        } else {
          this.activeStage.set(1); // Lint
        }

        // Complete pipeline
        if (idx === PIPELINE_STEPS.length - 1) {
          this.pipelineStatus.set('success');
        }
      }, step.delay);

      this.pipelineTimerRefs.push(timer);
    });
  }

  private clearPipelineTimers(): void {
    this.pipelineTimerRefs.forEach((t) => clearTimeout(t));
    this.pipelineTimerRefs = [];
  }
}
