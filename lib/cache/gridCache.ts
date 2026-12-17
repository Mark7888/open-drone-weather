import { File, Paths } from 'expo-file-system';
import type { GridDay, GridStorage } from '../map/gridLoader';
import { addDaysToDateString } from '../utils/time';

// One file per time zone and date. The "weather_" prefix makes "Clear weather
// cache" in Settings (clearAllCache) remove these files too.
const PREFIX = 'weather_grid_';
const FORMAT_VERSION = 1;

interface GridCacheFile {
  v: number;
  timezone: string;
  date: string;
  points: Record<string, GridDay>;
}

function fileName(timezone: string, date: string): string {
  return `${PREFIX}${date}_${timezone.replace(/[^A-Za-z0-9]+/g, '_')}.json`;
}

function cacheFile(timezone: string, date: string): File {
  return new File(Paths.cache, fileName(timezone, date));
}

/** Deletes grid files of dates before `today` (YYYY-MM-DD). */
function pruneOldFiles(today: string): void {
  try {
    for (const item of Paths.cache.list()) {
      if (!(item instanceof File) || !item.name.startsWith(PREFIX)) continue;
      const date = item.name.slice(PREFIX.length, PREFIX.length + 10);
      if (date < today) item.delete();
    }
  } catch {
    // Pruning is housekeeping only
  }
}

export const gridStorage: GridStorage = {
  async load(timezone, date) {
    try {
      const file = cacheFile(timezone, date);
      if (!file.exists) return null;
      const parsed = JSON.parse(await file.text()) as GridCacheFile;
      if (parsed.v !== FORMAT_VERSION || parsed.timezone !== timezone || parsed.date !== date) {
        return null;
      }
      return parsed.points;
    } catch {
      return null;
    }
  },

  save(timezone, date, entries) {
    const contents: GridCacheFile = { v: FORMAT_VERSION, timezone, date, points: entries };
    try {
      cacheFile(timezone, date)
        .write(JSON.stringify(contents))
        .catch((e) => console.warn('Failed to write map grid cache', e));
    } catch (e) {
      console.warn('Failed to write map grid cache', e);
    }
    // A day of margin: in time zones behind UTC, the local date can still be UTC's yesterday
    pruneOldFiles(addDaysToDateString(new Date().toISOString().slice(0, 10), -1));
  },
};
