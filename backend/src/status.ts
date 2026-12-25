/** Live status of the projects shown on the portfolio, served by GET /status. */

export interface ServiceStatus {
  id: string;
  name: string;
  up: boolean;
  httpStatus: number | null;
  latencyMs: number | null;
  checkedAt: string;
}

interface Service {
  id: string;
  name: string;
  /** Null for this service itself: if the code is running, it is up. */
  url: string | null;
}

/** The only addresses that are ever called. Nothing from a request can add to or change this list. */
const SERVICES: readonly Service[] = [
  {
    id: 'desi-tongue',
    name: 'Desi Tongue API',
    url: 'https://desitongue.weinventify.com/api/health',
  },
  {
    id: 'rangmaati',
    name: 'Rangmaati Sangrah API',
    url: 'https://rangmaati-sangrah.weinventify.com/api/health',
  },
  { id: 'portfolio', name: 'Portfolio contact API', url: null },
];

const CHECK_TIMEOUT_MS = 3000;
export const STATUS_CACHE_MS = 60_000;

let cache: { expiresAt: number; services: ServiceStatus[] } | undefined;

/** Results are kept for a minute per Lambda instance, so visitors do not multiply the upstream calls. */
export async function getStatus(): Promise<ServiceStatus[]> {
  if (cache && Date.now() < cache.expiresAt) {
    return cache.services;
  }
  const services = await Promise.all(SERVICES.map(check));
  cache = { expiresAt: Date.now() + STATUS_CACHE_MS, services };
  return services;
}

async function check({ id, name, url }: Service): Promise<ServiceStatus> {
  const checkedAt = new Date().toISOString();
  if (url === null) {
    return { id, name, up: true, httpStatus: null, latencyMs: null, checkedAt };
  }

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), CHECK_TIMEOUT_MS);
  const startedAt = Date.now();
  try {
    // A redirect is not followed: it would call an address that is not on the list, and it is not a 2xx
    const response = await fetch(url, { signal: abort.signal, redirect: 'manual' });
    const latencyMs = Date.now() - startedAt;
    // Only the status is used. Release the connection without reading the body.
    response.body?.cancel().catch(() => undefined);
    return { id, name, up: response.ok, httpStatus: response.status, latencyMs, checkedAt };
  } catch {
    return { id, name, up: false, httpStatus: null, latencyMs: null, checkedAt };
  } finally {
    clearTimeout(timer);
  }
}
