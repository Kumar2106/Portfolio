import { TestBed } from '@angular/core/testing';
import { Pipeline } from './pipeline';
import { PIPELINE_STEPS } from './pipeline.data';

describe('Pipeline', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should run every step and finish with success', () => {
    const pipeline = TestBed.createComponent(Pipeline).componentInstance;
    expect(pipeline['pipelineStatus']()).toBe('idle');

    pipeline['triggerPipelineDemo']();
    expect(pipeline['pipelineStatus']()).toBe('running');
    expect(pipeline['activeStage']()).toBe(1);

    vi.advanceTimersByTime(6300);

    expect(PIPELINE_STEPS.length).toBe(14);
    expect(pipeline['pipelineLogs']().length).toBe(14);
    expect(pipeline['pipelineProgress']()).toBe(100);
    expect(pipeline['activeStage']()).toBe(5);
    expect(pipeline['pipelineStatus']()).toBe('success');
  });

  it('should clear pending timers when destroyed', () => {
    const fixture = TestBed.createComponent(Pipeline);
    const pipeline = fixture.componentInstance;

    pipeline['triggerPipelineDemo']();
    vi.advanceTimersByTime(1000);
    const logsAtDestroy = pipeline['pipelineLogs']().length;
    expect(vi.getTimerCount()).toBeGreaterThan(0);

    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(10000);
    expect(pipeline['pipelineLogs']().length).toBe(logsAtDestroy);
    expect(pipeline['pipelineStatus']()).toBe('running');
  });

  it('should restart cleanly when triggered again mid-run', () => {
    const pipeline = TestBed.createComponent(Pipeline).componentInstance;

    pipeline['triggerPipelineDemo']();
    vi.advanceTimersByTime(3000);
    pipeline['triggerPipelineDemo']();
    expect(pipeline['pipelineLogs']().length).toBe(0);

    vi.advanceTimersByTime(6300);
    expect(pipeline['pipelineLogs']().length).toBe(14);
    expect(pipeline['pipelineStatus']()).toBe('success');
  });
});
