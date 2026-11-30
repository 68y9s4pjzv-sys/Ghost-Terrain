export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Pose = 'ball' | 'plank' | 'star' | 'ladder';

export const POSES: Pose[] = ['plank', 'ball', 'star', 'ladder'];

/** Collision size of each death pose, in world pixels. */
export const POSE_SIZE: Record<Pose, { w: number; h: number }> = {
  ball: { w: 30, h: 30 },
  plank: { w: 94, h: 18 },
  star: { w: 52, h: 52 },
  ladder: { w: 22, h: 92 },
};

export interface Ghost extends Rect {
  id: string;
  pose: Pose;
  /** Who left it. 'me' for the local player in week 1. */
  owner: string;
  createdAt: number;
}

export type TileKind = 'solid' | 'spike' | 'abyss';

/** A course as authored (JSON friendly, so a level editor can produce it). */
export interface CourseData {
  id: string;
  name: string;
  /** Size in tiles. */
  width: number;
  height: number;
  /** Rectangles of tiles, in tile units. Later entries overwrite earlier ones. */
  rects: { x: number; y: number; w: number; h: number; t: TileKind | 'empty' }[];
  /** Tile coordinates where the player's feet stand. */
  spawn: { x: number; y: number };
  checkpoints: { x: number; y: number }[];
  finish: { x: number; y: number };
}

export type DeathCause = 'spike' | 'abyss' | 'fell';

export interface PlayerState {
  frame: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  onGround: boolean;
  /** Index into world.ghosts of the ghost we are standing on, or -1. */
  groundGhost: number;
  coyote: number;
  jumpBuffer: number;
  prevJump: boolean;
  wallDir: -1 | 0 | 1;
  lastWallDir: -1 | 0 | 1;
  wallCoyote: number;
  wallJumpLock: number;
  facing: -1 | 1;
  checkpoint: number; // -1 = start
  dead: boolean;
  deathCause: DeathCause | null;
  /** Bottom edge of the hazard that killed us, so the ghost rests there. */
  deathFloorY: number;
  finished: boolean;
  /** Events from the last step, for sound and effects. */
  events: number;
}

export const EV_JUMP = 1;
export const EV_WALL_JUMP = 2;
export const EV_LAND = 4;
export const EV_CHECKPOINT = 8;
