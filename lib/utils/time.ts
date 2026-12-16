/**
 * Returns the Monday of the week containing the given date.
 */
export function getMondayOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay(); // 0=Sunday
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Formats a date as YYYY-MM-DD string in local time.
 */
export function toDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses a YYYY-MM-DD string as a local midnight Date.
 */
export function fromDateString(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

/**
 * Returns true if two dates fall on the same calendar day (local time).
 */
export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Returns true if date is strictly before today (local time). Pass `today`
 * (e.g. from todayInZone) to compare against another time zone's date.
 */
export function isPastDay(date: Date, today: Date = new Date()): boolean {
  today = new Date(today);
  today.setHours(0, 0, 0, 0);
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d < today;
}

/**
 * Formats a time as HH:MM from a Date, in the given IANA time zone
 * (the forecast location's), or the phone's when none is given.
 */
export function formatTime(date: Date, timeZone?: string): string {
  const { hour, minute } = zonedParts(date, timeZone);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Formats a date as "Wednesday, 18 March".
 */
export function formatDateLong(date: Date): string {
  return date.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

/**
 * Formats a date as "Wed, Mar 18".
 */
export function formatDateShort(date: Date): string {
  return date.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/**
 * Returns the fractional hour [0,24) as a vertical position fraction [0,1],
 * in the given IANA time zone, or the phone's when none is given.
 */
export function hourFraction(date: Date, timeZone?: string): number {
  const { hour, minute } = zonedParts(date, timeZone);
  return (hour * 60 + minute) / 1440;
}

/**
 * Adds `days` calendar days to a date.
 */
export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/**
 * Formats a unix-ms timestamp as a human-readable string for cache display.
 */
export function formatCacheTime(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ── Location time zone ──────────────────────────────────────────────────────
// Forecast hours from Open-Meteo are wall-clock times at the forecast location
// (timezone=auto), while Date objects (sun times, "now") are instants. These
// helpers read an instant as wall-clock time in the location's IANA time zone,
// so both sides are compared on the same clock even when the phone is set to
// another zone. With no time zone (or an unknown one) they use the phone's.

export interface ZonedParts {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number; // 0–23
  minute: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat | null>();

function getFormatter(timeZone: string): Intl.DateTimeFormat | null {
  if (!formatterCache.has(timeZone)) {
    let fmt: Intl.DateTimeFormat | null = null;
    try {
      fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      });
    } catch {
      fmt = null; // unknown zone or no Intl time zone support: use the phone's
    }
    formatterCache.set(timeZone, fmt);
  }
  return formatterCache.get(timeZone) ?? null;
}

/**
 * Reads an instant as wall-clock date and time in the given IANA time zone.
 */
export function zonedParts(date: Date, timeZone?: string): ZonedParts {
  const fmt = timeZone ? getFormatter(timeZone) : null;
  if (fmt) {
    try {
      const parts: Record<string, number> = {};
      for (const p of fmt.formatToParts(date)) {
        if (p.type !== 'literal') parts[p.type] = Number(p.value);
      }
      if (
        Number.isFinite(parts.year) && Number.isFinite(parts.month) && Number.isFinite(parts.day) &&
        Number.isFinite(parts.hour) && Number.isFinite(parts.minute)
      ) {
        return {
          year: parts.year,
          month: parts.month,
          day: parts.day,
          hour: parts.hour % 24, // some engines print midnight as 24
          minute: parts.minute,
        };
      }
    } catch {
      // fall through to the phone's time zone
    }
  }
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
  };
}

/**
 * The hour (0–23) of an instant at the given IANA time zone.
 */
export function zonedHour(date: Date, timeZone?: string): number {
  return zonedParts(date, timeZone).hour;
}

/**
 * The calendar date (YYYY-MM-DD) of an instant at the given IANA time zone.
 */
export function zonedDateString(date: Date, timeZone?: string): string {
  const { year, month, day } = zonedParts(date, timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Today's date at the given IANA time zone, as a local-midnight Date suitable
 * for the calendar helpers above (getMondayOfWeek, isSameDay, isPastDay).
 */
export function todayInZone(timeZone?: string): Date {
  return fromDateString(zonedDateString(new Date(), timeZone));
}

/**
 * The hour (0–23) of an Open-Meteo hourly time string such as
 * "2026-12-16T05:00". The string is already wall-clock time at the forecast
 * location, so it is read as written: parsing it with new Date() would read it
 * in the phone's zone and could skip or repeat an hour on the phone's
 * daylight-saving change days.
 */
export function hourOfLocalTime(time: string): number {
  return Number(time.slice(11, 13));
}
