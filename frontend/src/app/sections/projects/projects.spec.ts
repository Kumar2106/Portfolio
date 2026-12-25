import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Projects } from './projects';

const URL = 'https://api.example.test/status';

const answer = (desiUp: boolean) => [
  {
    id: 'desi-tongue',
    name: 'Desi Tongue API',
    up: desiUp,
    httpStatus: desiUp ? 200 : 503,
    latencyMs: 812,
    checkedAt: '2026-12-25T10:00:00.000Z',
  },
  {
    id: 'rangmaati',
    name: 'Rangmaati Sangrah API',
    up: true,
    httpStatus: 200,
    latencyMs: 40,
    checkedAt: '2026-12-25T10:00:00.000Z',
  },
  {
    id: 'portfolio',
    name: 'Portfolio contact API',
    up: true,
    httpStatus: null,
    latencyMs: null,
    checkedAt: '2026-12-25T10:00:00.000Z',
  },
];

describe('Projects', () => {
  let fixture: ComponentFixture<Projects>;
  let el: HTMLElement;
  let visibility: DocumentVisibilityState;
  const fetchMock = vi.fn<typeof fetch>();

  const rows = () =>
    Array.from(el.querySelectorAll<HTMLElement>('.status-row')).map((row) =>
      Array.from(row.children, (cell) => cell.textContent!.trim()).join('|'),
    );
  const badges = () =>
    Array.from(el.querySelectorAll('.status-badge'), (badge) => badge.textContent!.trim());
  const message = () => el.querySelector('[role="status"]')!.textContent!.trim();

  const reply = (body: unknown, status = 200) =>
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(body), { status }));

  async function settle(ms = 0): Promise<void> {
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  }

  async function create(url = URL): Promise<void> {
    fixture = TestBed.createComponent(Projects);
    fixture.componentInstance['statusApiUrl'] = url;
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle();
  }

  beforeEach(async () => {
    vi.useFakeTimers({ now: new Date('2026-12-25T10:00:00.000Z') });
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    await TestBed.configureTestingModule({ imports: [Projects] }).compileComponents();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('should show the five projects and three notes, with this portfolio last', async () => {
    await create('');

    const names = Array.from(el.querySelectorAll('.project-name'), (n) => n.textContent!.trim());
    expect(names).toEqual([
      'Desi Tongue',
      'Rangmaati Sangrah',
      'AffectSense',
      'LLM Gateway',
      'This portfolio',
    ]);
    expect(el.querySelectorAll('.note-card').length).toBe(3);
    expect(el.textContent).toContain('Based on freellmapi (MIT)');
  });

  it('should make no request and show unknown when no status URL is configured', async () => {
    await create('');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(badges()).toEqual(['Unknown', 'Unknown', 'Unknown']);
    expect(message()).toBe('');
  });

  it('should show each service as up or down, with latency and age', async () => {
    reply(answer(false));
    await create();

    expect(fetchMock.mock.calls[0][0]).toBe(URL);
    expect(rows()).toEqual([
      'Desi Tongue API|Down|812 ms|checked 0 s ago',
      'Rangmaati Sangrah API|Up|40 ms|checked 0 s ago',
      'Portfolio contact API|Up||checked 0 s ago',
    ]);
    expect(badges()).toEqual(['Down', 'Up', 'Up']);
  });

  it('should keep the age current between checks', async () => {
    reply(answer(true));
    await create();

    await settle(30_000);

    expect(rows()[0]).toContain('checked 30 s ago');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['is throttled', () => reply({ message: 'Too Many Requests' }, 429)],
    ['answers something else', () => reply({ unexpected: true })],
    ['cannot be reached', () => fetchMock.mockRejectedValue(new TypeError('offline'))],
  ])('should say the status is unavailable when the API %s', async (_case, fail) => {
    fail();
    await create();

    expect(message()).toBe('Status unavailable');
    expect(badges()).toEqual(['Unknown', 'Unknown', 'Unknown']);
  });

  it('should drop old results when a later check fails, and recover after that', async () => {
    reply(answer(true));
    await create();

    reply({}, 500);
    await settle(60_000);
    expect(badges()).toEqual(['Unknown', 'Unknown', 'Unknown']);

    reply(answer(true));
    await settle(60_000);
    expect(badges()).toEqual(['Up', 'Up', 'Up']);
    expect(message()).toBe('');
  });

  it('should give up on a request that never answers', async () => {
    fetchMock.mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    );
    await create();

    await settle(10_000);

    expect(message()).toBe('Status unavailable');
  });

  it('should pause while the tab is hidden and check again when it is shown', async () => {
    reply(answer(true));
    await create();

    visibility = 'hidden';
    await settle(180_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('should not check again when the tab is shown within a minute of the last check', async () => {
    reply(answer(true));
    await create();

    visibility = 'hidden';
    await settle(10_000);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('should stop checking once destroyed', async () => {
    reply(answer(true));
    await create();

    fixture.destroy();
    await vi.advanceTimersByTimeAsync(180_000);
    document.dispatchEvent(new Event('visibilitychange'));

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
