// Sample data for the store screenshots: a made-up but plausible 16-day
// forecast for Alabama Hills (Lone Pine, California), starting Monday 11 May
// 2026, plus the app state (saved place, drone profiles, settings) the
// screenshots show.

const LOCATION = {
  id: 'geo-alabama-hills',
  customName: null,
  placeName: 'Alabama Hills, Lone Pine',
  countryCode: 'US',
  lat: 36.6077,
  lon: -118.1265,
  isGPS: false,
};
const TIMEZONE = 'America/Los_Angeles';
const START = { y: 2026, m: 5, d: 11 }; // a Monday, so the calendar's first row is full
const NOW = '2026-05-11T10:40:00-07:00';

// One row per day: [wind at 80 m (km/h), extra gust, rain from hour, rain to hour, cloud %, mean temp °C]
const DAYS = [
  [10, 10, -1, -1, 20, 21], [7, 8, -1, -1, 10, 23], [15, 13, 15, 19, 70, 20], [27, 20, -1, -1, 40, 19],
  [41, 30, -1, -1, 60, 17], [14, 12, 4, 9, 85, 16], [8, 8, -1, -1, 5, 22],
  [5, 7, -1, -1, 0, 24], [12, 10, -1, -1, 30, 25], [20, 17, 13, 18, 80, 22], [48, 34, 0, 23, 100, 17],
  [31, 24, 5, 11, 90, 16], [17, 14, -1, -1, 50, 20], [10, 10, -1, -1, 15, 22],
  [8, 10, -1, -1, 25, 23], [24, 17, 16, 20, 60, 21],
];

function pad(n) { return String(n).padStart(2, '0'); }

// One hour of weather on day `d` (0 = START). `site` shifts it for map grid
// points away from the forecast location (see siteAt); the location itself
// gets the plain values.
function hourValues(d, hr, site = { lift: 0, cloud: 0, wet: 0 }) {
  const [w, g, rainFrom, rainTo, cl, temp] = DAYS[Math.min(Math.max(d, 0), DAYS.length - 1)];
  const diurnal = Math.sin(((hr - 9) / 24) * 2 * Math.PI); // calm mornings, windier afternoons
  const wind = Math.max(1, w * (1 + 0.45 * diurnal + Math.sin(hr * 1.7 + d) * 0.12) * (1 + 0.55 * site.lift));
  const rain = (rainFrom >= 0 && hr >= rainFrom && hr <= rainTo) || site.wet > 0.5;
  const cloud = Math.min(100, Math.max(0, cl + site.cloud + (rain ? 30 : 0) + Math.round(10 * Math.sin(hr + d))));
  return {
    temperature_2m: +(temp + 8 * diurnal - (rain ? 3 : 0) - 6.5 * site.lift).toFixed(1),
    relative_humidity_2m: Math.min(100, Math.round(rain ? 85 : 40 - 15 * diurnal + 12 * site.lift)),
    precipitation_probability: rain ? 70 : Math.min(100, Math.round(cloud / 8 + 60 * site.wet)),
    precipitation: rain ? 1.2 : 0,
    weather_code: rain ? (cl > 85 ? 63 : 61) : cloud > 80 ? 3 : cloud > 40 ? 2 : cloud > 15 ? 1 : 0,
    cloud_cover: cloud,
    visibility: rain ? 8000 : Math.round((40000 + 1000 * (d % 7)) * (1 - 0.15 * site.lift)),
    wind_speed_10m: +(wind * 0.6).toFixed(1),
    wind_speed_80m: +wind.toFixed(1),
    wind_speed_120m: +(wind * 1.12).toFixed(1),
    wind_gusts_10m: +(wind + g * (1 + 0.3 * diurnal)).toFixed(1),
    wind_direction_80m: 200,
  };
}

function dateOf(d) {
  const date = new Date(Date.UTC(START.y, START.m - 1, START.d + d));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function hourlyResponse(days, site, keys) {
  const h = Object.fromEntries(['time', ...keys].map((k) => [k, []]));
  for (const d of days) {
    for (let hr = 0; hr < 24; hr++) {
      const v = hourValues(d, hr, site);
      h.time.push(`${dateOf(d)}T${pad(hr)}:00`);
      for (const k of keys) h[k].push(v[k]);
    }
  }
  return h;
}

function openMeteoResponse() {
  const keys = ['temperature_2m', 'relative_humidity_2m', 'precipitation_probability', 'precipitation',
    'weather_code', 'cloud_cover', 'visibility', 'wind_speed_10m', 'wind_speed_80m', 'wind_speed_120m',
    'wind_gusts_10m', 'wind_direction_80m'];
  const days = DAYS.map((_, d) => d);
  return { latitude: LOCATION.lat, longitude: LOCATION.lon, timezone: TIMEZONE, utc_offset_seconds: -7 * 3600, hourly: hourlyResponse(days, undefined, keys) };
}

// How a map point differs from the forecast location, from a rough picture of
// the land around it: the Sierra Nevada to the west (crest near Mount
// Whitney), the Owens Valley floor, and the Inyo Mountains to the east.
// `lift` is height above the valley floor in km (colder, windier), `cloud`
// extra cloud over the peaks, `wet` a shower over the high Sierra.
function siteAt(lat, lon) {
  const crest = -118.30 - 0.32 * (lat - 36.6) + 0.03 * Math.sin(lat * 23);
  const x = lon - crest;
  const sierra = x < 0 ? 3.0 * Math.exp(-((x / 0.55) ** 2)) : 3.1 * Math.exp(-((x / 0.11) ** 2));
  const inyo = 1.9 * Math.exp(-(((lon + 117.87 + 0.2 * (lat - 36.6)) / 0.09) ** 2));
  const lift = Math.max(0, sierra + inyo + 0.12 * Math.sin(lat * 31 + lon * 17));
  return {
    lift,
    cloud: Math.round(Math.min(45, 15 * sierra)),
    wet: Math.max(0, sierra - 1.2) * Math.exp(-(((lat - 36.75) / 0.25) ** 2)),
  };
}

const GRID_KEYS = ['temperature_2m', 'relative_humidity_2m', 'precipitation_probability', 'weather_code',
  'cloud_cover', 'visibility', 'wind_speed_10m', 'wind_speed_80m', 'wind_speed_120m', 'wind_gusts_10m'];

// Answers a weather-map grid request (several comma-separated coordinates).
function gridResponse(url) {
  const q = new URL(url).searchParams;
  const lats = q.get('latitude').split(',').map(Number);
  const lons = q.get('longitude').split(',').map(Number);
  const startMs = Date.UTC(START.y, START.m - 1, START.d);
  const dayIndex = (s) => Math.round((Date.parse(`${s}T00:00:00Z`) - startMs) / 86400000);
  const days = [];
  for (let d = dayIndex(q.get('start_date')); d <= dayIndex(q.get('end_date')); d++) days.push(d);
  const locations = lats.map((lat, i) => ({
    latitude: lat, longitude: lons[i], timezone: TIMEZONE, utc_offset_seconds: -7 * 3600,
    hourly: hourlyResponse(days, siteAt(lat, lons[i]), GRID_KEYS),
  }));
  return locations.length === 1 ? locations[0] : locations;
}

// The app's persisted state, keyed like its zustand stores.
function appState(theme) {
  const wrap = (state) => JSON.stringify({ state, version: 0 });
  return {
    'opendroneweather-settings': wrap({
      units: { temperature: 'C', wind: 'kmh', distance: 'km' },
      themeOverride: theme,
      goldenHourEnabled: true,
      nightFlyingEnabled: false,
      hideDronePresets: false,
    }),
    'opendroneweather-locations': wrap({ saved: [LOCATION], active: LOCATION }),
    'opendroneweather-drones': wrap({
      activeDroneId: 'dji-mini-4-pro',
      profiles: [{
        id: 'custom-my-mini', name: 'My Mini 4 Pro', isPreset: false,
        maxWindSpeed10m: 28, maxWindSpeed80m: 34, maxWindSpeed120m: 34, maxGustSpeed: 40,
        minTemperature: -5, maxTemperature: 38, maxHumidity: 85, optimalTempMin: 10, optimalTempMax: 28,
      }],
    }),
  };
}

module.exports = { LOCATION, TIMEZONE, NOW, openMeteoResponse, gridResponse, appState };
