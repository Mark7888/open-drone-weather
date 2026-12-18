import { WeatherData, HourlyWeather } from '../../types';
import { resolveLanguage } from '../i18n';
import { useSettingsStore } from '../../store/settingsStore';

const BASE_URL = 'https://api.open-meteo.com/v1/forecast';
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type: string;
  address: {
    city?: string;
    town?: string;
    village?: string;
    country?: string;
    country_code?: string;
  };
}

export interface GeocodingResult {
  id: number;
  name: string;
  country: string;
  country_code: string;
  latitude: number;
  longitude: number;
  admin1?: string;
}

export async function fetchWeather(lat: number, lon: number, locationName: string): Promise<WeatherData> {
  const params = new URLSearchParams({
    latitude: lat.toFixed(6),
    longitude: lon.toFixed(6),
    hourly: [
      'temperature_2m',
      'relative_humidity_2m',
      'precipitation_probability',
      'precipitation',
      'weather_code',
      'cloud_cover',
      'visibility',
      'wind_speed_10m',
      'wind_speed_80m',
      'wind_speed_120m',
      'wind_gusts_10m',
      'wind_direction_80m',
    ].join(','),
    timezone: 'auto',
    forecast_days: '16',
    wind_speed_unit: 'kmh',
    temperature_unit: 'celsius',
  });

  const url = `${BASE_URL}?${params.toString().replace(/%2C/gi, ',')}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Weather API error: ${response.status}`);
  }

  const json = await response.json();
  return parseResponse(json, lat, lon, locationName);
}

/**
 * Builds one hour of weather from Open-Meteo hourly variables, filling gaps
 * with the app's defaults. `read` returns the value of an API variable (e.g.
 * "temperature_2m") for this hour. Shared by the forecast and the map, so a
 * map cell is scored exactly like the forecast.
 */
export function toHourlyWeather(
  time: string,
  read: (variable: string) => number | null | undefined
): HourlyWeather {
  return {
    time,
    temperature: read('temperature_2m') ?? 0,
    humidity: read('relative_humidity_2m') ?? 0,
    precipitationProbability: read('precipitation_probability') ?? 0,
    precipitation: read('precipitation') ?? 0,
    weatherCode: read('weather_code') ?? 0,
    cloudCover: read('cloud_cover') ?? 0,
    visibility: read('visibility') ?? 10000,
    windSpeed10m: read('wind_speed_10m') ?? 0,
    windSpeed80m: read('wind_speed_80m') ?? 0,
    windSpeed120m: read('wind_speed_120m') ?? 0,
    windGust10m: read('wind_gusts_10m') ?? 0,
    windGust80m: read('wind_gusts_10m') ?? 0,  // API no longer provides gusts at 80m; use surface gusts as proxy
    windDirection80m: read('wind_direction_80m') ?? 0,
  };
}

function parseResponse(json: any, lat: number, lon: number, locationName: string): WeatherData {
  const h = json.hourly;
  const times: string[] = h.time;
  const hourly: HourlyWeather[] = times.map((time: string, i: number) =>
    toHourlyWeather(time, (variable) => h[variable]?.[i])
  );

  return {
    location: { lat, lon, name: locationName },
    fetchedAt: Date.now(),
    hourly,
    timezone: typeof json.timezone === 'string' ? json.timezone : undefined,
    utcOffsetSeconds: typeof json.utc_offset_seconds === 'number' ? json.utc_offset_seconds : undefined,
  };
}

export async function searchLocations(query: string): Promise<GeocodingResult[]> {
  if (!query.trim()) return [];
  const params = new URLSearchParams({ q: query.trim(), format: 'json', limit: '10', addressdetails: '1' });
  const response = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
    // Place and country names in the app's language, English where OSM has none
    headers: {
      'Accept-Language': `${resolveLanguage(useSettingsStore.getState().language)},en;q=0.5`,
      'User-Agent': 'OpenDroneWeather',
    },
  });
  if (!response.ok) return [];
  const json: NominatimResult[] = await response.json();
  return json.map((item) => ({
    id: item.place_id,
    name: item.display_name.split(',')[0].trim(),
    country: item.address.country ?? '',
    country_code: item.address.country_code?.toUpperCase() ?? '',
    latitude: parseFloat(item.lat),
    longitude: parseFloat(item.lon),
    admin1: item.address.city ?? item.address.town ?? item.address.village,
  }));
}
