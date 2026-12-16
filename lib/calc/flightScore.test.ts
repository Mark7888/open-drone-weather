// Run with: npm test
//
// The phone is put in Budapest's time zone so that every forecast location
// below is in another zone: night blocking must follow the location's clock.
/// <reference types="node" />
process.env.TZ = 'Europe/Budapest';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreDay, getBestDay } from './flightScore';
import { getSunTimesForDate } from './sunCalc';
import { formatTime, hourFraction, hourOfLocalTime, zonedDateString, zonedHour } from '../utils/time';
import { DroneProfile, HourlyWeather } from '../../types';

const drone: DroneProfile = {
  id: 'test',
  name: 'Test drone',
  isPreset: false,
  maxWindSpeed10m: 30,
  maxWindSpeed80m: 38,
  maxWindSpeed120m: 38,
  maxGustSpeed: 42,
  minTemperature: -10,
  maxTemperature: 40,
  maxHumidity: 85,
  optimalTempMin: 5,
  optimalTempMax: 30,
};

// 24 calm, flyable hours, as Open-Meteo returns them with timezone=auto:
// wall-clock times at the location, with no offset.
function calmDay(dateStr: string): HourlyWeather[] {
  return Array.from({ length: 24 }, (_, h) => ({
    time: `${dateStr}T${String(h).padStart(2, '0')}:00`,
    temperature: 18,
    humidity: 50,
    precipitationProbability: 0,
    precipitation: 0,
    weatherCode: 0,
    cloudCover: 0,
    visibility: 20000,
    windSpeed10m: 5,
    windSpeed80m: 8,
    windSpeed120m: 10,
    windGust10m: 10,
    windGust80m: 10,
    windDirection80m: 180,
  }));
}

function blockedHours(dateStr: string, lat: number, lon: number, timeZone?: string): number[] {
  const summary = scoreDay(dateStr, calmDay(dateStr), drone, lat, lon, false, timeZone);
  return summary.hourScores.filter((h) => h.blocked).map((h) => h.hour);
}

const NEW_YORK = { lat: 40.7128, lon: -74.006, tz: 'America/New_York' };

test('night hours follow the location clock, not the phone (New York from Budapest)', () => {
  // 15 June 2026 in New York: civil dawn ≈ 04:52, civil dusk ≈ 21:03 (EDT).
  // In Budapest (CEST) those are ≈ 10:52 and 03:03 the next day, which is
  // what the old code compared against.
  const blocked = blockedHours('2026-06-15', NEW_YORK.lat, NEW_YORK.lon, NEW_YORK.tz);
  assert.deepEqual(blocked, [0, 1, 2, 3, 22, 23]);
});

test('sun times are labelled and placed in location time on the day screen', () => {
  const summary = scoreDay('2026-06-15', calmDay('2026-06-15'), drone, NEW_YORK.lat, NEW_YORK.lon, false, NEW_YORK.tz);
  assert.equal(summary.timeZone, NEW_YORK.tz);
  assert.match(formatTime(summary.sunrise, summary.timeZone), /^05:2\d$/);
  assert.match(formatTime(summary.sunset, summary.timeZone), /^20:3\d$/);
  const fraction = hourFraction(summary.sunrise, summary.timeZone);
  assert.ok(fraction > 5 / 24 && fraction < 6 / 24, `sunrise fraction ${fraction}`);
});

test('the best window and best day use location sunrise and sunset', () => {
  const summary = scoreDay('2026-06-15', calmDay('2026-06-15'), drone, NEW_YORK.lat, NEW_YORK.lon, true, NEW_YORK.tz);
  // Every hour is flyable, so the window spans sunrise to sunset hours.
  assert.equal(summary.bestWindowStart, 5);
  assert.equal(summary.bestWindowEnd, 20);
  assert.equal(getBestDay([summary])?.date, '2026-06-15');
});

test('sun times are for the requested day far east of the phone (Auckland)', () => {
  const tz = 'Pacific/Auckland';
  const sun = getSunTimesForDate('2026-06-15', -36.8485, 174.7633, tz);
  assert.equal(zonedDateString(sun.sunrise, tz), '2026-06-15');
  assert.equal(zonedDateString(sun.sunset, tz), '2026-06-15');
  // Mid-winter in Auckland: civil dawn ≈ 07:04, civil dusk ≈ 17:41 (NZST).
  assert.deepEqual(
    blockedHours('2026-06-15', -36.8485, 174.7633, tz),
    [0, 1, 2, 3, 4, 5, 6, 18, 19, 20, 21, 22, 23]
  );
});

test('sun times are for the requested day across the date line (Kiritimati, UTC+14 at lon −157)', () => {
  const tz = 'Pacific/Kiritimati';
  const sun = getSunTimesForDate('2026-06-15', 1.8721, -157.4278, tz);
  assert.equal(zonedDateString(sun.sunrise, tz), '2026-06-15');
  assert.equal(zonedDateString(sun.sunset, tz), '2026-06-15');
});

test('hourly hours are read as written, also on the phone’s daylight-saving day', () => {
  // 02:00 does not exist in Budapest on 29 March 2026; new Date() would read it as 03:00.
  assert.equal(hourOfLocalTime('2026-03-29T02:00'), 2);
  const summary = scoreDay('2026-03-29', calmDay('2026-03-29'), drone, NEW_YORK.lat, NEW_YORK.lon, true, NEW_YORK.tz);
  assert.deepEqual(summary.hourScores.map((h) => h.hour), Array.from({ length: 24 }, (_, h) => h));
});

test('without a known time zone the phone’s zone is used, as before', () => {
  const instant = new Date('2026-06-15T10:30:00Z'); // 12:30 in Budapest
  assert.equal(zonedHour(instant), 12);
  assert.equal(zonedHour(instant, 'Not/AZone'), 12);
  assert.equal(zonedHour(instant, 'America/New_York'), 6);
});
