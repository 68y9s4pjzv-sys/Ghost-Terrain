import { TILE, PLAYER_W, PLAYER_H } from './constants';
import type { CourseData, Ghost, Rect, TileKind } from './types';

export const T_EMPTY = 0;
export const T_SOLID = 1;
export const T_SPIKE = 2;
export const T_ABYSS = 3;

const KIND_CODE: Record<TileKind | 'empty', number> = {
  empty: T_EMPTY,
  solid: T_SOLID,
  spike: T_SPIKE,
  abyss: T_ABYSS,
};

/** Spike hurtbox inside its tile (a bit forgiving at the edges). */
export const SPIKE_BOX = { x: 6, y: 14, w: 20, h: 18 };

/** Buckets ghosts by tile column so collision checks stay cheap with many ghosts. */
const BUCKET = TILE * 4;

export class World {
  readonly course: CourseData;
  readonly cols: number;
  readonly rows: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly tiles: Uint8Array;
  readonly ghosts: Ghost[] = [];
  private buckets = new Map<number, number[]>();
  readonly finishRect: Rect;
  readonly checkpointRects: Rect[];
  readonly spawnRect: Rect;

  constructor(course: CourseData, ghosts: Ghost[] = []) {
    this.course = course;
    this.cols = course.width;
    this.rows = course.height;
    this.widthPx = this.cols * TILE;
    this.heightPx = this.rows * TILE;
    this.tiles = new Uint8Array(this.cols * this.rows);
    for (const r of course.rects) {
      const code = KIND_CODE[r.t];
      for (let ty = r.y; ty < r.y + r.h; ty++) {
        for (let tx = r.x; tx < r.x + r.w; tx++) {
          if (tx >= 0 && ty >= 0 && tx < this.cols && ty < this.rows) {
            this.tiles[ty * this.cols + tx] = code;
          }
        }
      }
    }
    this.spawnRect = markerRect(course.spawn);
    this.checkpointRects = course.checkpoints.map(markerRect);
    this.finishRect = markerRect(course.finish);
    for (const g of ghosts) this.addGhost(g);
  }

  tile(tx: number, ty: number): number {
    if (tx < 0 || tx >= this.cols) return T_SOLID; // side walls
    if (ty < 0) return T_EMPTY; // open sky
    if (ty >= this.rows) return T_EMPTY;
    return this.tiles[ty * this.cols + tx];
  }

  addGhost(g: Ghost): number {
    const idx = this.ghosts.length;
    this.ghosts.push(g);
    const b0 = Math.floor(g.x / BUCKET);
    const b1 = Math.floor((g.x + g.w) / BUCKET);
    for (let b = b0; b <= b1; b++) {
      let list = this.buckets.get(b);
      if (!list) this.buckets.set(b, (list = []));
      list.push(idx);
    }
    return idx;
  }

  /** Ghost indices whose bucket overlaps the x range (may contain duplicates). */
  ghostsNear(x: number, w: number): number[] {
    const b0 = Math.floor(x / BUCKET);
    const b1 = Math.floor((x + w) / BUCKET);
    if (b0 === b1) return this.buckets.get(b0) ?? [];
    const out: number[] = [];
    for (let b = b0; b <= b1; b++) {
      const list = this.buckets.get(b);
      if (list) for (const i of list) out.push(i);
    }
    return out;
  }

  /** Does the box overlap any solid tile or ghost? */
  overlapsSolid(x: number, y: number, w: number, h: number, ignoreGhost = -1): boolean {
    return this.firstSolid(x, y, w, h, ignoreGhost) !== null;
  }

  /** The first solid rectangle the box overlaps (ghost is -1 for tiles), or null. */
  firstSolid(
    x: number,
    y: number,
    w: number,
    h: number,
    ignoreGhost = -1,
  ): { r: Rect; ghost: number } | null {
    const tx0 = Math.floor(x / TILE);
    const tx1 = Math.floor((x + w - 0.0001) / TILE);
    const ty0 = Math.floor(y / TILE);
    const ty1 = Math.floor((y + h - 0.0001) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (this.tile(tx, ty) === T_SOLID) {
          return { r: { x: tx * TILE, y: ty * TILE, w: TILE, h: TILE }, ghost: -1 };
        }
      }
    }
    for (const i of this.ghostsNear(x, w)) {
      if (i === ignoreGhost) continue;
      const g = this.ghosts[i];
      if (x < g.x + g.w && x + w > g.x && y < g.y + g.h && y + h > g.y) {
        return { r: g, ghost: i };
      }
    }
    return null;
  }

  /** Every solid rect the box overlaps. Used by the axis resolver. */
  solidsIn(x: number, y: number, w: number, h: number): { r: Rect; ghost: number }[] {
    const out: { r: Rect; ghost: number }[] = [];
    const tx0 = Math.floor(x / TILE);
    const tx1 = Math.floor((x + w - 0.0001) / TILE);
    const ty0 = Math.floor(y / TILE);
    const ty1 = Math.floor((y + h - 0.0001) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (this.tile(tx, ty) === T_SOLID) {
          out.push({ r: { x: tx * TILE, y: ty * TILE, w: TILE, h: TILE }, ghost: -1 });
        }
      }
    }
    const seen = new Set<number>();
    for (const i of this.ghostsNear(x, w)) {
      if (seen.has(i)) continue;
      seen.add(i);
      const g = this.ghosts[i];
      if (x < g.x + g.w && x + w > g.x && y < g.y + g.h && y + h > g.y) {
        out.push({ r: g, ghost: i });
      }
    }
    return out;
  }

  /** Returns hazard info if the box touches spikes or the abyss. */
  hazardAt(x: number, y: number, w: number, h: number): { cause: 'spike' | 'abyss'; floorY: number } | null {
    const tx0 = Math.floor(x / TILE);
    const tx1 = Math.floor((x + w - 0.0001) / TILE);
    const ty0 = Math.floor(y / TILE);
    const ty1 = Math.floor((y + h - 0.0001) / TILE);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const t = this.tile(tx, ty);
        if (t === T_ABYSS) {
          return { cause: 'abyss', floorY: ty * TILE };
        }
        if (t === T_SPIKE) {
          const sx = tx * TILE + SPIKE_BOX.x;
          const sy = ty * TILE + SPIKE_BOX.y;
          if (x < sx + SPIKE_BOX.w && x + w > sx && y < sy + SPIKE_BOX.h && y + h > sy) {
            return { cause: 'spike', floorY: (ty + 1) * TILE };
          }
        }
      }
    }
    return null;
  }

  /** Where the player appears for a given checkpoint (-1 = start). */
  spawnPoint(checkpoint: number): { x: number; y: number } {
    const m = checkpoint < 0 ? this.course.spawn : this.course.checkpoints[checkpoint];
    return {
      x: m.x * TILE + (TILE - PLAYER_W) / 2,
      y: (m.y + 1) * TILE - PLAYER_H,
    };
  }
}

/** A marker (spawn, checkpoint, finish) covers its tile and the two above. */
function markerRect(m: { x: number; y: number }): Rect {
  return { x: m.x * TILE, y: (m.y - 2) * TILE, w: TILE, h: TILE * 3 };
}

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
