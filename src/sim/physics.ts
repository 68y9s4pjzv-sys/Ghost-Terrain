import * as C from './constants';
import { EV_CHECKPOINT, EV_JUMP, EV_LAND, EV_WALL_JUMP, type PlayerState } from './types';
import { overlaps, type World } from './world';

export function spawnPlayer(world: World, checkpoint = -1, frame = 0): PlayerState {
  const p = world.spawnPoint(checkpoint);
  return {
    frame,
    x: p.x,
    y: p.y,
    vx: 0,
    vy: 0,
    onGround: false,
    groundGhost: -1,
    coyote: 0,
    jumpBuffer: 0,
    prevJump: false,
    wallDir: 0,
    lastWallDir: 0,
    wallCoyote: 0,
    wallJumpLock: 0,
    facing: 1,
    checkpoint,
    dead: false,
    deathCause: null,
    deathFloorY: 0,
    finished: false,
    events: 0,
  };
}

function approach(v: number, target: number, amount: number): number {
  if (v < target) return Math.min(v + amount, target);
  if (v > target) return Math.max(v - amount, target);
  return v;
}

/**
 * Advance the player one fixed step. Mutates and returns `s`.
 * Pure arithmetic only (no Math.random, no trig), so it is deterministic
 * and the server can replay a recorded run exactly.
 */
export function step(world: World, s: PlayerState, input: number): PlayerState {
  if (s.dead || s.finished) return s;
  s.events = 0;
  s.frame++;

  const left = (input & C.IN_LEFT) !== 0;
  const right = (input & C.IN_RIGHT) !== 0;
  const jumpHeld = (input & C.IN_JUMP) !== 0;
  const jumpPressed = jumpHeld && !s.prevJump;
  s.prevJump = jumpHeld;
  const dir = (right ? 1 : 0) - (left ? 1 : 0);
  if (dir !== 0) s.facing = dir as -1 | 1;

  // Jump buffer: remember a press for a few frames.
  if (jumpPressed) s.jumpBuffer = C.JUMP_BUFFER_FRAMES;
  else if (s.jumpBuffer > 0) s.jumpBuffer--;

  // Horizontal movement.
  const target = dir * C.MAX_RUN;
  let accel: number;
  if (s.onGround) {
    accel = dir !== 0 ? C.GROUND_ACCEL : C.GROUND_DECEL;
    if (dir !== 0 && s.vx !== 0 && Math.sign(s.vx) !== dir) accel *= C.TURN_BOOST;
  } else {
    accel = dir !== 0 ? C.AIR_ACCEL : C.AIR_DECEL;
  }
  if (s.wallJumpLock > 0) {
    accel *= C.WALL_JUMP_LOCK_CONTROL;
    s.wallJumpLock--;
  }
  s.vx = approach(s.vx, target, accel);

  // Jumps.
  if (s.jumpBuffer > 0 && (s.onGround || s.coyote > 0)) {
    s.vy = C.JUMP_VELOCITY;
    s.jumpBuffer = 0;
    s.coyote = 0;
    s.onGround = false;
    s.groundGhost = -1;
    s.events |= EV_JUMP;
  } else if (s.jumpBuffer > 0 && !s.onGround && (s.wallDir !== 0 || s.wallCoyote > 0)) {
    const away = -(s.wallDir !== 0 ? s.wallDir : s.lastWallDir);
    s.vx = away * C.WALL_JUMP_VX;
    s.vy = C.WALL_JUMP_VY;
    s.facing = away as -1 | 1;
    s.jumpBuffer = 0;
    s.wallCoyote = 0;
    s.wallJumpLock = C.WALL_JUMP_LOCK_FRAMES;
    s.events |= EV_WALL_JUMP;
  }

  // Gravity with variable jump height and a floaty apex.
  let g = C.GRAVITY;
  if (s.vy < 0 && !jumpHeld) g *= C.JUMP_CUT_GRAVITY;
  else if (jumpHeld && Math.abs(s.vy) < C.APEX_THRESHOLD) g *= C.APEX_GRAVITY;
  s.vy += g;
  const sliding = s.wallDir !== 0 && s.vy > 0 && dir === s.wallDir;
  const maxFall = sliding ? C.WALL_SLIDE_MAX : C.MAX_FALL;
  if (s.vy > maxFall) s.vy = maxFall;

  // Move and collide, one axis at a time.
  const W = C.PLAYER_W;
  const H = C.PLAYER_H;
  s.x += s.vx;
  for (const hit of world.solidsIn(s.x, s.y, W, H)) {
    if (!overlaps({ x: s.x, y: s.y, w: W, h: H }, hit.r)) continue;
    if (s.vx > 0) s.x = hit.r.x - W;
    else if (s.vx < 0) s.x = hit.r.x + hit.r.w;
    else {
      // Pushed while still (should be rare): go to the nearer side.
      const toLeft = s.x + W - hit.r.x;
      const toRight = hit.r.x + hit.r.w - s.x;
      s.x = toLeft < toRight ? hit.r.x - W : hit.r.x + hit.r.w;
    }
    s.vx = 0;
  }

  const wasOnGround = s.onGround;
  s.onGround = false;
  s.groundGhost = -1;
  s.y += s.vy;
  for (const hit of world.solidsIn(s.x, s.y, W, H)) {
    if (!overlaps({ x: s.x, y: s.y, w: W, h: H }, hit.r)) continue;
    if (s.vy > 0) {
      s.y = hit.r.y - H;
      s.onGround = true;
      s.groundGhost = hit.ghost;
    } else if (s.vy < 0) {
      s.y = hit.r.y + hit.r.h;
    }
    s.vy = 0;
  }
  if (s.onGround && !wasOnGround) s.events |= EV_LAND;

  // Coyote time.
  if (s.onGround) s.coyote = C.COYOTE_FRAMES;
  else if (s.coyote > 0) s.coyote--;

  // Wall contact (only in the air).
  s.wallDir = 0;
  if (!s.onGround) {
    if (world.overlapsSolid(s.x - 1, s.y + 4, W, H - 8)) s.wallDir = -1;
    else if (world.overlapsSolid(s.x + 1, s.y + 4, W, H - 8)) s.wallDir = 1;
  }
  if (s.wallDir !== 0) {
    s.wallCoyote = C.WALL_COYOTE_FRAMES;
    s.lastWallDir = s.wallDir;
  } else if (s.wallCoyote > 0) s.wallCoyote--;

  // Hazards and goals.
  const box = { x: s.x, y: s.y, w: W, h: H };
  const hz = world.hazardAt(s.x, s.y, W, H);
  if (hz) {
    s.dead = true;
    s.deathCause = hz.cause;
    s.deathFloorY = hz.floorY;
  } else if (s.y > world.heightPx) {
    s.dead = true;
    s.deathCause = 'fell';
    s.deathFloorY = world.heightPx;
  } else if (overlaps(box, world.finishRect)) {
    s.finished = true;
  } else {
    for (let i = s.checkpoint + 1; i < world.checkpointRects.length; i++) {
      if (overlaps(box, world.checkpointRects[i])) {
        s.checkpoint = i;
        s.events |= EV_CHECKPOINT;
      }
    }
  }
  return s;
}
