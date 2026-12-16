/**
 * Turns loaded grid data into the GeoJSON the map draws: one square per grid
 * point, coloured by the weather layer or the drone score, plus a point
 * feature carrying the cell's label.
 */
import type { Feature, FeatureCollection, Point, Polygon } from 'geojson';
import type { DroneProfile, HourScore, UnitsSettings } from '../../types';
import { scoreToColor } from '../utils/scoreColors';
import { cellRing, GRID_STEPS, type GridPoint, type GridSelection, roundCoord, wrapLon } from './grid';
import type { GridDay } from './gridLoader';
import {
  formatLayerValue,
  formatScore,
  layerColor,
  type MapMode,
  scoreGridDay,
  type WeatherLayer,
} from './layers';

export interface CellProperties {
  /** Fill colour. */
  c: string;
  /** Label text. */
  l: string;
  /** 1 when the cell borrows a coarser grid point's value while its own loads (drawn without a label). */
  f: 0 | 1;
}

export type GridFeatureCollection = FeatureCollection<Polygon | Point, CellProperties>;

export type GridDayLookup = (point: Pick<GridPoint, 'lat' | 'apiLon'>) => GridDay | undefined;

/**
 * Hour scores per loaded grid day. Keyed by the GridDay object, so a refetched
 * day is scored afresh and dropped days are garbage collected.
 */
export class ScoreCache {
  private entries = new WeakMap<
    GridDay,
    { drone: DroneProfile; nightFlyingEnabled: boolean; scores: (HourScore | null)[] }
  >();

  get(
    day: GridDay,
    date: string,
    point: Pick<GridPoint, 'lat' | 'apiLon'>,
    drone: DroneProfile,
    nightFlyingEnabled: boolean
  ): (HourScore | null)[] {
    const cached = this.entries.get(day);
    if (cached && cached.drone === drone && cached.nightFlyingEnabled === nightFlyingEnabled) {
      return cached.scores;
    }
    const scores = scoreGridDay(day.values, date, point.lat, point.apiLon, drone, nightFlyingEnabled);
    this.entries.set(day, { drone, nightFlyingEnabled, scores });
    return scores;
  }
}

export interface BuildGridFeaturesOptions {
  selection: GridSelection;
  getDay: GridDayLookup;
  date: string;
  hour: number;
  mode: MapMode;
  layer: WeatherLayer;
  dark: boolean;
  units: UnitsSettings;
  /** Needed in 'score' mode; without it no cells are drawn. */
  drone: DroneProfile | undefined;
  nightFlyingEnabled: boolean;
  scores: ScoreCache;
}

/** The point of a coarser grid that covers `point`, e.g. 47.3 → 47.2, 47.5, 47, 48 for steps 0.2, 0.5, 1, 2. */
function coarserPoint(point: GridPoint, step: number): Pick<GridPoint, 'lat' | 'apiLon'> {
  return {
    lat: roundCoord(Math.round(point.lat / step) * step),
    apiLon: wrapLon(Math.round(point.lon / step) * step),
  };
}

export function buildGridFeatures(options: BuildGridFeaturesOptions): GridFeatureCollection {
  const { selection, getDay, date, hour, mode, layer, dark, units, drone, nightFlyingEnabled, scores } =
    options;
  const features: Feature<Polygon | Point, CellProperties>[] = [];
  if (mode === 'score' && !drone) return { type: 'FeatureCollection', features };

  const coarserSteps = GRID_STEPS.filter((step) => step > selection.step);

  for (const point of selection.points) {
    // Use the point's own data, else (while it loads) the data of a coarser grid point covering it
    let source: Pick<GridPoint, 'lat' | 'apiLon'> = point;
    let day = getDay(point);
    let fallback: 0 | 1 = 0;
    for (let i = 0; !day && i < coarserSteps.length; i++) {
      source = coarserPoint(point, coarserSteps[i]);
      day = getDay(source);
      fallback = 1;
    }
    if (!day) continue;

    let color: string;
    let label: string;
    if (mode === 'score') {
      const hourScore = scores.get(day, date, source, drone!, nightFlyingEnabled)[hour];
      if (!hourScore) continue;
      color = scoreToColor(hourScore.score);
      label = formatScore(hourScore);
    } else {
      const value = day.values[layer.variable][hour];
      if (value === null || value === undefined) continue;
      color = layerColor(layer, value, dark);
      label = formatLayerValue(layer, value, units);
    }

    const properties: CellProperties = { c: color, l: label, f: fallback };
    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [cellRing(point, selection.step)] },
      properties,
    });
    if (!fallback) {
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [point.lon, point.lat] },
        properties,
      });
    }
  }

  return { type: 'FeatureCollection', features };
}
