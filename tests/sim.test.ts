import { describe, expect, it } from 'vitest';
import { IN_JUMP, IN_LEFT, IN_RIGHT, TILE, PLAYER_H } from '../src/sim/constants';
import { placeGhost } from '../src/sim/ghosts';
import { spawnPlayer, step } from '../src/sim/physics';
import { Recorder, replay } from '../src/sim/replay';
import type { CourseData } from '../src/sim/types';
import { World } from '../src/sim/world';
import { day001 } from '../src/courses/day001';

/** A flat test strip: ground at row 10, a spike strip and a pit. */
function strip(extra: CourseData['rects'] = []): CourseData {
  return {
    id: 'test',
    name: 'test',
    width: 60,
    height: 14,
    rects: [{ x: 0, y: 10, w: 60, h: 4, t: 'solid' }, ...extra],
    spawn: { x: 1, y: 9 },
    checkpoints: [],
    finish: { x: 58, y: 9 },
  };
}

function settle(world: World) {
  const s = spawnPlayer(world);
  for (let i = 0; i < 10; i++) step(world, s, 0);
  return s;
}

describe('movement', () => {
  it('lands on the ground and stands still', () => {
    const w = new World(strip());
    const s = settle(w);
    expect(s.onGround).toBe(true);
    expect(s.y + PLAYER_H).toBe(10 * TILE);
  });

  it('a held jump goes higher than a tapped jump', () => {
    const w = new World(strip());
    const held = settle(w);
    const groundY = held.y;
    let peakHeld = groundY;
    for (let i = 0; i < 60; i++) {
      step(w, held, IN_JUMP);
      peakHeld = Math.min(peakHeld, held.y);
    }
    const tap = settle(w);
    let peakTap = groundY;
    step(w, tap, IN_JUMP);
    for (let i = 0; i < 60; i++) {
      step(w, tap, 0);
      peakTap = Math.min(peakTap, tap.y);
    }
    const hHeld = groundY - peakHeld;
    const hTap = groundY - peakTap;
    expect(hHeld).toBeGreaterThan(3 * TILE); // clears a 3-tile wall
    expect(hHeld).toBeLessThan(4 * TILE);
    expect(hTap).toBeLessThan(hHeld * 0.5);
  });

  it('allows a jump a few frames after walking off a ledge (coyote time)', () => {
    const w = new World({ ...strip(), rects: [{ x: 0, y: 10, w: 5, h: 4, t: 'solid' }] });
    const s = settle(w);
    while (s.onGround) step(w, s, IN_RIGHT);
    // 3 frames after leaving the ledge
    step(w, s, IN_RIGHT);
    step(w, s, IN_RIGHT);
    step(w, s, IN_RIGHT | IN_JUMP);
    expect(s.vy).toBeLessThan(-8);
  });

  it('remembers a jump pressed just before landing (jump buffer)', () => {
    const w = new World(strip());
    const s = settle(w);
    step(w, s, IN_JUMP);
    // fall back down, pressing jump again a few frames before touching ground
    let frames = 0;
    while (!s.onGround && frames++ < 200) {
      const nearGround = s.vy > 0 && 10 * TILE - (s.y + PLAYER_H) < 20;
      step(w, s, nearGround ? IN_JUMP : 0);
      if (nearGround && s.prevJump) break;
    }
    // release, then keep falling until the buffered jump fires on landing
    let jumped = false;
    for (let i = 0; i < 8; i++) {
      step(w, s, 0);
      if (s.vy < -5) jumped = true;
    }
    expect(jumped).toBe(true);
  });

  it('wall jumps away from a wall', () => {
    const w = new World(strip([{ x: 6, y: 0, w: 1, h: 10, t: 'solid' }]));
    const s = settle(w);
    for (let i = 0; i < 40 && s.wallDir === 0; i++) step(w, s, IN_RIGHT | (i < 20 ? IN_JUMP : 0));
    expect(s.wallDir).toBe(1);
    step(w, s, IN_RIGHT); // release jump
    step(w, s, IN_RIGHT | IN_JUMP);
    expect(s.vx).toBeLessThan(0);
    expect(s.vy).toBeLessThan(-8);
  });

  it('dies on spikes and remembers what killed it', () => {
    const w = new World(strip([{ x: 4, y: 9, w: 3, h: 1, t: 'spike' }]));
    const s = settle(w);
    for (let i = 0; i < 120 && !s.dead; i++) step(w, s, IN_RIGHT);
    expect(s.dead).toBe(true);
    expect(s.deathCause).toBe('spike');
    expect(s.deathFloorY).toBe(10 * TILE);
  });
});

describe('ghosts', () => {
  it('a death on spikes leaves a ghost you can stand on to cross them', () => {
    const course = strip([{ x: 4, y: 9, w: 1, h: 1, t: 'spike' }]);
    const w = new World(course);
    const s = settle(w);
    for (let i = 0; i < 120 && !s.dead; i++) step(w, s, IN_RIGHT);
    const r = placeGhost(w, s, 'plank')!;
    expect(r).not.toBeNull();
    // resting on the ground, covering the spike tile
    expect(r.y + r.h).toBe(10 * TILE);
    expect(r.x).toBeLessThanOrEqual(4 * TILE + 6);
    expect(r.x + r.w).toBeGreaterThanOrEqual(5 * TILE - 6);
    w.addGhost({ ...r, id: 'g1', pose: 'plank', owner: 'me', createdAt: 0 });

    // a single jump onto the plank now gets you over the spike
    const s3 = settle(w);
    let crossed = false;
    for (let i = 0; i < 200 && !s3.dead; i++) {
      const nearPlank = s3.x + 40 > r.x && s3.x < r.x;
      step(w, s3, IN_RIGHT | (nearPlank ? IN_JUMP : 0));
      if (s3.x > 6 * TILE) crossed = true;
    }
    expect(crossed).toBe(true);
    expect(s3.dead).toBe(false);
  });

  it('stacks ghosts on top of each other instead of overlapping', () => {
    const w = new World(strip([{ x: 10, y: 9, w: 1, h: 1, t: 'spike' }]));
    const fake = spawnPlayer(w);
    fake.x = 10 * TILE + 5;
    fake.deathFloorY = 10 * TILE;
    const a = placeGhost(w, fake, 'ball')!;
    w.addGhost({ ...a, id: 'a', pose: 'ball', owner: 'me', createdAt: 0 });
    const b = placeGhost(w, fake, 'ball')!;
    const overlap = b.x < a.x + a.w && b.x + b.w > a.x && b.y < a.y + a.h && b.y + b.h > a.y;
    expect(overlap).toBe(false);
  });

  it('never places a ghost on the spawn point', () => {
    const w = new World(strip());
    const fake = spawnPlayer(w);
    fake.deathFloorY = 10 * TILE;
    const r = placeGhost(w, fake, 'star');
    if (r) {
      const z = w.spawnRect;
      const overlap = r.x < z.x + z.w && r.x + r.w > z.x && r.y < z.y + z.h && r.y + r.h > z.y;
      expect(overlap).toBe(false);
    }
  });
});

describe('replay', () => {
  it('re-running a recording reproduces the exact death', () => {
    const w = new World(day001);
    const s = spawnPlayer(w);
    const rec = new Recorder(-1);
    // A scripted, messy life: run, jump at intervals, until we hit something.
    let i = 0;
    while (!s.dead && !s.finished && i < 3000) {
      const bits = IN_RIGHT | (i % 47 < 12 ? IN_JUMP : 0) | (i % 200 > 190 ? IN_LEFT : 0);
      rec.push(bits);
      step(w, s, bits);
      i++;
    }
    expect(s.dead).toBe(true);
    const again = replay(w, rec.finish());
    expect(again.dead).toBe(true);
    expect(again.x).toBe(s.x);
    expect(again.y).toBe(s.y);
    expect(again.frame).toBe(s.frame);
  });

  it('compresses recordings', () => {
    const r = new Recorder(-1);
    for (let i = 0; i < 600; i++) r.push(IN_RIGHT);
    expect(r.finish().inputs).toEqual([IN_RIGHT, 600]);
  });
});
