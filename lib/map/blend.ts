/**
 * Soft edges between weather grid cells.
 *
 * Weather changes gradually, so cells should not meet at hard borders. Each
 * cell keeps its own colour in its middle; within CELL_BLEND of a cell width
 * from an edge it fades linearly towards the neighbour's colour, meeting it
 * half-way on the edge. Where four cells meet, all four mix (bilinearly).
 *
 * Only cells with data take part: where the data ends (off-screen, in the
 * prefetched margin, once a view has loaded) the edge stays sharp.
 *
 * A MapLibre fill has one flat colour, so the blend zones are cut into strips,
 * only as many as the colour difference needs to look smooth, and fewer when
 * a view would otherwise draw too many polygons.
 */

/** Straight (not premultiplied) colour: red, green, blue 0–255, alpha 0–1. */
export type RGBA = [number, number, number, number];

export interface LatticeCell {
  /** Lattice column and row: the cell is centred on longitude x·step, latitude y·step. */
  x: number;
  y: number;
  color: RGBA;
}

export interface FillPiece {
  /** Closed ring of [lon, lat] pairs. */
  ring: [number, number][];
  /** CSS rgba() colour. */
  color: string;
}

/** How far each cell's colour runs into its neighbours, as a fraction of a cell. 0 draws hard edges. */
export const CELL_BLEND = 0.1;
/** Most polygons one view draws; blend zones get fewer, wider strips when a view would need more. */
export const MAX_FILL_PIECES = 1500;
/** Largest colour change between neighbouring strips, in 0–255 channel units. */
const STRIP_STEP = 8;
/** Most strips on either side of an edge. */
const MAX_STRIPS = 12;
/** Narrowest strip worth drawing, in screen points: finer steps would not show. */
const MIN_STRIP_POINTS = 3;

export interface TessellateOptions {
  /** How far colours blend into neighbouring cells, as a fraction of a cell; default CELL_BLEND. */
  blend?: number;
  /**
   * On-screen width of a cell in points, which limits how many strips are
   * worth drawing. Cells are taller than wide on screen away from the equator
   * (Web Mercator), which this accounts for.
   */
  cellPoints?: number;
  /** Polygon budget; default MAX_FILL_PIECES. */
  maxPieces?: number;
}

/** Premultiplied colour, every channel 0–255: red·alpha, green·alpha, blue·alpha, 255·alpha. */
type Premultiplied = [number, number, number, number];

function premultiply([r, g, b, a]: RGBA): Premultiplied {
  const alpha = Math.max(0, Math.min(1, a));
  return [r * alpha, g * alpha, b * alpha, 255 * alpha];
}

/** Largest channel difference; 0 when either cell has no data, as such cells do not blend. */
function difference(p: Premultiplied | undefined, q: Premultiplied | undefined): number {
  if (!p || !q) return 0;
  return Math.max(
    Math.abs(p[0] - q[0]),
    Math.abs(p[1] - q[1]),
    Math.abs(p[2] - q[2]),
    Math.abs(p[3] - q[3])
  );
}

function toCss([r, g, b, a]: Premultiplied): string {
  const alpha = a / 255;
  const channel = (c: number) => Math.max(0, Math.min(255, Math.round(c / alpha)));
  return `rgba(${channel(r)},${channel(g)},${channel(b)},${Math.round(alpha * 1000) / 1000})`;
}

/** Rounds to 6 decimals (about 0.1 m), so shared edges match exactly and the GeoJSON stays short. */
function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/**
 * One column (or row) range within a cell, in cell units from -0.5 to 0.5,
 * with the neighbour it blends towards (dir) and that neighbour's weight (t).
 */
interface Span {
  from: number;
  to: number;
  dir: -1 | 0 | 1;
  t: number;
}

/** Splits a cell's width into the low-side blend strips, the flat middle and the high-side strips. */
function spans(low: number, high: number, blend: number): Span[] {
  const lowWidth = low > 0 ? blend : 0;
  const highWidth = high > 0 ? blend : 0;
  const list: Span[] = [];
  for (let k = 0; k < low; k++) {
    list.push({
      from: -0.5 + (k * lowWidth) / low,
      to: -0.5 + ((k + 1) * lowWidth) / low,
      dir: -1,
      // The neighbour's weight falls from ½ on the edge to 0 where the flat middle starts
      t: (1 - (k + 0.5) / low) / 2,
    });
  }
  if (1 - lowWidth - highWidth > 1e-9) {
    list.push({ from: -0.5 + lowWidth, to: 0.5 - highWidth, dir: 0, t: 0 });
  }
  for (let k = 0; k < high; k++) {
    list.push({
      from: 0.5 - highWidth + (k * highWidth) / high,
      to: 0.5 - highWidth + ((k + 1) * highWidth) / high,
      dir: 1,
      t: (k + 0.5) / high / 2,
    });
  }
  return list;
}

/**
 * Cuts lattice cells into flat-coloured pieces whose colours blend across the
 * edges between cells. A cell can be transparent (like "no rain"): its
 * neighbours then fade into it.
 */
export function tessellateCells(cells: LatticeCell[], step: number, options: TessellateOptions = {}): FillPiece[] {
  const b = Math.max(0, Math.min(0.5, options.blend ?? CELL_BLEND));
  const maxPieces = options.maxPieces ?? MAX_FILL_PIECES;
  const key = (x: number, y: number) => `${x},${y}`;
  const colors = new Map<string, Premultiplied>();
  for (const cell of cells) colors.set(key(cell.x, cell.y), premultiply(cell.color));
  const at = (x: number, y: number) => colors.get(key(x, y));

  // Colour difference across the edge east of (x, y) and north of (x, y). The rows (or columns) on
  // either side count too, because they mix in at the corners. Both cells sharing an edge get the
  // same value, so their strips meet symmetrically.
  const eastEdge = (x: number, y: number) =>
    Math.max(
      difference(at(x, y - 1), at(x + 1, y - 1)),
      difference(at(x, y), at(x + 1, y)),
      difference(at(x, y + 1), at(x + 1, y + 1))
    );
  const northEdge = (x: number, y: number) =>
    Math.max(
      difference(at(x - 1, y), at(x - 1, y + 1)),
      difference(at(x, y), at(x, y + 1)),
      difference(at(x + 1, y), at(x + 1, y + 1))
    );
  // Strips that fit on screen in a blend zone: zones along east and west edges are b·cellPoints
  // wide; zones along north and south edges are taller by Web Mercator's stretch at that latitude
  const cellPoints = options.cellPoints ?? Infinity;
  const eastWestFit = Math.floor((b * cellPoints) / MIN_STRIP_POINTS);
  const northSouthFit = (lat: number) =>
    Math.floor((b * cellPoints) / Math.cos((lat * Math.PI) / 180) / MIN_STRIP_POINTS);

  const edges = [...new Map(cells.map((c) => [key(c.x, c.y), c])).values()].map(({ x, y }) => ({
    x,
    y,
    west: eastEdge(x - 1, y),
    east: eastEdge(x, y),
    south: northEdge(x, y - 1),
    north: northEdge(x, y),
    southFit: northSouthFit((y - 0.5) * step),
    northFit: northSouthFit((y + 0.5) * step),
  }));

  // A full blend zone (both sides of an edge) holds 2·n strips, so each changes the colour by difference / 2n
  const strips = (diff: number, fit: number, max: number) =>
    b === 0 || diff <= STRIP_STEP
      ? 0
      : Math.max(1, Math.min(max, fit, Math.ceil(diff / (2 * STRIP_STEP))));
  const count = (max: number) =>
    edges.reduce(
      (sum, e) =>
        sum +
        (strips(e.west, eastWestFit, max) + 1 + strips(e.east, eastWestFit, max)) *
          (strips(e.south, e.southFit, max) + 1 + strips(e.north, e.northFit, max)),
      0
    );
  let maxStrips = MAX_STRIPS;
  while (maxStrips > 1 && count(maxStrips) > maxPieces) maxStrips--;

  const pieces: FillPiece[] = [];
  for (const e of edges) {
    const { x, y } = e;
    const columns = spans(strips(e.west, eastWestFit, maxStrips), strips(e.east, eastWestFit, maxStrips), b);
    const rows = spans(strips(e.south, e.southFit, maxStrips), strips(e.north, e.northFit, maxStrips), b);
    for (const row of rows) {
      const south = Math.max(-90, round6((y + row.from) * step));
      const north = Math.min(90, round6((y + row.to) * step));
      if (north <= south) continue;
      for (const column of columns) {
        const u = column.t;
        const v = row.t;
        // Bilinear weights of this cell and the neighbours it blends with, over those that have data
        const parts: [Premultiplied | undefined, number][] = [
          [at(x, y), (1 - u) * (1 - v)],
          [at(x + column.dir, y), u * (1 - v)],
          [at(x, y + row.dir), (1 - u) * v],
          [at(x + column.dir, y + row.dir), u * v],
        ];
        let total = 0;
        const color: Premultiplied = [0, 0, 0, 0];
        for (const [part, weight] of parts) {
          if (!part || weight <= 0) continue;
          total += weight;
          for (let i = 0; i < 4; i++) color[i] += weight * part[i];
        }
        for (let i = 0; i < 4; i++) color[i] /= total;
        // Nothing to draw where transparent cells meet
        if (color[3] < 0.5) continue;
        const west = round6((x + column.from) * step);
        const east = round6((x + column.to) * step);
        pieces.push({
          ring: [
            [west, south],
            [east, south],
            [east, north],
            [west, north],
            [west, south],
          ],
          color: toCss(color),
        });
      }
    }
  }
  return pieces;
}
