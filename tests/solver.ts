import { IN_JUMP, IN_LEFT, IN_RIGHT } from '../src/sim/constants';
import { spawnPlayer, step } from '../src/sim/physics';
import type { PlayerState } from '../src/sim/types';
import type { World } from '../src/sim/world';

// A small search bot that proves a course can be finished with no ghosts.
// It tries short bursts of buttons and keeps the most promising positions.

const ACTIONS = [IN_RIGHT, IN_RIGHT | IN_JUMP, 0, IN_JUMP, IN_LEFT, IN_LEFT | IN_JUMP];
const BURST = 5;

interface Node {
  s: PlayerState;
  inputs: number[];
}

function key(s: PlayerState): string {
  return [
    Math.round(s.x / 4),
    Math.round(s.y / 4),
    Math.round(s.vx),
    Math.round(s.vy / 2),
    s.onGround ? 1 : 0,
    s.wallDir,
    s.prevJump ? 1 : 0,
    s.checkpoint,
  ].join(',');
}

export function solve(world: World, startCheckpoint = -1, maxNodes = 400_000): { inputs: number[]; s: PlayerState } | null {
  const start = spawnPlayer(world, startCheckpoint);
  const seen = new Set<string>([key(start)]);
  // Bucketed best-first: always expand the node furthest to the right.
  let frontier: Node[] = [{ s: start, inputs: [] }];
  let expanded = 0;
  while (frontier.length && expanded < maxNodes) {
    // pick the furthest-right node (small heap substitute: sort occasionally)
    let bi = 0;
    for (let i = 1; i < frontier.length; i++) {
      if (frontier[i].s.x - frontier[i].s.y * 0.02 > frontier[bi].s.x - frontier[bi].s.y * 0.02) bi = i;
    }
    const node = frontier[bi];
    frontier[bi] = frontier[frontier.length - 1];
    frontier.pop();
    expanded++;
    for (const a of ACTIONS) {
      const s = structuredClone(node.s);
      const inputs = node.inputs.slice();
      for (let f = 0; f < BURST; f++) {
        step(world, s, a);
        inputs.push(a);
        if (s.dead || s.finished) break;
      }
      if (s.finished) return { inputs, s };
      if (s.dead) continue;
      const k = key(s);
      if (seen.has(k)) continue;
      seen.add(k);
      frontier.push({ s, inputs });
    }
    if (frontier.length > 20000) {
      frontier.sort((p, q) => q.s.x - p.s.x);
      frontier = frontier.slice(0, 8000);
    }
  }
  return null;
}
