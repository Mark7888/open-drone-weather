import SunCalc from 'suncalc';
import { zonedParts } from '../utils/time';

export interface SunTimes {
  dawn: Date;
  sunrise: Date;
  goldenHourMorningEnd: Date;
  goldenHourEveningStart: Date;
  sunset: Date;
  dusk: Date;
}

/**
 * Sun times for a calendar date (YYYY-MM-DD) at the location. SunCalc picks
 * the solar day nearest the instant it is given, so it is given noon at the
 * location, not noon on the phone's clock, which can fall on the previous or
 * next day at a location far from the phone.
 */
export function getSunTimesForDate(
  dateStr: string,
  lat: number,
  lon: number,
  timeZone?: string
): SunTimes {
  return pick(SunCalc.getTimes(locationNoon(dateStr, lon, timeZone), lat, lon));
}

/**
 * The instant it is 12:00 on dateStr at the location. Starts from solar noon
 * at the longitude, then, given the time zone, corrects by the difference
 * between 12:00 and the wall-clock time there (this matters near the date
 * line, e.g. Kiribati keeps UTC+14 at longitude −157).
 */
function locationNoon(dateStr: string, lon: number, timeZone?: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const wantedWallClock = Date.UTC(y, m - 1, d, 12);
  const guess = wantedWallClock - (lon / 15) * 3_600_000;
  if (!timeZone) return new Date(guess);
  const p = zonedParts(new Date(guess), timeZone);
  const seenWallClock = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return new Date(guess + (wantedWallClock - seenWallClock));
}

function pick(times: SunCalc.GetTimesResult): SunTimes {
  return {
    dawn: times.dawn,
    sunrise: times.sunrise,
    goldenHourMorningEnd: times.goldenHourEnd,
    goldenHourEveningStart: times.goldenHour,
    sunset: times.sunset,
    dusk: times.dusk,
  };
}
