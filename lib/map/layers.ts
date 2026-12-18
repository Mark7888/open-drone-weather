/**
 * What the weather map can show: weather layers with conventional
 * meteorological colour scales, and the drone score coloured like the
 * forecast calendar.
 *
 * Colour stops are in the API's units (°C, km/h, %, m) and interpolated
 * linearly. The scales follow the usual conventions of weather maps: blues to
 * greens to yellows to reds for temperature, calm blues to storm purples for
 * wind (roughly on the Beaufort steps), blues for rain, greys for cloud,
 * dry browns to humid blues, and red-to-green for visibility.
 */
import { scoreDay } from '../calc/flightScore';
import { toHourlyWeather } from '../api/openMeteo';
import type { GridDayValues, GridVariable } from '../api/openMeteoGrid';
import { convertTemperature, convertWind, distanceLabel, temperatureLabel, windLabel } from '../utils/units';
import { translate } from '../i18n';
import { ScoreColors } from '../../theme/colors';
import type { DroneProfile, HourScore, UnitsSettings } from '../../types';
import type { RGBA } from './blend';

export type MapMode = 'weather' | 'score';

export type WeatherLayerId =
  | 'temperature'
  | 'wind80'
  | 'gusts'
  | 'wind10'
  | 'wind120'
  | 'rain'
  | 'clouds'
  | 'humidity'
  | 'visibility';

interface ColorStop {
  value: number;
  color: RGBA;
}

type ValueKind = 'temperature' | 'wind' | 'percent' | 'visibility';

export interface WeatherLayer {
  /** Also names the layer: its picker label is the translation "map.layers.<id>". */
  id: WeatherLayerId;
  variable: GridVariable;
  kind: ValueKind;
  stops: ColorStop[];
  /** Stops used on the dark basemap, when they differ. */
  darkStops?: ColorStop[];
}

function rgba(hex: string, alpha = 1): RGBA {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha];
}

const stops = (list: [number, RGBA][]): ColorStop[] =>
  list.map(([value, color]) => ({ value, color }));

const TEMPERATURE = stops([
  [-30, rgba('#5e3c99')],
  [-20, rgba('#3f4fc4')],
  [-10, rgba('#2f7fd8')],
  [0, rgba('#74c0ef')],
  [5, rgba('#66c9a8')],
  [10, rgba('#4cb85c')],
  [15, rgba('#a6cf3d')],
  [20, rgba('#f2dc32')],
  [25, rgba('#f7a531')],
  [30, rgba('#ec5a2b')],
  [35, rgba('#c9252c')],
  [40, rgba('#8c1745')],
]);

// km/h, close to the Beaufort steps; most consumer drones top out around 30–40 km/h
const WIND = stops([
  [0, rgba('#b3e0ee')],
  [5, rgba('#87cde0')],
  [10, rgba('#5ab8ca')],
  [15, rgba('#48b08a')],
  [20, rgba('#62bd4c')],
  [30, rgba('#c6d93a')],
  [40, rgba('#f9c22e')],
  [50, rgba('#f5861f')],
  [60, rgba('#e5432f')],
  [75, rgba('#c2185b')],
  [90, rgba('#7b1fa2')],
  [110, rgba('#4a148c')],
]);

const RAIN = stops([
  [0, rgba('#a0cdf0', 0)],
  [10, rgba('#a0cdf0', 0.3)],
  [25, rgba('#8cc2ee', 0.7)],
  [40, rgba('#5fa5e3')],
  [60, rgba('#3a7fd3')],
  [80, rgba('#2f55b8')],
  [100, rgba('#3b2f8f')],
]);

const CLOUDS_LIGHT = stops([
  [0, rgba('#ffffff', 0)],
  [20, rgba('#cdd3db', 0.45)],
  [50, rgba('#a5adba', 0.7)],
  [80, rgba('#7e8796', 0.85)],
  [100, rgba('#626a7a', 0.95)],
]);

// Lighter greys read as cloud on the dark basemap
const CLOUDS_DARK = stops([
  [0, rgba('#3c424e', 0)],
  [20, rgba('#78808e', 0.45)],
  [50, rgba('#a5adba', 0.7)],
  [80, rgba('#ced4dd', 0.85)],
  [100, rgba('#ecf0f5', 0.95)],
]);

const HUMIDITY = stops([
  [0, rgba('#b8783a')],
  [30, rgba('#e1bf68')],
  [50, rgba('#b5d58a')],
  [65, rgba('#62b9a0')],
  [80, rgba('#3b8fca')],
  [95, rgba('#2c4f9e')],
]);

// Metres; 1 km and 5 km match the score's visibility minimum and "good" thresholds
const VISIBILITY = stops([
  [0, rgba('#6a1b9a')],
  [500, rgba('#ad1457')],
  [1000, rgba('#e53935')],
  [2000, rgba('#f57c00')],
  [5000, rgba('#fbc02d')],
  [10000, rgba('#9ccc65')],
  [20000, rgba('#66bb6a', 0.35)],
]);

export const WEATHER_LAYERS: WeatherLayer[] = [
  { id: 'temperature', variable: 'temperature_2m', kind: 'temperature', stops: TEMPERATURE },
  { id: 'wind10', variable: 'wind_speed_10m', kind: 'wind', stops: WIND },
  { id: 'wind80', variable: 'wind_speed_80m', kind: 'wind', stops: WIND },
  { id: 'wind120', variable: 'wind_speed_120m', kind: 'wind', stops: WIND },
  { id: 'gusts', variable: 'wind_gusts_10m', kind: 'wind', stops: WIND },
  { id: 'rain', variable: 'precipitation_probability', kind: 'percent', stops: RAIN },
  { id: 'clouds', variable: 'cloud_cover', kind: 'percent', stops: CLOUDS_LIGHT, darkStops: CLOUDS_DARK },
  { id: 'humidity', variable: 'relative_humidity_2m', kind: 'percent', stops: HUMIDITY },
  { id: 'visibility', variable: 'visibility', kind: 'visibility', stops: VISIBILITY },
];

/** Opacity of the grid cells over the basemap; the legend uses it too so its colours match the map. */
export function cellOpacity(dark: boolean): number {
  return dark ? 0.6 : 0.55;
}

export function getWeatherLayer(id: WeatherLayerId): WeatherLayer {
  return WEATHER_LAYERS.find((layer) => layer.id === id) ?? WEATHER_LAYERS[0];
}

function layerStops(layer: WeatherLayer, dark: boolean): ColorStop[] {
  return dark && layer.darkStops ? layer.darkStops : layer.stops;
}

function toCss([r, g, b, a]: RGBA): string {
  return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${Math.round(a * 1000) / 1000})`;
}

/** Interpolated colour of `value` on the layer's scale, clamped at both ends. */
export function layerRgba(layer: WeatherLayer, value: number, dark: boolean): RGBA {
  const list = layerStops(layer, dark);
  if (value <= list[0].value) return [...list[0].color];
  for (let i = 1; i < list.length; i++) {
    const hi = list[i];
    if (value <= hi.value) {
      const lo = list[i - 1];
      const t = (value - lo.value) / (hi.value - lo.value);
      return lo.color.map((c, k) => c + (hi.color[k] - c) * t) as RGBA;
    }
  }
  return [...list[list.length - 1].color];
}

/** layerRgba() as a CSS colour. */
export function layerColor(layer: WeatherLayer, value: number, dark: boolean): string {
  return toCss(layerRgba(layer, value, dark));
}

/** Parses '#RRGGBB' into an opaque colour. */
export function hexToRgba(hex: string): RGBA {
  return rgba(hex);
}

function convertVisibility(metres: number, units: UnitsSettings): number {
  return units.distance === 'mi' ? metres * 0.000621371 : metres / 1000;
}

function formatNumber(value: number): string {
  return Math.abs(value) < 1 && value !== 0 ? value.toFixed(1) : String(Math.round(value));
}

/** Cell label: the value in the user's units, without the unit (the legend names it). */
export function formatLayerValue(layer: WeatherLayer, value: number, units: UnitsSettings): string {
  switch (layer.kind) {
    case 'temperature':
      return `${Math.round(convertTemperature(value, units.temperature))}°`;
    case 'wind':
      return String(Math.round(convertWind(value, units.wind)));
    case 'percent':
      return `${Math.round(value)}${translate('units.percent')}`;
    case 'visibility':
      return formatNumber(convertVisibility(value, units));
  }
}

export function layerUnit(layer: WeatherLayer, units: UnitsSettings): string {
  switch (layer.kind) {
    case 'temperature':
      return temperatureLabel(units.temperature);
    case 'wind':
      return windLabel(units.wind);
    case 'percent':
      return translate('units.percent');
    case 'visibility':
      return distanceLabel(units.distance);
  }
}

export interface LegendEntry {
  color: string;
  label: string;
}

/** One legend block per colour stop, labelled in the user's units. */
export function layerLegend(layer: WeatherLayer, units: UnitsSettings, dark: boolean): LegendEntry[] {
  return layerStops(layer, dark).map((stop) => {
    // Show nearly transparent stops faintly instead of not at all
    const [r, g, b, a] = stop.color;
    const color = toCss([r, g, b, Math.max(a, 0.25)]);
    switch (layer.kind) {
      case 'temperature':
        return { color, label: String(Math.round(convertTemperature(stop.value, units.temperature))) };
      case 'wind':
        return { color, label: String(Math.round(convertWind(stop.value, units.wind))) };
      case 'percent':
        return { color, label: String(stop.value) };
      case 'visibility':
        return { color, label: formatNumber(convertVisibility(stop.value, units)) };
    }
  });
}

/** Cell label in Drone Score mode: the 0–100 score, or × when flying is blocked. */
export function formatScore(hourScore: HourScore): string {
  return hourScore.blocked || hourScore.score < 1 ? '×' : String(Math.round(hourScore.score));
}

/** Score bands, named in the chosen language. */
export function scoreLegend(): LegendEntry[] {
  return [
    { color: ScoreColors.excellent, label: translate('score.excellent') },
    { color: ScoreColors.good, label: translate('score.good') },
    { color: ScoreColors.marginal, label: translate('score.marginal') },
    { color: ScoreColors.poor, label: translate('score.poor') },
    { color: ScoreColors.blocked, label: translate('score.blocked') },
  ];
}

/**
 * Scores the 24 hours of one grid point with the forecast's own scoreDay(),
 * so night blocking and every threshold match the Forecast screen. Indexed by
 * local hour; null where the API returned no data for that hour.
 */
export function scoreGridDay(
  values: GridDayValues,
  date: string,
  lat: number,
  lon: number,
  drone: DroneProfile,
  nightFlyingEnabled: boolean
): (HourScore | null)[] {
  const hourly = [];
  for (let hour = 0; hour < 24; hour++) {
    if (values.temperature_2m[hour] === null) continue;
    const time = `${date}T${String(hour).padStart(2, '0')}:00`;
    hourly.push(toHourlyWeather(time, (variable) => values[variable as GridVariable]?.[hour]));
  }
  const byHour: (HourScore | null)[] = new Array(24).fill(null);
  if (hourly.length === 0) return byHour;
  for (const hourScore of scoreDay(date, hourly, drone, lat, lon, nightFlyingEnabled).hourScores) {
    byHour[hourScore.hour] = hourScore;
  }
  return byHour;
}
