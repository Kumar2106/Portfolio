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

  it('should follow the newest log line until the visitor scrolls up', () => {
    const fixture = TestBed.createComponent(Pipeline);
    const pipeline = fixture.componentInstance;
    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();
    const el = (fixture.nativeElement as HTMLElement).querySelector('.pipeline-console-window')!;
    // jsdom has no layout: 20px per line in a 100px window
    Object.defineProperty(el, 'clientHeight', { value: 100 });
    Object.defineProperty(el, 'scrollHeight', {
      get: () => 20 * el.querySelectorAll('.log-line').length,
    });
    const runTo = (ms: number) => {
      vi.advanceTimersByTime(ms);
      fixture.detectChanges();
    };

    pipeline['triggerPipelineDemo']();
    runTo(6300);
    expect(el.scrollTop).toBe(280);

    pipeline['triggerPipelineDemo']();
    runTo(4000);
    el.scrollTop = 10;
    el.dispatchEvent(new Event('scroll'));
    runTo(2300);
    expect(pipeline['pipelineStatus']()).toBe('success');
    expect(el.scrollTop).toBe(10);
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
