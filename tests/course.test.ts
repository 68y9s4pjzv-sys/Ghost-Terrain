import { describe, expect, it } from 'vitest';
import { day001 } from '../src/courses/day001';
import { World } from '../src/sim/world';
import { replay } from '../src/sim/replay';
import { solve } from './solver';

describe('day001 course', () => {
  it('can be finished with no ghosts on it', () => {
    const w = new World(day001);
    const result = solve(w);
    expect(result, 'search bot could not finish the course').not.toBeNull();
    // and the bot's run replays to a finish
    const rle: number[] = [];
    for (const b of result!.inputs) {
      if (rle.length && rle[rle.length - 2] === b) rle[rle.length - 1]++;
      else rle.push(b, 1);
    }
    expect(replay(w, { checkpoint: -1, inputs: rle }).finished).toBe(true);
    console.log(`bot finished in ${(result!.inputs.length / 60).toFixed(1)}s of game time`);
  }, 120_000);
});
