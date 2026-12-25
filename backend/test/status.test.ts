import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { APIGatewayProxyEvent } from 'aws-lambda';

vi.mock('@aws-sdk/client-ses', () => ({
  SESClient: vi.fn(),
  SendEmailCommand: vi.fn(),
}));

const DESI = 'https://desitongue.weinventify.com/api/health';
const RANGMAATI = 'https://rangmaati-sangrah.weinventify.com/api/health';

const fetchMock = vi.fn<typeof fetch>();

/** A fresh module each time, so one test never sees another's cached results. */
async function loadHandler() {
  vi.resetModules();
  const { handler } = await import('../src/index');
  return (overrides: Partial<APIGatewayProxyEvent> = {}) =>
    handler({
      httpMethod: 'GET',
      path: '/status',
      body: null,
      queryStringParameters: null,
      ...overrides,
    } as APIGatewayProxyEvent);
}

function answer(statuses: Record<string, number>): void {
  fetchMock.mockImplementation(
    async (input) => new Response('secret', { status: statuses[String(input)] }),
  );
}

const byId = (body: string) =>
  Object.fromEntries(
    (JSON.parse(body) as { id: string }[]).map((service) => [service.id, service]),
  );

describe('GET /status', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-25T10:00:00.000Z') });
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('should report every service as up, without passing upstream bodies through', async () => {
    answer({ [DESI]: 200, [RANGMAATI]: 200 });
    const get = await loadHandler();
    const response = await get();

    expect(response.statusCode).toBe(200);
    expect(response.headers?.['Cache-Control']).toBe('public, max-age=60');
    expect(response.headers?.['Access-Control-Allow-Origin']).toBe('*');
    expect(response.body).not.toContain('secret');
    expect(JSON.parse(response.body)).toEqual([
      {
        id: 'desi-tongue',
        name: 'Desi Tongue API',
        up: true,
        httpStatus: 200,
        latencyMs: 0,
        checkedAt: '2026-12-25T10:00:00.000Z',
      },
      {
        id: 'rangmaati',
        name: 'Rangmaati Sangrah API',
        up: true,
        httpStatus: 200,
        latencyMs: 0,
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
    ]);
  });

  it.each([503, 404, 301])(
    'should report a service answering %i as down, and still return 200',
    async (status) => {
      answer({ [DESI]: status, [RANGMAATI]: 200 });
      const get = await loadHandler();
      const response = await get();
      const services = byId(response.body);

      expect(response.statusCode).toBe(200);
      expect(services['desi-tongue']).toMatchObject({ up: false, httpStatus: status });
      expect(services['rangmaati']).toMatchObject({ up: true });
    },
  );

  it('should report a network error as down', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const get = await loadHandler();
    const response = await get();

    expect(response.statusCode).toBe(200);
    expect(byId(response.body)['rangmaati']).toMatchObject({
      up: false,
      httpStatus: null,
      latencyMs: null,
    });
  });

  it('should give up on a service after 3 seconds', async () => {
    fetchMock.mockImplementation((input, init) =>
      String(input) === RANGMAATI
        ? Promise.resolve(new Response(null, { status: 200 }))
        : new Promise((_resolve, reject) =>
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
          ),
    );
    const get = await loadHandler();
    let done = false;
    const pending = get().finally(() => (done = true));

    await vi.advanceTimersByTimeAsync(2999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    const services = byId((await pending).body);
    expect(services['desi-tongue']).toMatchObject({ up: false, httpStatus: null });
    expect(services['rangmaati']).toMatchObject({ up: true });
  });

  it('should check the services in parallel, so two hanging ones still take 3 seconds', async () => {
    fetchMock.mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    );
    const get = await loadHandler();
    let done = false;
    const pending = get().finally(() => (done = true));

    await vi.advanceTimersByTimeAsync(3000);

    expect(done).toBe(true);
    const services = byId((await pending).body);
    expect(services['desi-tongue']).toMatchObject({ up: false });
    expect(services['rangmaati']).toMatchObject({ up: false });
  });

  it('should report how long each service took to answer', async () => {
    fetchMock.mockImplementation(
      (input) =>
        new Promise((resolve) =>
          setTimeout(() => resolve(new Response(null)), String(input) === DESI ? 250 : 40),
        ),
    );
    const get = await loadHandler();
    const pending = get();

    await vi.advanceTimersByTimeAsync(250);

    const services = byId((await pending).body);
    expect(services['desi-tongue']).toMatchObject({ latencyMs: 250 });
    expect(services['rangmaati']).toMatchObject({ latencyMs: 40 });
  });

  it('should reuse results for 60 seconds, then check again', async () => {
    answer({ [DESI]: 200, [RANGMAATI]: 200 });
    const get = await loadHandler();
    await get();
    await vi.advanceTimersByTimeAsync(59_999);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(1);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('should only ever call the listed addresses, whatever the request asks for', async () => {
    answer({ [DESI]: 200, [RANGMAATI]: 200 });
    const get = await loadHandler();
    await get({
      queryStringParameters: { url: 'https://attacker.example' },
      body: JSON.stringify({ url: 'https://attacker.example' }),
    });

    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([DESI, RANGMAATI]);
    expect(fetchMock.mock.calls.every(([, init]) => init?.redirect === 'manual')).toBe(true);
  });

  it('should answer only GET on /status', async () => {
    const get = await loadHandler();
    const response = await get({ httpMethod: 'PUT' });

    expect(response.statusCode).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
