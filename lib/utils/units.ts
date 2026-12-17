import { TemperatureUnit, WindUnit, DistanceUnit } from '../../types';
import { translate } from '../i18n';

// Unit symbols are translations under "units.<key>", so a language can write them its own way

// Temperature
export function convertTemperature(celsius: number, unit: TemperatureUnit): number {
  if (unit === 'F') return Math.round((celsius * 9) / 5 + 32);
  return Math.round(celsius * 10) / 10;
}

export function temperatureLabel(unit: TemperatureUnit): string {
  return translate(unit === 'F' ? 'units.fahrenheit' : 'units.celsius');
}

// Wind speed
export function convertWind(kmh: number, unit: WindUnit): number {
  if (unit === 'ms') return Math.round((kmh / 3.6) * 10) / 10;
  if (unit === 'mph') return Math.round(kmh * 0.621371 * 10) / 10;
  return Math.round(kmh * 10) / 10;
}

export function windLabel(unit: WindUnit): string {
  if (unit === 'ms') return translate('units.ms');
  if (unit === 'mph') return translate('units.mph');
  return translate('units.kmh');
}

// Distance / visibility
export function convertDistance(metres: number, unit: DistanceUnit): number {
  if (unit === 'mi') return Math.round(metres * 0.000621371 * 100) / 100;
  return Math.round((metres / 1000) * 100) / 100; // km
}

export function distanceLabel(unit: DistanceUnit): string {
  return translate(unit === 'mi' ? 'units.mi' : 'units.km');
}

export function formatVisibility(metres: number, unit: DistanceUnit): string {
  if (unit === 'mi') {
    const miles = metres * 0.000621371;
    return miles > 1
      ? `${miles.toFixed(1)} ${translate('units.mi')}`
      : `${Math.round(metres * 3.28084)} ${translate('units.ft')}`;
  }
  if (metres >= 1000) return `${(metres / 1000).toFixed(1)} ${translate('units.km')}`;
  return `${Math.round(metres)} ${translate('units.m')}`;
}
