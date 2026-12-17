/**
 * Batched Open-Meteo requests for the weather map grid.
 *
 * Open-Meteo bills a request as max(1, variables / 10 × max(1, days / 14))
 * calls per location. The map asks for exactly the 10 variables the drone
 * score needs and at most a few days, so every grid point costs one call, and
 * that one call covers every map layer, both display modes and all 24 hours.
 * Several points share one HTTP request (comma-separated coordinates).
 */

const BASE_URL = 'https://api.open-meteo.com/v1/forecast';

/** The inputs of scoreHour(), and nothing else: ten variables, the most one API call covers. */
export const GRID_VARIABLES = [
  'temperature_2m',
  'relative_humidity_2m',
  'precipitation_probability',
  'weather_code',
  'cloud_cover',
  'visibility',
  'wind_speed_10m',
  'wind_speed_80m',
  'wind_speed_120m',
  'wind_gusts_10m',
] as const;

export type GridVariable = (typeof GRID_VARIABLES)[number];

/** One local day at one point: 24 values per variable, indexed by local hour; null where the API has none. */
export type GridDayValues = Record<GridVariable, (number | null)[]>;

export interface GridFetchResult {
  /** Per requested point, in request order: local date (YYYY-MM-DD) → values. */
  points: Record<string, GridDayValues>[];
  utcOffsetSeconds: number | null;
}

export type RateLimitPeriod = 'minute' | 'hour' | 'day';

/**
 * HTTP 429 from Open-Meteo; `period` is the limit window that tripped, and
 * `retryAfterMs` how long the API said to wait, when it said so.
 */
export class RateLimitError extends Error {
  constructor(
    public readonly period: RateLimitPeriod,
    reason: string,
    public readonly retryAfterMs: number | null = null
  ) {
    super(reason || 'API request limit exceeded');
    this.name = 'RateLimitError';
  }
}

/**
 * The API answered with an error status (`kind` 'http'), or with a body the
 * app can't use ('badResponse'). `reason` is the API's own explanation, if any.
 */
export class GridApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly reason: string,
    public readonly kind: 'http' | 'badResponse' = 'http'
  ) {
    super(reason || (kind === 'http' ? `Weather API error: ${status}` : 'Unusable weather API response'));
    this.name = 'GridApiError';
  }
}

export interface GridCoordinate {
  lat: number;
  lon: number;
}

function emptyDay(): GridDayValues {
  const day = {} as GridDayValues;
  for (const variable of GRID_VARIABLES) {
    day[variable] = new Array<number | null>(24).fill(null);
  }
  return day;
}

/** Splits one location's hourly arrays into local days. */
export function parseGridLocation(location: any): Record<string, GridDayValues> {
  const hourly = location?.hourly;
  const times: unknown = hourly?.time;
  const days: Record<string, GridDayValues> = {};
  if (!Array.isArray(times)) return days;

  times.forEach((time: unknown, i: number) => {
    if (typeof time !== 'string' || time.length < 13) return;
    const date = time.slice(0, 10);
    const hour = Number(time.slice(11, 13));
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) return;
    const day = (days[date] ??= emptyDay());
    for (const variable of GRID_VARIABLES) {
      const value = hourly[variable]?.[i];
      day[variable][hour] = typeof value === 'number' ? value : null;
    }
  });
  return days;
}

function rateLimitPeriod(reason: string): RateLimitPeriod {
  if (/daily/i.test(reason)) return 'day';
  if (/minutely/i.test(reason)) return 'minute';
  return 'hour';
}

/**
 * Milliseconds until the API's limit window resets, from a 429 response's
 * Retry-After (seconds, or an HTTP date) or else X-RateLimit-Reset (epoch
 * seconds); null when neither header is usable.
 */
export function retryAfterMs(headers: Headers | undefined, nowMs: number = Date.now()): number | null {
  const retryAfter = headers?.get('retry-after')?.trim();
  if (retryAfter) {
    if (/^\d+$/.test(retryAfter)) return Number(retryAfter) * 1000;
    // An HTTP date names its weekday and month; Date.parse alone also accepts things like "-5"
    const at = /[a-z]/i.test(retryAfter) ? Date.parse(retryAfter) : NaN;
    if (!Number.isNaN(at)) return Math.max(0, at - nowMs);
  }
  const reset = Number(headers?.get('x-ratelimit-reset'));
  return reset > 0 ? Math.max(0, reset * 1000 - nowMs) : null;
}

async function readReason(response: Response): Promise<string> {
  try {
    const body = await response.json();
    return typeof body?.reason === 'string' ? body.reason : '';
  } catch {
    return '';
  }
}

export function buildGridUrl(
  points: GridCoordinate[],
  startDate: string,
  endDate: string,
  timezone: string
): string {
  const params = new URLSearchParams({
    latitude: points.map((p) => p.lat.toFixed(2)).join(','),
    longitude: points.map((p) => p.lon.toFixed(2)).join(','),
    hourly: GRID_VARIABLES.join(','),
    timezone,
    start_date: startDate,
    end_date: endDate,
    wind_speed_unit: 'kmh',
    temperature_unit: 'celsius',
  });
  return `${BASE_URL}?${params.toString().replace(/%2C/gi, ',')}`;
}

/**
 * Fetches hourly grid data for `points` over [startDate, endDate] (local dates
 * in `timezone`, at most 14 days so each point stays one API call).
 */
export async function fetchGridForecast(
  points: GridCoordinate[],
  startDate: string,
  endDate: string,
  timezone: string,
  options: { signal?: AbortSignal; fetchFn?: typeof fetch } = {}
): Promise<GridFetchResult> {
  if (points.length === 0) return { points: [], utcOffsetSeconds: null };
  const fetchFn = options.fetchFn ?? fetch;
  const response = await fetchFn(buildGridUrl(points, startDate, endDate, timezone), {
    signal: options.signal,
  });

  if (response.status === 429) {
    const reason = await readReason(response);
    throw new RateLimitError(rateLimitPeriod(reason), reason, retryAfterMs(response.headers));
  }
  if (!response.ok) {
    throw new GridApiError(response.status, await readReason(response));
  }

  const json = await response.json();
  // One coordinate returns an object, several return an array in request order
  const locations: any[] = Array.isArray(json) ? json : [json];
  if (locations.length !== points.length) {
    throw new GridApiError(response.status, '', 'badResponse');
  }
  const offset = locations[0]?.utc_offset_seconds;
  return {
    points: locations.map(parseGridLocation),
    utcOffsetSeconds: typeof offset === 'number' ? offset : null,
  };
}
