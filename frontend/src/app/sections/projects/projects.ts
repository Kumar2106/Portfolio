import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { environment } from '../../../environments/environment';
import { ENGINEERING_NOTES, PROJECTS, StatusId } from './projects.data';

/** One entry of the GET /status response. */
export interface ServiceStatus {
  id: string;
  name: string;
  up: boolean;
  httpStatus: number | null;
  latencyMs: number | null;
  checkedAt: string;
}

type State = 'up' | 'down' | 'unknown';

const STATE_LABELS: Record<State, string> = { up: 'Up', down: 'Down', unknown: 'Unknown' };

const REFRESH_MS = 60_000;
/** How often the "checked X ago" text is brought up to date. */
const CLOCK_MS = 10_000;
const REQUEST_TIMEOUT_MS = 10_000;

/** Shown until the API answers, so the board keeps its shape. */
const SERVICES: readonly { id: StatusId; name: string }[] = [
  { id: 'desi-tongue', name: 'Desi Tongue API' },
  { id: 'rangmaati', name: 'Rangmaati Sangrah API' },
  { id: 'portfolio', name: 'Portfolio contact API' },
];

function isServiceStatus(value: unknown): value is ServiceStatus {
  const service = value as Partial<ServiceStatus> | null;
  return (
    typeof service?.id === 'string' &&
    typeof service.up === 'boolean' &&
    typeof service.checkedAt === 'string' &&
    (service.latencyMs === null || typeof service.latencyMs === 'number')
  );
}

function ago(timestamp: string, now: number): string {
  const seconds = Math.max(0, Math.round((now - Date.parse(timestamp)) / 1000));
  if (Number.isNaN(seconds)) {
    return '';
  }
  return seconds < 60 ? `checked ${seconds} s ago` : `checked ${Math.floor(seconds / 60)} min ago`;
}

@Component({
  selector: 'app-projects',
  imports: [],
  templateUrl: './projects.html',
  styleUrl: './projects.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Projects implements OnInit, OnDestroy {
  protected readonly projects = PROJECTS;
  protected readonly notes = ENGINEERING_NOTES;

  private readonly document = inject(DOCUMENT);
  /** Empty in development and tests: nothing is called and every service shows as unknown. */
  private statusApiUrl: string = environment.statusApiUrl;

  private readonly results = signal<readonly ServiceStatus[]>([]);
  private readonly now = signal(Date.now());
  protected readonly unavailable = signal(false);

  protected readonly rows = computed(() => {
    const byId = new Map(this.results().map((result) => [result.id, result]));
    return SERVICES.map(({ id, name }) => {
      const result = byId.get(id);
      const state: State = result ? (result.up ? 'up' : 'down') : 'unknown';
      return {
        id,
        name,
        state,
        label: STATE_LABELS[state],
        latency:
          result && result.latencyMs !== null ? `${Math.round(result.latencyMs)} ms` : undefined,
        checked: result ? ago(result.checkedAt, this.now()) : undefined,
      };
    });
  });

  protected readonly states = computed(
    () => new Map(this.rows().map((row) => [row.id, { state: row.state, label: row.label }])),
  );

  private refreshTimer?: ReturnType<typeof setInterval>;
  private clockTimer?: ReturnType<typeof setInterval>;
  private lastRequestAt = 0;
  private loading = false;
  private destroyed = false;

  private readonly onVisibilityChange = (): void => {
    if (this.document.visibilityState === 'visible') {
      this.now.set(Date.now());
      if (Date.now() - this.lastRequestAt >= REFRESH_MS) {
        void this.refresh();
      }
    }
  };

  ngOnInit(): void {
    if (!this.statusApiUrl) {
      return;
    }
    void this.refresh();
    this.refreshTimer = setInterval(() => {
      if (this.document.visibilityState === 'visible') {
        void this.refresh();
      }
    }, REFRESH_MS);
    this.clockTimer = setInterval(() => this.now.set(Date.now()), CLOCK_MS);
    this.document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    clearInterval(this.refreshTimer);
    clearInterval(this.clockTimer);
    this.document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private async refresh(): Promise<void> {
    if (this.loading) {
      return;
    }
    this.loading = true;
    this.lastRequestAt = Date.now();
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(this.statusApiUrl, { signal: abort.signal });
      if (!response.ok) {
        throw new Error(`status ${response.status}`);
      }
      const body: unknown = await response.json();
      if (!Array.isArray(body) || !body.every(isServiceStatus)) {
        throw new Error('unexpected response');
      }
      if (!this.destroyed) {
        this.results.set(body);
        this.unavailable.set(false);
        this.now.set(Date.now());
      }
    } catch {
      // Old results would claim more than is known, so they are dropped
      if (!this.destroyed) {
        this.results.set([]);
        this.unavailable.set(true);
      }
    } finally {
      clearTimeout(timeout);
      this.loading = false;
    }
  }
}
