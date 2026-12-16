/**
 * Soft edges between weather grid cells.
 *
 * Weather changes gradually, so cells should not meet at hard borders. Each
 * cell keeps its own colour in its middle; within CELL_BLEND of a cell width
 * from an edge it fades linearly towards the neighbour's colour, meeting it
 * half-way on the edge. Where four cells meet, all four mix (bilinearly). At
 * one half, the most there is, the middles shrink to the cell centres and the
 * colour changes smoothly from each centre to the next.
 *
 * Only cells with data take part: where the data ends (off-screen, in the
 * prefetched margin, once a view has loaded) the edge stays sharp.
 *
 * A MapLibre fill has one flat colour, so the blend zones are cut into bands
 * of nearly the same colour, only as many as the colour difference needs to
 * look smooth, and fewer when a view would otherwise draw too many polygons.
 * Where the colour changes in one direction (between two cells, or around a
 * cell that differs from its three neighbours) the bands follow the colour's
 * curves, traced on a fine triangle grid. Where it changes in two directions
 * at once the zone is split until each part changes in one.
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

/**
 * How far each cell's colour runs into its neighbours, as a fraction of a
 * cell: from 0 (hard edges) to ½ (a smooth blend from each cell centre to the
 * next).
 */
export const CELL_BLEND = 0.5;
/** Most polygons one view draws; the colour steps between bands get coarser when a view would need more. */
export const MAX_FILL_PIECES = 1500;
/** Largest colour change between neighbouring bands, in 0–255 channel units. */
const STRIP_STEP = 8;
/** Narrowest band worth drawing, in screen points: finer steps would not show. */
const MIN_STRIP_POINTS = 3;
/** Finest triangle grid (per side) that traces curved bands. */
const MAX_GRID = 8;
/** Most times a zone whose colour changes in two directions is halved. */
const MAX_DEPTH = 10;

export interface TessellateOptions {
  /** How far colours blend into neighbouring cells, as a fraction of a cell; default CELL_BLEND. */
  blend?: number;
  /**
   * On-screen width of a cell in points, which limits how many bands are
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

/** Largest channel difference. */
function difference(p: Premultiplied, q: Premultiplied): number {
  return Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2]), Math.abs(p[3] - q[3]));
}

function minus(p: Premultiplied, q: Premultiplied): Premultiplied {
  return [p[0] - q[0], p[1] - q[1], p[2] - q[2], p[3] - q[3]];
}

function dot(p: Premultiplied, q: Premultiplied): number {
  return p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3];
}

/** Orders colours, so that zones sharing the same two colours cut their bands alike. */
function compare(p: Premultiplied, q: Premultiplied): number {
  for (let i = 0; i < 4; i++) if (p[i] !== q[i]) return p[i] - q[i];
  return 0;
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

/** Below this alpha (of 255) a piece would not show. */
const INVISIBLE = 0.5;

/**
 * A lattice rectangle in which colours blend: either the zone along the edge
 * between two cells, or the zone around the point where four cells meet. The
 * colour inside is the bilinear blend of the corner colours, over the corners
 * that have data. A corner without data (a cell that has not loaded) does not
 * take part, and its quarter of the zone is not drawn.
 */
interface Zone {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Colours at (x0, y0), (x1, y0), (x0, y1) and (x1, y1). */
  corners: (Premultiplied | undefined)[];
}

/** The colour at (p, q), in zone units from (0, 0) at (x0, y0) to (1, 1) at (x1, y1). */
function colorAt(zone: Zone, p: number, q: number): Premultiplied {
  const weights = [(1 - p) * (1 - q), p * (1 - q), (1 - p) * q, p * q];
  const color: Premultiplied = [0, 0, 0, 0];
  let total = 0;
  for (let k = 0; k < 4; k++) {
    const corner = zone.corners[k];
    if (!corner || weights[k] <= 0) continue;
    total += weights[k];
    for (let i = 0; i < 4; i++) color[i] += weights[k] * corner[i];
  }
  if (total > 0) for (let i = 0; i < 4; i++) color[i] /= total;
  return color;
}

type Box = [p0: number, p1: number, q0: number, q1: number];

/** The parts of a zone to draw: the quarters whose corner has data, joined into rectangles where they can be. */
function drawnParts(present: boolean[]): Box[] {
  if (present.every(Boolean)) return [[0, 1, 0, 1]];
  const quarters: Box[] = [
    [0, 0.5, 0, 0.5],
    [0.5, 1, 0, 0.5],
    [0, 0.5, 0.5, 1],
    [0.5, 1, 0.5, 1],
  ];
  const halves: [number, number, Box][] = [
    [0, 1, [0, 1, 0, 0.5]],
    [2, 3, [0, 1, 0.5, 1]],
    [0, 2, [0, 0.5, 0, 1]],
    [1, 3, [0.5, 1, 0, 1]],
  ];
  const parts: Box[] = [];
  const used = [false, false, false, false];
  for (const [i, j, half] of halves) {
    if (present[i] && present[j] && !used[i] && !used[j]) {
      parts.push(half);
      used[i] = used[j] = true;
    }
  }
  for (let k = 0; k < 4; k++) if (present[k] && !used[k]) parts.push(quarters[k]);
  return parts;
}

/** A point of a triangle grid (in zone units), or where a band edge crosses one of the grid's edges. */
interface GridPoint {
  /** Identifies the point, so that pieces sharing it can be joined: grid points first, then crossings. */
  key: number;
  /** Grid points are numbered from 0; crossings are -1. */
  id: number;
  p: number;
  q: number;
  /** Position along the colour line, from 0 at its first colour to 1 at its second. */
  s: number;
  /** For a crossing: the ends of the grid edge it lies on. */
  ends?: [GridPoint, GridPoint];
}

function signedArea(ring: GridPoint[]): number {
  let sum = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    sum += a.p * b.q - b.p * a.q;
  });
  return sum / 2;
}

/** Drops repeated points (also across the closing edge). */
function withoutRepeats(ring: GridPoint[]): GridPoint[] {
  const out = ring.filter((point, i) => i === 0 || point.key !== ring[i - 1].key);
  while (out.length > 1 && out[0].key === out[out.length - 1].key) out.pop();
  return out;
}

/** Drops points that lie on a straight line between their neighbours. */
function withoutStraightPoints(ring: GridPoint[]): GridPoint[] {
  const distinct = ring.filter((point, i) => {
    const previous = ring[(i + ring.length - 1) % ring.length];
    return point.p !== previous.p || point.q !== previous.q;
  });
  return distinct.filter((point, i) => {
    const a = distinct[(i + distinct.length - 1) % distinct.length];
    const c = distinct[(i + 1) % distinct.length];
    const cross = (point.p - a.p) * (c.q - point.q) - (point.q - a.q) * (c.p - point.p);
    const scale = Math.hypot(point.p - a.p, point.q - a.q) * Math.hypot(c.p - point.p, c.q - point.q);
    return Math.abs(cross) > 1e-9 * scale;
  });
}

/**
 * Joins pieces of one band that share edges into larger rings. Returns null
 * when that would leave a hole, which a ring of its own can't show (the
 * pieces are then drawn as they are). Point keys are below `keys`.
 */
function joinPieces(pieces: GridPoint[][], keys: number): GridPoint[][] | null {
  if (pieces.length < 2) return pieces;
  // An edge shared by two pieces runs both ways and drops out; the rest outline the band
  const edges = new Map<number, [GridPoint, GridPoint]>();
  for (const piece of pieces) {
    for (let i = 0; i < piece.length; i++) {
      const a = piece[i];
      const b = piece[(i + 1) % piece.length];
      const back = b.key * keys + a.key;
      if (edges.has(back)) edges.delete(back);
      else edges.set(a.key * keys + b.key, [a, b]);
    }
  }
  const outgoing = new Map<number, [GridPoint, GridPoint][]>();
  for (const edge of edges.values()) {
    const list = outgoing.get(edge[0].key);
    if (list) list.push(edge);
    else outgoing.set(edge[0].key, [edge]);
  }
  const rings: GridPoint[][] = [];
  for (const list of outgoing.values()) {
    while (list.length) {
      let edge = list.pop()!;
      const start = edge[0].key;
      const ring = [edge[0]];
      while (edge[1].key !== start) {
        ring.push(edge[1]);
        const next = outgoing.get(edge[1].key);
        if (!next?.length) return null;
        edge = next.pop()!;
      }
      if (signedArea(ring) <= 0) return null;
      rings.push(ring);
    }
  }
  return rings;
}

interface FlatRect {
  west: number;
  south: number;
  east: number;
  north: number;
  color: string;
}

/** Joins same-coloured rectangles that line up, first along rows, then along columns. */
function joinRects(rects: FlatRect[]): FlatRect[] {
  const join = (list: FlatRect[], line: (r: FlatRect) => string, along: 'row' | 'column'): FlatRect[] => {
    const lines = new Map<string, FlatRect[]>();
    for (const rect of list) {
      const key = line(rect);
      const group = lines.get(key);
      if (group) group.push({ ...rect });
      else lines.set(key, [{ ...rect }]);
    }
    const joined: FlatRect[] = [];
    for (const group of lines.values()) {
      group.sort((a, b) => (along === 'row' ? a.west - b.west : a.south - b.south));
      let current = group[0];
      for (const rect of group.slice(1)) {
        if (along === 'row' && rect.west === current.east) current.east = rect.east;
        else if (along === 'column' && rect.south === current.north) current.north = rect.north;
        else {
          joined.push(current);
          current = rect;
        }
      }
      joined.push(current);
    }
    return joined;
  };
  const rows = join(rects, (r) => `${r.color}|${r.south}|${r.north}`, 'row');
  return join(rows, (r) => `${r.color}|${r.west}|${r.east}`, 'column');
}

/** Cuts zones into flat-coloured pieces for one colour step between bands. */
class Cutter {
  private readonly flats: FlatRect[] = [];
  private readonly shapes: FillPiece[] = [];

  constructor(
    private readonly step: number,
    private readonly cellPoints: number,
    private readonly stripStep: number
  ) {}

  /** [lon, lat] of a lattice point. */
  private lonLat(x: number, y: number): [number, number] {
    return [round6(x * this.step), Math.max(-90, Math.min(90, round6(y * this.step)))];
  }

  /** A flat lattice rectangle. */
  flat(x0: number, x1: number, y0: number, y1: number, color: Premultiplied): void {
    if (color[3] < INVISIBLE) return;
    const [west, south] = this.lonLat(x0, y0);
    const [east, north] = this.lonLat(x1, y1);
    if (east <= west || north <= south) return;
    this.flats.push({ west, south, east, north, color: toCss(color) });
  }

  zone(zone: Zone): void {
    if (zone.x1 <= zone.x0 || zone.y1 <= zone.y0) return;
    for (const box of drawnParts(zone.corners.map(Boolean))) this.part(zone, box, 0);
  }

  pieces(): FillPiece[] {
    const rects = joinRects(this.flats).map(({ west, south, east, north, color }) => ({
      ring: [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
      ] as [number, number][],
      color,
    }));
    return [...rects, ...this.shapes];
  }

  /** Width and height of a zone on screen, in points. */
  private screenSize(zone: Zone): [number, number] {
    const lat = ((zone.y0 + zone.y1) / 2) * this.step;
    const width = (zone.x1 - zone.x0) * this.cellPoints;
    return [width, ((zone.y1 - zone.y0) * this.cellPoints) / Math.cos((lat * Math.PI) / 180)];
  }

  private flatPart(zone: Zone, [p0, p1, q0, q1]: Box, color: Premultiplied): void {
    const x = (p: number) => zone.x0 + p * (zone.x1 - zone.x0);
    const y = (q: number) => zone.y0 + q * (zone.y1 - zone.y0);
    this.flat(x(p0), x(p1), y(q0), y(q1), color);
  }

  /** Draws one rectangle of a zone: flat, in bands, or halved and drawn in parts. */
  private part(zone: Zone, box: Box, depth: number): void {
    const [p0, p1, q0, q1] = box;
    const corners = [colorAt(zone, p0, q0), colorAt(zone, p1, q0), colorAt(zone, p0, q1), colorAt(zone, p1, q1)];
    // Each channel of a bilinear blend is largest and smallest at the corners of any rectangle in it
    let range = 0;
    let first = 0;
    let second = 1;
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        const d = difference(corners[i], corners[j]);
        if (d > range) [range, first, second] = [d, i, j];
      }
    }
    if (range <= this.stripStep) {
      this.flatPart(zone, box, colorAt(zone, (p0 + p1) / 2, (q0 + q1) / 2));
      return;
    }
    if (compare(corners[first], corners[second]) > 0) [first, second] = [second, first];
    const start = corners[first];
    const line = minus(corners[second], start);
    const length = dot(line, line);
    // How far the corner colours are from the line between the two that differ most
    let offLine = 0;
    for (const corner of corners) {
      const t = dot(minus(corner, start), line) / length;
      offLine = Math.max(offLine, difference(corner, start.map((c, i) => c + t * line[i]) as Premultiplied));
    }

    const [zoneWidth, zoneHeight] = this.screenSize(zone);
    const width = (p1 - p0) * zoneWidth;
    const height = (q1 - q0) * zoneHeight;
    if (offLine > this.stripStep / 2 && depth < MAX_DEPTH) {
      // The colour changes in two directions: halve the rectangle across the larger change
      const across = Math.max(difference(corners[0], corners[1]), difference(corners[2], corners[3]));
      const along = Math.max(difference(corners[0], corners[2]), difference(corners[1], corners[3]));
      const splitP = width >= 2 * MIN_STRIP_POINTS && (across >= along || height < 2 * MIN_STRIP_POINTS);
      if (splitP || height >= 2 * MIN_STRIP_POINTS) {
        const pm = (p0 + p1) / 2;
        const qm = (q0 + q1) / 2;
        const halves: Box[] = splitP
          ? [
              [p0, pm, q0, q1],
              [pm, p1, q0, q1],
            ]
          : [
              [p0, p1, q0, qm],
              [p0, p1, qm, q1],
            ];
        for (const half of halves) this.part(zone, half, depth + 1);
        return;
      }
    }

    // As many bands as the colour difference needs, but none narrower than MIN_STRIP_POINTS on screen
    // between the two corners they run from and to (corners 1 and 3 are on the right, 2 and 3 at the top)
    const extent = Math.hypot(first % 2 !== second % 2 ? width : 0, first > 1 !== second > 1 ? height : 0);
    const count = Math.max(1, Math.min(Math.ceil(range / this.stripStep), Math.floor(extent / MIN_STRIP_POINTS)));
    this.bands(zone, box, start, line, count);
  }

  /**
   * Cuts a rectangle whose colours lie on one line (start + s·line) into
   * bands of s, each 1/count wide, traced on a triangle grid.
   */
  private bands(zone: Zone, box: Box, start: Premultiplied, line: Premultiplied, count: number): void {
    const [p0, p1, q0, q1] = box;
    const length = dot(line, line);
    const along = (p: number, q: number) => dot(minus(colorAt(zone, p, q), start), line) / length;
    const bandColor = (k: number) =>
      start.map((c, i) => Math.max(0, Math.min(255, c + (line[i] * (k + 0.5)) / count))) as Premultiplied;

    // A blend of four corners bends the bands; a finer grid follows the bends to within half a band
    const s00 = along(p0, q0);
    const s10 = along(p1, q0);
    const s01 = along(p0, q1);
    const s11 = along(p1, q1);
    const sMid = along((p0 + p1) / 2, (q0 + q1) / 2);
    const bend = Math.min(Math.abs(sMid - (s00 + s11) / 2), Math.abs(sMid - (s10 + s01) / 2));
    const size = Math.max(1, Math.min(MAX_GRID, Math.ceil(Math.sqrt(2 * bend * count))));

    const points: GridPoint[] = [];
    for (let j = 0; j <= size; j++) {
      for (let i = 0; i <= size; i++) {
        const p = i === size ? p1 : p0 + ((p1 - p0) * i) / size;
        const q = j === size ? q1 : q0 + ((q1 - q0) * j) / size;
        points.push({ key: points.length, id: points.length, p, q, s: along(p, q) });
      }
    }
    const band = (s: number) => Math.floor(s * count);
    const lowest = Math.min(...points.map((point) => band(point.s)));
    if (points.every((point) => band(point.s) === lowest)) {
      this.flatPart(zone, box, bandColor(lowest));
      return;
    }

    // Where the band edge s = m/count crosses the grid edge a–b (computed alike from both triangles on it)
    const crossings = new Map<number, GridPoint>();
    const grid = points.length;
    const cross = (a: GridPoint, b: GridPoint, m: number): GridPoint => {
      if (a.id > b.id) [a, b] = [b, a];
      const t = (m / count - a.s) / (b.s - a.s);
      if (!(t > 0)) return a;
      if (t >= 1) return b;
      // Thresholds can lie a little beyond the line's ends (m < 0 or m > count), never by hundreds
      const id = (a.id * grid + b.id) * 1024 + m + 512;
      let point = crossings.get(id);
      if (!point) {
        const key = grid + crossings.size;
        point = { key, id: -1, p: a.p + t * (b.p - a.p), q: a.q + t * (b.q - a.q), s: m / count, ends: [a, b] };
        crossings.set(id, point);
      }
      return point;
    };
    // The part of a polygon on one side of s = m/count (each of its edges lies on a grid edge or a band edge)
    const clip = (polygon: GridPoint[], m: number, above: boolean): GridPoint[] => {
      const inside = (point: GridPoint) => (above ? point.s >= m / count : point.s <= m / count);
      const out: GridPoint[] = [];
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i];
        const b = polygon[(i + 1) % polygon.length];
        if (inside(a)) out.push(a);
        if (inside(a) !== inside(b)) {
          const [from, to] = a.ends ?? b.ends ?? [a, b];
          out.push(cross(from, to, m));
        }
      }
      return out;
    };

    const pieces = new Map<number, GridPoint[][]>();
    const triangle = (corners: GridPoint[]) => {
      const low = Math.min(...corners.map((point) => band(point.s)));
      const high = Math.max(low, Math.ceil(Math.max(...corners.map((point) => point.s)) * count) - 1);
      for (let k = low; k <= high; k++) {
        const piece = withoutRepeats(low === high ? corners : clip(clip(corners, k, true), k + 1, false));
        if (piece.length < 3 || signedArea(piece) <= 1e-12) continue;
        const list = pieces.get(k);
        if (list) list.push(piece);
        else pieces.set(k, [piece]);
      }
    };
    const point = (i: number, j: number) => points[j * (size + 1) + i];
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const [a, b, c, d] = [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)];
        // Cut each grid square along the diagonal whose ends are closer in colour: the bands run that way
        if (Math.abs(a.s - c.s) <= Math.abs(b.s - d.s)) {
          triangle([a, b, c]);
          triangle([a, c, d]);
        } else {
          triangle([a, b, d]);
          triangle([b, c, d]);
        }
      }
    }

    for (const [k, list] of pieces) {
      const color = bandColor(k);
      if (color[3] < INVISIBLE) continue;
      for (const ring of joinPieces(list, grid + crossings.size) ?? list) this.shape(zone, withoutStraightPoints(ring), color);
    }
  }

  private shape(zone: Zone, ring: GridPoint[], color: Premultiplied): void {
    const points: [number, number][] = [];
    for (const { p, q } of ring) {
      const point = this.lonLat(zone.x0 + p * (zone.x1 - zone.x0), zone.y0 + q * (zone.y1 - zone.y0));
      const last = points[points.length - 1];
      if (!last || last[0] !== point[0] || last[1] !== point[1]) points.push(point);
    }
    while (points.length > 1 && points[0][0] === points[points.length - 1][0] && points[0][1] === points[points.length - 1][1]) {
      points.pop();
    }
    if (points.length < 3) return;
    this.shapes.push({ ring: [...points, points[0]], color: toCss(color) });
  }
}

/** All pieces of a view for one colour step between bands. */
function cut(
  colors: Map<string, Premultiplied>,
  step: number,
  blend: number,
  cellPoints: number,
  stripStep: number
): FillPiece[] {
  const at = (x: number, y: number) => colors.get(`${x},${y}`);
  const cutter = new Cutter(step, cellPoints, stripStep);
  // Around the edge between cells k and k + 1 (at k + ½) colours blend from lo(k) to hi(k)
  const lo = (k: number) => k + 0.5 - blend;
  const hi = (k: number) => k + 0.5 + blend;
  const meetingPoints = new Set<string>();

  for (const [cellKey, color] of colors) {
    const [x, y] = cellKey.split(',').map(Number);
    if (blend < 0.5) {
      cutter.flat(hi(x - 1), lo(x), hi(y - 1), lo(y), color);
      if (blend > 0) {
        // Zones along the east and north edges blend with the neighbour there; without one they keep the cell's colour
        const east = at(x + 1, y);
        if (east) cutter.zone({ x0: lo(x), x1: hi(x), y0: hi(y - 1), y1: lo(y), corners: [color, east, color, east] });
        else cutter.flat(lo(x), x + 0.5, hi(y - 1), lo(y), color);
        if (!at(x - 1, y)) cutter.flat(x - 0.5, hi(x - 1), hi(y - 1), lo(y), color);
        const north = at(x, y + 1);
        if (north) cutter.zone({ x0: hi(x - 1), x1: lo(x), y0: lo(y), y1: hi(y), corners: [color, color, north, north] });
        else cutter.flat(hi(x - 1), lo(x), lo(y), y + 0.5, color);
        if (!at(x, y - 1)) cutter.flat(hi(x - 1), lo(x), y - 0.5, hi(y - 1), color);
      }
    }
    if (blend > 0) {
      for (const [i, j] of [
        [x - 1, y - 1],
        [x, y - 1],
        [x - 1, y],
        [x, y],
      ]) {
        meetingPoints.add(`${i},${j}`);
      }
    }
  }
  // Zones around the points where four cells meet: (i + ½, j + ½) for the cells from (i, j) to (i + 1, j + 1)
  for (const pointKey of meetingPoints) {
    const [i, j] = pointKey.split(',').map(Number);
    cutter.zone({
      x0: lo(i),
      x1: hi(i),
      y0: lo(j),
      y1: hi(j),
      corners: [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)],
    });
  }
  return cutter.pieces();
}

/**
 * Cuts lattice cells into flat-coloured pieces whose colours blend across the
 * edges between cells. A cell can be transparent (like "no rain"): its
 * neighbours then fade into it.
 */
export function tessellateCells(cells: LatticeCell[], step: number, options: TessellateOptions = {}): FillPiece[] {
  const blend = Math.max(0, Math.min(0.5, options.blend ?? CELL_BLEND));
  const maxPieces = options.maxPieces ?? MAX_FILL_PIECES;
  const cellPoints = options.cellPoints ?? Infinity;
  const colors = new Map<string, Premultiplied>();
  for (const cell of cells) colors.set(`${cell.x},${cell.y}`, premultiply(cell.color));

  let pieces = cut(colors, step, blend, cellPoints, STRIP_STEP);
  // Too many for one view: coarser colour steps, so fewer bands
  for (let stripStep = STRIP_STEP * 1.25; pieces.length > maxPieces && stripStep < 256; stripStep *= 1.25) {
    pieces = cut(colors, step, blend, cellPoints, stripStep);
  }
  return pieces;
}
