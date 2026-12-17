import { translate } from '../i18n';

type WmoEntry = { dayIcon: string; nightIcon: string; hasNightText: boolean };

/**
 * Creates an entry whose night icon differs. With `hasNightText`, the night
 * text differs too, under the key "weather.<code>_night".
 */
const e = (dayIcon: string, nightIcon: string, hasNightText: boolean = true): WmoEntry => ({
  dayIcon,
  nightIcon,
  hasNightText,
});

/** Creates an entry where the day and night variants are the same. */
const es = (icon: string): WmoEntry => ({ dayIcon: icon, nightIcon: icon, hasNightText: false });

/**
 * WMO weather code → day/night MaterialCommunityIcons icon name. The
 * descriptions are translations under "weather.<code>" (and "weather.<code>_night").
 */
const WMO_DATA: Record<number, WmoEntry> = {
  0:  e('weather-sunny',         'weather-night'),
  1:  e('weather-sunny',         'weather-night'),
  2:  e('weather-partly-cloudy', 'weather-night-partly-cloudy', false),
  3:  es('weather-cloudy'),
  45: es('weather-fog'),
  48: es('weather-fog'),
  51: es('weather-rainy'),
  53: es('weather-rainy'),
  55: es('weather-rainy'),
  56: es('weather-rainy'),
  57: es('weather-rainy'),
  61: es('weather-pouring'),
  63: es('weather-pouring'),
  65: es('weather-pouring'),
  66: es('weather-pouring'),
  67: es('weather-pouring'),
  71: es('weather-snowy'),
  73: es('weather-snowy'),
  75: es('weather-snowy'),
  77: es('weather-snowy'),
  80: es('weather-rainy'),
  81: es('weather-rainy'),
  82: es('weather-rainy'),
  85: es('weather-snowy'),
  86: es('weather-snowy'),
  95: es('weather-lightning'),
  96: es('weather-lightning'),
  99: es('weather-lightning'),
};

/**
 * Returns the human-readable description (in the chosen language) and
 * MaterialCommunityIcons icon name for a given WMO weather code.
 *
 * @param code    WMO weather code
 * @param isNight Whether to use the night-time variant (default: false)
 */
export function getWmoInfo(
  code: number,
  isNight: boolean = false
): { description: string; icon: string } {
  const entry = WMO_DATA[code];
  if (!entry) {
    return { description: translate('weather.unknown', { code }), icon: 'weather-cloudy' };
  }
  const textKey = isNight && entry.hasNightText ? `weather.${code}_night` : `weather.${code}`;
  return { description: translate(textKey), icon: isNight ? entry.nightIcon : entry.dayIcon };
}
