/**
 * Loads and caches weather-map grid data while staying well inside
 * Open-Meteo's free-tier limits (600 calls/minute, 5000/hour, 10000/day per IP).
 *
 * - Every grid point is one API call (see openMeteoGrid.ts), and each call
 *   fetches the selected day plus the next ones at no extra cost, so changing
 *   the hour, layer, mode, or moving to a nearby day needs no new request.
 * - Points are cached per time zone, date and lattice point, in memory and on
 *   disk, for GRID_TTL_MS. Stale points stay visible while they are refetched.
 * - A new view replaces the queue: points of the previous view that were not
 *   sent yet are dropped. Requests already sent still land in the cache.
 * - Points are sent centre-first in batches; a points-per-minute and per-hour
 *   cap paces bursts, and an HTTP 429 pauses loading until the tripped
 *   minute/hour/day window resets.
 *
 * This module has no React Native imports so it can be tested in Node.
 */
import {
  fetchGridForecast,
  GridApiError,
  type GridDayValues,
  RateLimitError,
  type RateLimitPeriod,
} from '../api/openMeteoGrid';
import { addDaysToDateString } from '../utils/time';
import { type GridPoint, pointKey } from './grid';

export interface GridDay {
  fetchedAt: number;
  values: GridDayValues;
}

export interface GridStorage {
  /** Entries keyed by pointKey, or null when nothing is stored. */
  load(timezone: string, date: string): Promise<Record<string, GridDay> | null>;
  save(timezone: string, date: string, entries: Record<string, GridDay>): void;
}

export interface GridRequest {
  /** IANA time zone all points are requested in, so every cell shows the same instant. */
  timezone: string;
  /** Today in that time zone; dates before it are dropped from memory. */
  today: string;
  /** Date shown on the map. */
  date: string;
  /** Last date fetched in the same call (≤ 13 days after `date`). */
  endDate: string;
  /** Points to load, most important first. */
  points: GridPoint[];
}

export type GridPauseReason = 'budget' | RateLimitPeriod;

export type GridLoaderStatus =
  | { kind: 'idle' }
  | { kind: 'loading'; remaining: number }
  | { kind: 'paused'; reason: GridPauseReason; retryAt: number; remaining: number }
  | { kind: 'error'; error: GridLoadError };

/**
 * Why the last load failed, for the UI to describe in the user's language.
 * `reason` is the weather API's own explanation, when it gave one (in English).
 */
export type GridLoadError =
  | { code: 'http'; status: number; reason: string }
  | { code: 'badResponse' }
  | { code: 'network' }
  | { code: 'unknown' };

function toLoadError(e: unknown): GridLoadError {
  if (e instanceof GridApiError) {
    return e.kind === 'http' ? { code: 'http', status: e.status, reason: e.reason } : { code: 'badResponse' };
  }
  // fetch() rejects with a TypeError when the request can't be made at all
  if (e instanceof TypeError) return { code: 'network' };
  // A body that isn't JSON
  if (e instanceof SyntaxError) return { code: 'badResponse' };
  return { code: 'unknown' };
}

export interface GridSnapshot {
  /** Increments whenever cached data changes. */
  version: number;
  status: GridLoaderStatus;
}

/** How long fetched data is used before it is refetched (models update roughly hourly). */
export const GRID_TTL_MS = 60 * 60 * 1000;
/** Points per HTTP request. */
export const BATCH_SIZE = 50;
/** Map's own cap, half of Open-Meteo's per-minute limit, leaving room for the forecast and shared IPs. */
export const MAX_CALLS_PER_MINUTE = 300;
/** Map's own cap, below Open-Meteo's 5000 calls/hour. */
export const MAX_CALLS_PER_HOUR = 3000;

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const SAVE_DELAY_MS = 1_500;
/** Points kept per day in memory and on disk (about 1 KB each as JSON); the most recently fetched win. */
const MAX_POINTS_PER_DAY = 1_500;

/** Added to the wait the API asks for after an HTTP 429. */
const RETRY_MARGIN_MS = 2_000;
/** Longest wait taken from a 429's headers, so a bad header cannot stall the map for days. */
const MAX_RETRY_WAIT_MS = 25 * HOUR_MS;

/**
 * Epoch ms at which to retry after an HTTP 429: when the API said its window
 * resets, plus a margin. Without that, a whole window from now for the minute
 * and hour limits (Open-Meteo's windows do not reset on the clock), and just
 * after midnight UTC for the daily limit.
 */
export function rateLimitRetryAt(period: RateLimitPeriod, retryAfterMs: number | null, nowMs: number): number {
  if (retryAfterMs !== null && Number.isFinite(retryAfterMs)) {
    return nowMs + Math.min(Math.max(retryAfterMs, 0) + RETRY_MARGIN_MS, MAX_RETRY_WAIT_MS);
  }
  if (period === 'minute') return nowMs + MINUTE_MS + RETRY_MARGIN_MS;
  if (period === 'hour') return nowMs + HOUR_MS + RETRY_MARGIN_MS;
  return (Math.floor(nowMs / DAY_MS) + 1) * DAY_MS + 60_000;
}

export function datesBetween(start: string, end: string): string[] {
  const dates: string[] = [];
  for (let d = start; d <= end && dates.length < 31; d = addDaysToDateString(d, 1)) {
    dates.push(d);
  }
  return dates;
}

const dayKey = (timezone: string, date: string) => `${timezone}|${date}`;

interface LoaderDeps {
  fetchGrid?: typeof fetchGridForecast;
  storage?: GridStorage;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export class GridLoader {
  private readonly fetchGrid: typeof fetchGridForecast;
  private readonly storage: GridStorage | undefined;
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;

  private days = new Map<string, Map<string, GridDay>>();
  private diskLoads = new Map<string, Promise<void>>();
  private inFlight = new Map<string, number>();
  private inFlightPoints = 0;
  private queue: GridPoint[] = [];
  private current: GridRequest | null = null;
  private pumping = false;
  private resumeTimer: unknown = null;
  private calls: { at: number; count: number }[] = [];
  private pausedUntil = 0;
  private pauseReason: GridPauseReason = 'budget';
  private lastError: GridLoadError | null = null;
  private saveTimers = new Map<string, unknown>();
  private utcOffsets = new Map<string, number>();
  private listeners = new Set<() => void>();
  private snapshot: GridSnapshot = { version: 0, status: { kind: 'idle' } };

  constructor(deps: LoaderDeps = {}) {
    this.fetchGrid = deps.fetchGrid ?? fetchGridForecast;
    this.storage = deps.storage;
    this.now = deps.now ?? Date.now;
    this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer =
      deps.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  }

  // ── Reading ────────────────────────────────────────────────────────────

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): GridSnapshot => this.snapshot;

  getDay(timezone: string, date: string, point: Pick<GridPoint, 'lat' | 'apiLon'>): GridDay | undefined {
    return this.days.get(dayKey(timezone, date))?.get(pointKey(point.lat, point.apiLon));
  }

  /** UTC offset Open-Meteo reported for `timezone` in the latest response. */
  getUtcOffset(timezone: string): number | undefined {
    return this.utcOffsets.get(timezone);
  }

  // ── Loading ────────────────────────────────────────────────────────────

  /** Loads what `request` needs, replacing any points still queued for an earlier view. */
  request(request: GridRequest): void {
    this.current = request;
    this.queue = [];
    this.lastError = null;
    this.dropPastDays(request.today);

    const dates = datesBetween(request.date, request.endDate);
    Promise.all(dates.map((date) => this.loadFromDisk(request.timezone, date))).then(() => {
      if (this.current !== request) return;
      this.queue = request.points.filter((point) => this.needsFetch(request, point));
      this.updateStatus();
      void this.pump();
    });
  }

  /** Tries the current view again, e.g. after an error. */
  retry(): void {
    if (this.current) this.request({ ...this.current });
  }

  /** Forgets everything in memory (the disk cache is cleared separately). */
  clearMemory(): void {
    this.days.clear();
    this.diskLoads.clear();
    this.queue = [];
    this.current = null;
    this.lastError = null;
    for (const handle of this.saveTimers.values()) this.clearTimer(handle);
    this.saveTimers.clear();
    this.updateStatus();
    this.emit(true);
  }

  private needsFetch(request: GridRequest, point: GridPoint): boolean {
    const key = pointKey(point.lat, point.apiLon);
    const day = this.days.get(dayKey(request.timezone, request.date))?.get(key);
    if (day && this.now() - day.fetchedAt < GRID_TTL_MS) return false;
    return !this.inFlight.has(`${dayKey(request.timezone, request.date)}|${key}`);
  }

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.queue.length > 0 && this.current) {
        const request = this.current;
        const wait = this.waitMs();
        if (wait > 0) {
          this.scheduleResume(wait);
          break;
        }
        const size = Math.min(BATCH_SIZE, this.allowance());
        const batch: GridPoint[] = [];
        while (this.queue.length > 0 && batch.length < size) {
          const point = this.queue.shift()!;
          if (this.needsFetch(request, point)) batch.push(point);
        }
        if (batch.length > 0) await this.fetchBatch(request, batch);
      }
    } finally {
      this.pumping = false;
      this.updateStatus();
    }
  }

  private async fetchBatch(request: GridRequest, batch: GridPoint[]): Promise<void> {
    const dates = datesBetween(request.date, request.endDate);
    const marks = batch.flatMap((point) =>
      dates.map((date) => `${dayKey(request.timezone, date)}|${pointKey(point.lat, point.apiLon)}`)
    );
    marks.forEach((mark) => this.inFlight.set(mark, (this.inFlight.get(mark) ?? 0) + 1));
    this.inFlightPoints += batch.length;
    this.calls.push({ at: this.now(), count: batch.length });
    this.updateStatus();

    try {
      const result = await this.fetchGrid(
        batch.map((point) => ({ lat: point.lat, lon: point.apiLon })),
        request.date,
        request.endDate,
        request.timezone
      );
      const fetchedAt = this.now();
      const touched = new Set<string>();
      result.points.forEach((days, i) => {
        const key = pointKey(batch[i].lat, batch[i].apiLon);
        for (const [date, values] of Object.entries(days)) {
          this.dayMap(request.timezone, date).set(key, { fetchedAt, values });
          touched.add(date);
        }
      });
      if (result.utcOffsetSeconds !== null) {
        this.utcOffsets.set(request.timezone, result.utcOffsetSeconds);
      }
      touched.forEach((date) => this.scheduleSave(request.timezone, date));
      this.emit(true);
    } catch (e) {
      if (e instanceof RateLimitError) {
        this.pausedUntil = rateLimitRetryAt(e.period, e.retryAfterMs, this.now());
        this.pauseReason = e.period;
        // Retry these points once the window resets, unless the view moved on
        if (this.current === request) this.queue = [...batch, ...this.queue];
      } else {
        this.lastError = toLoadError(e);
        // Stop this view; panning, changing the date or retry() starts again
        if (this.current === request) this.queue = [];
      }
    } finally {
      marks.forEach((mark) => {
        const count = (this.inFlight.get(mark) ?? 1) - 1;
        if (count > 0) this.inFlight.set(mark, count);
        else this.inFlight.delete(mark);
      });
      this.inFlightPoints -= batch.length;
    }
  }

  // ── Pacing ─────────────────────────────────────────────────────────────

  private usedSince(since: number): number {
    return this.calls.reduce((sum, call) => (call.at > since ? sum + call.count : sum), 0);
  }

  /** Calls the map may still make now. */
  private allowance(): number {
    const now = this.now();
    this.calls = this.calls.filter((call) => call.at > now - HOUR_MS);
    return Math.min(
      MAX_CALLS_PER_MINUTE - this.usedSince(now - MINUTE_MS),
      MAX_CALLS_PER_HOUR - this.usedSince(now - HOUR_MS)
    );
  }

  /** Milliseconds until the next batch may be sent. */
  private waitMs(): number {
    const now = this.now();
    if (this.pausedUntil > now) return this.pausedUntil - now;
    if (this.allowance() > 0) return 0;

    // Over budget: wait until enough of the oldest calls leave their window
    const overHour = this.usedSince(now - HOUR_MS) >= MAX_CALLS_PER_HOUR;
    const windowMs = overHour ? HOUR_MS : MINUTE_MS;
    const oldest = this.calls.find((call) => call.at > now - windowMs);
    const until = (oldest ? oldest.at + windowMs : now) + 1_000;
    this.pausedUntil = until;
    this.pauseReason = 'budget';
    return until - now;
  }

  private scheduleResume(ms: number): void {
    if (this.resumeTimer !== null) this.clearTimer(this.resumeTimer);
    this.resumeTimer = this.setTimer(() => {
      this.resumeTimer = null;
      void this.pump();
    }, ms);
  }

  // ── Storage ────────────────────────────────────────────────────────────

  private dayMap(timezone: string, date: string): Map<string, GridDay> {
    const key = dayKey(timezone, date);
    let map = this.days.get(key);
    if (!map) {
      map = new Map();
      this.days.set(key, map);
    }
    return map;
  }

  private loadFromDisk(timezone: string, date: string): Promise<void> {
    const key = dayKey(timezone, date);
    let pending = this.diskLoads.get(key);
    if (!pending) {
      pending = (this.storage?.load(timezone, date) ?? Promise.resolve(null))
        .then((entries) => {
          if (!entries) return;
          const map = this.dayMap(timezone, date);
          let changed = false;
          for (const [point, day] of Object.entries(entries)) {
            const existing = map.get(point);
            if (!existing || existing.fetchedAt < day.fetchedAt) {
              map.set(point, day);
              changed = true;
            }
          }
          if (changed) this.emit(true);
        })
        .catch(() => {
          // A broken cache file only costs a refetch
        });
      this.diskLoads.set(key, pending);
    }
    return pending;
  }

  private scheduleSave(timezone: string, date: string): void {
    const key = dayKey(timezone, date);
    const map = this.days.get(key);
    if (map && map.size > MAX_POINTS_PER_DAY) {
      // Keep the most recently fetched points
      const newest = [...map.entries()]
        .sort((a, b) => b[1].fetchedAt - a[1].fetchedAt)
        .slice(0, MAX_POINTS_PER_DAY);
      this.days.set(key, new Map(newest));
    }
    if (!this.storage || this.saveTimers.has(key)) return;
    this.saveTimers.set(
      key,
      this.setTimer(() => {
        this.saveTimers.delete(key);
        const entries = this.days.get(key);
        if (entries) this.storage?.save(timezone, date, Object.fromEntries(entries));
      }, SAVE_DELAY_MS)
    );
  }

  private dropPastDays(today: string): void {
    for (const key of [...this.days.keys()]) {
      const date = key.slice(key.lastIndexOf('|') + 1);
      if (date < today) {
        this.days.delete(key);
        this.diskLoads.delete(key);
      }
    }
  }

  // ── Status ─────────────────────────────────────────────────────────────

  private updateStatus(): void {
    const remaining = this.queue.length + this.inFlightPoints;
    let status: GridLoaderStatus;
    if (this.queue.length > 0 && this.pausedUntil > this.now()) {
      status = { kind: 'paused', reason: this.pauseReason, retryAt: this.pausedUntil, remaining };
    } else if (remaining > 0) {
      status = { kind: 'loading', remaining };
    } else if (this.lastError) {
      status = { kind: 'error', error: this.lastError };
    } else {
      status = { kind: 'idle' };
    }
    if (JSON.stringify(status) !== JSON.stringify(this.snapshot.status)) {
      this.snapshot = { ...this.snapshot, status };
      this.emit(false);
    }
  }

  private emit(dataChanged: boolean): void {
    if (dataChanged) {
      this.snapshot = { ...this.snapshot, version: this.snapshot.version + 1 };
    }
    this.listeners.forEach((listener) => listener());
  }
}
