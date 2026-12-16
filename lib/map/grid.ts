/**
 * Grid geometry for the weather map.
 *
 * Open-Meteo is a point API, so the map samples it on a coarse lattice rather
 * than per pixel. Grid points sit on multiples of the step (47.0, 47.1, ...),
 * so panning keeps hitting the same points (and the same cache entries), and
 * the steps nest: every point of the 2° grid is also a point of the 1°, 0.2°
 * and 0.1° grids, so zooming in reuses what is already loaded.
 */

/** Visible map area in degrees. `east` may exceed 180 when the view crosses the antimeridian. */
export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface GridPoint {
  /** Lattice latitude, rounded to 2 decimals. */
  lat: number;
  /** Lattice longitude for drawing, may lie outside [-180, 180) when the view wraps. */
  lon: number;
  /** Longitude normalised to [-180, 180) for requests and cache keys. */
  apiLon: number;
}

export interface GridSelection {
  step: number;
  /** Area the points cover: the viewport expanded by PREFETCH_EXPANSION. */
  bounds: Bounds;
  /** Points ordered from the viewport centre outwards, so the visible area loads first. */
  points: GridPoint[];
  /** True when even the coarsest grid had more points than the budget and the farthest were dropped. */
  truncated: boolean;
}

/** Grid steps in degrees, finest first. Each step divides the coarser ones it is paired with. */
export const GRID_STEPS = [0.1, 0.2, 0.5, 1, 2] as const;

/**
 * Finest grid step per zoom (MapLibre zoom: the world is 512·2^z points wide).
 * On a phone this keeps each cell roughly 70–180 points wide: zoom ≥ 11 (and
 * down to 9) uses 0.1°, low zoom uses 2°.
 */
const ZOOM_STEPS: { minZoom: number; step: number }[] = [
  { minZoom: 9, step: 0.1 },
  { minZoom: 8, step: 0.2 },
  { minZoom: 7, step: 0.5 },
  { minZoom: 6, step: 1 },
  { minZoom: -Infinity, step: 2 },
];

/** The loaded area is the viewport grown by 30% in each dimension (15% per side). */
export const PREFETCH_EXPANSION = 0.3;

/**
 * Most points one view may load. Each point costs one Open-Meteo API call, and
 * the free API allows 600 calls a minute per device. A phone needs about 15–60
 * points per view; larger screens step to a coarser grid instead.
 */
export const MAX_POINTS_PER_VIEW = 150;

const MAX_LAT = 85;

export function stepForZoom(zoom: number): number {
  for (const entry of ZOOM_STEPS) {
    if (zoom >= entry.minZoom) return entry.step;
  }
  return GRID_STEPS[GRID_STEPS.length - 1];
}

/** Rounds to 2 decimals, enough for steps of 0.1° and coarser, and drops float noise (0.30000000000000004). */
export function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Normalises a longitude to [-180, 180). */
export function wrapLon(lon: number): number {
  const wrapped = ((((lon + 180) % 360) + 360) % 360) - 180;
  return roundCoord(wrapped);
}

/** Cache key of a lattice point. */
export function pointKey(lat: number, apiLon: number): string {
  return `${lat.toFixed(2)},${apiLon.toFixed(2)}`;
}

function clampLat(lat: number): number {
  return Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
}

/** Unwraps bounds that cross the antimeridian so that east > west. */
export function normalizeBounds(bounds: Bounds): Bounds {
  let { west, east } = bounds;
  if (east < west) east += 360;
  if (east - west > 360) east = west + 360;
  return {
    west,
    east,
    south: clampLat(Math.min(bounds.south, bounds.north)),
    north: clampLat(Math.max(bounds.south, bounds.north)),
  };
}

/** Grows bounds by `factor` of their width and height, split evenly between both sides. */
export function expandBounds(bounds: Bounds, factor: number = PREFETCH_EXPANSION): Bounds {
  const b = normalizeBounds(bounds);
  const padX = ((b.east - b.west) * factor) / 2;
  const padY = ((b.north - b.south) * factor) / 2;
  return {
    west: b.west - padX,
    east: b.east + padX,
    south: clampLat(b.south - padY),
    north: clampLat(b.north + padY),
  };
}

/** Lattice index range whose cells (point ± step/2) overlap [min, max]. */
function latticeRange(min: number, max: number, step: number): [number, number] {
  return [Math.ceil(min / step - 0.5), Math.floor(max / step + 0.5)];
}

export function countPoints(bounds: Bounds, step: number): number {
  const [x0, x1] = latticeRange(bounds.west, bounds.east, step);
  const [y0, y1] = latticeRange(bounds.south, bounds.north, step);
  return Math.max(0, x1 - x0 + 1) * Math.max(0, y1 - y0 + 1);
}

/** All lattice points whose cells overlap `bounds`, nearest to the centre first. */
export function enumeratePoints(bounds: Bounds, step: number): GridPoint[] {
  const [x0, x1] = latticeRange(bounds.west, bounds.east, step);
  const [y0, y1] = latticeRange(bounds.south, bounds.north, step);
  const centerLon = (bounds.west + bounds.east) / 2;
  const centerLat = (bounds.south + bounds.north) / 2;
  const seen = new Set<string>();
  const points: { point: GridPoint; distance: number }[] = [];

  for (let y = y0; y <= y1; y++) {
    const lat = roundCoord(y * step);
    if (Math.abs(lat) > 90) continue;
    for (let x = x0; x <= x1; x++) {
      const lon = roundCoord(x * step);
      const apiLon = wrapLon(lon);
      const key = pointKey(lat, apiLon);
      // A view wider than the world would otherwise request a point twice
      if (seen.has(key)) continue;
      seen.add(key);
      const dx = (lon - centerLon) * Math.cos((lat * Math.PI) / 180);
      const dy = lat - centerLat;
      points.push({ point: { lat, lon, apiLon }, distance: dx * dx + dy * dy });
    }
  }

  points.sort((a, b) => a.distance - b.distance);
  return points.map((p) => p.point);
}

/**
 * Picks the grid for a view: the zoom's step over the viewport expanded by
 * PREFETCH_EXPANSION, stepping to coarser grids while the point count is over
 * budget. If even the coarsest grid is over budget, keeps the points nearest
 * the centre.
 */
export function selectGrid(viewport: Bounds, zoom: number): GridSelection {
  const bounds = expandBounds(viewport);
  const minStep = stepForZoom(zoom);
  const candidates = GRID_STEPS.filter((s) => s >= minStep);

  for (const step of candidates) {
    if (countPoints(bounds, step) <= MAX_POINTS_PER_VIEW) {
      return { step, bounds, points: enumeratePoints(bounds, step), truncated: false };
    }
  }

  const step = candidates[candidates.length - 1] ?? GRID_STEPS[GRID_STEPS.length - 1];
  const points = enumeratePoints(bounds, step);
  return { step, bounds, points: points.slice(0, MAX_POINTS_PER_VIEW), truncated: true };
}

/** Closed ring of the cell centred on a point, for a GeoJSON Polygon. */
export function cellRing(point: GridPoint, step: number): [number, number][] {
  const half = step / 2;
  const south = Math.max(-90, point.lat - half);
  const north = Math.min(90, point.lat + half);
  const west = point.lon - half;
  const east = point.lon + half;
  return [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
}
