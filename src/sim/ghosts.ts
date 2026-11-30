import { PLAYER_W } from './constants';
import { POSE_SIZE, type Pose, type PlayerState, type Rect } from './types';
import { overlaps, type World } from './world';

const X_OFFSETS = [0, -6, 6, -12, 12, -20, 20, -32, 32];
const MAX_RISE = 6 * 32;

/**
 * Work out where a dead player's frozen body ends up. It rests on the hazard
 * that killed them (so spikes and pits slowly fill up), centred on where they
 * died, then gets nudged up/sideways until it doesn't overlap the level, other
 * ghosts, or the spawn/checkpoint/finish areas. Returns null if there is no room.
 * Deterministic, so the server computes the same spot.
 */
export function placeGhost(world: World, dead: PlayerState, pose: Pose): Rect | null {
  const { w, h } = POSE_SIZE[pose];
  const cx = dead.x + PLAYER_W / 2;
  const baseX = Math.round(cx - w / 2);
  const baseY = Math.round(dead.deathFloorY - h);
  const protectedZones = [world.spawnRect, world.finishRect, ...world.checkpointRects];

  for (let rise = 0; rise <= MAX_RISE; rise += 2) {
    for (const dx of X_OFFSETS) {
      const r = { x: baseX + dx, y: baseY - rise, w, h };
      if (r.x < 0 || r.x + w > world.widthPx) continue;
      if (world.overlapsSolid(r.x, r.y, r.w, r.h)) continue;
      if (protectedZones.some((z) => overlaps(r, z))) continue;
      return r;
    }
  }
  return null;
}
