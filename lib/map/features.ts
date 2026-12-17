/**
 * Turns loaded grid data into the GeoJSON the map draws: a square per grid
 * point, coloured by the weather layer or the drone score and blended into its
 * neighbours at the edges (see blend.ts), plus a point feature carrying the
 * cell's label.
 */
import type { Feature, FeatureCollection, Point, Polygon } from 'geojson';
import type { DroneProfile, HourScore, UnitsSettings } from '../../types';
import { scoreToColor } from '../utils/scoreColors';
import { CELL_BLEND, type LatticeCell, type RGBA, tessellateCells } from './blend';
import { GRID_STEPS, type GridPoint, type GridSelection, roundCoord, wrapLon } from './grid';
import type { GridDay } from './gridLoader';
import {
  formatLayerValue,
  formatScore,
  hexToRgba,
  layerRgba,
  type MapMode,
  scoreGridDay,
  type WeatherLayer,
} from './layers';

export interface CellProperties {
  /** Fill colour, on polygons. */
  c?: string;
  /** Label text, on points. */
  l?: string;
}

/**
 * Opacity of a cell that borrows a coarser grid point's value while its own
 * loads, relative to a loaded one (it has no label either).
 */
const FALLBACK_ALPHA = 0.6;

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
  /** How far cell colours blend into their neighbours, as a fraction of a cell; 0 draws hard edges. */
  blend?: number;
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
  if (mode === 'score' && !drone) return { type: 'FeatureCollection', features: [] };

  const coarserSteps = GRID_STEPS.filter((step) => step > selection.step);
  const cells: LatticeCell[] = [];
  const labels: Feature<Point, CellProperties>[] = [];

  for (const point of selection.points) {
    // Use the point's own data, else (while it loads) the data of a coarser grid point covering it
    let source: Pick<GridPoint, 'lat' | 'apiLon'> = point;
    let day = getDay(point);
    let fallback = false;
    for (let i = 0; !day && i < coarserSteps.length; i++) {
      source = coarserPoint(point, coarserSteps[i]);
      day = getDay(source);
      fallback = true;
    }
    if (!day) continue;

    let color: RGBA;
    let label: string;
    if (mode === 'score') {
      const hourScore = scores.get(day, date, source, drone!, nightFlyingEnabled)[hour];
      if (!hourScore) continue;
      color = hexToRgba(scoreToColor(hourScore.score));
      label = formatScore(hourScore);
    } else {
      const value = day.values[layer.variable][hour];
      if (value === null || value === undefined) continue;
      color = layerRgba(layer, value, dark);
      label = formatLayerValue(layer, value, units);
    }

    cells.push({
      x: Math.round(point.lon / selection.step),
      y: Math.round(point.lat / selection.step),
      color: fallback ? [color[0], color[1], color[2], color[3] * FALLBACK_ALPHA] : color,
    });
    if (!fallback) {
      labels.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [point.lon, point.lat] },
        properties: { l: label },
      });
    }
  }

  const fills: Feature<Polygon, CellProperties>[] = tessellateCells(cells, selection.step, {
    blend: options.blend ?? CELL_BLEND,
    // Cell width on screen: MapLibre's world is 512·2^zoom points wide
    cellPoints: (selection.step * 512 * 2 ** selection.zoom) / 360,
  }).map((piece) => ({
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [piece.ring] },
    properties: { c: piece.color },
  }));

  return { type: 'FeatureCollection', features: [...fills, ...labels] };
}
