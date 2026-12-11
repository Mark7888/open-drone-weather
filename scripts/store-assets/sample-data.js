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

function openMeteoResponse() {
  const keys = ['time', 'temperature_2m', 'relative_humidity_2m', 'precipitation_probability', 'precipitation',
    'weather_code', 'cloud_cover', 'visibility', 'wind_speed_10m', 'wind_speed_80m', 'wind_speed_120m',
    'wind_gusts_10m', 'wind_direction_80m'];
  const h = Object.fromEntries(keys.map((k) => [k, []]));
  DAYS.forEach(([w, g, rainFrom, rainTo, cl, temp], d) => {
    const date = new Date(Date.UTC(START.y, START.m - 1, START.d + d));
    const day = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
    for (let hr = 0; hr < 24; hr++) {
      const diurnal = Math.sin(((hr - 9) / 24) * 2 * Math.PI); // calm mornings, windier afternoons
      const wind = Math.max(1, w * (1 + 0.45 * diurnal + Math.sin(hr * 1.7 + d) * 0.12));
      const rain = rainFrom >= 0 && hr >= rainFrom && hr <= rainTo;
      const cloud = Math.min(100, Math.max(0, cl + (rain ? 30 : 0) + Math.round(10 * Math.sin(hr + d))));
      h.time.push(`${day}T${pad(hr)}:00`);
      h.temperature_2m.push(+(temp + 8 * diurnal - (rain ? 3 : 0)).toFixed(1));
      h.relative_humidity_2m.push(Math.round(rain ? 85 : 40 - 15 * diurnal));
      h.precipitation_probability.push(rain ? 70 : Math.round(cloud / 8));
      h.precipitation.push(rain ? 1.2 : 0);
      h.weather_code.push(rain ? (cl > 85 ? 63 : 61) : cloud > 80 ? 3 : cloud > 40 ? 2 : cloud > 15 ? 1 : 0);
      h.cloud_cover.push(cloud);
      h.visibility.push(rain ? 8000 : 40000 + 1000 * (d % 7));
      h.wind_speed_10m.push(+(wind * 0.6).toFixed(1));
      h.wind_speed_80m.push(+wind.toFixed(1));
      h.wind_speed_120m.push(+(wind * 1.12).toFixed(1));
      h.wind_gusts_10m.push(+(wind + g * (1 + 0.3 * diurnal)).toFixed(1));
      h.wind_direction_80m.push(200);
    }
  });
  return { latitude: LOCATION.lat, longitude: LOCATION.lon, timezone: TIMEZONE, hourly: h };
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

module.exports = { LOCATION, TIMEZONE, NOW, openMeteoResponse, appState };
