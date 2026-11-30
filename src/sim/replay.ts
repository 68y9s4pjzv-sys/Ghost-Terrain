import { spawnPlayer, step } from './physics';
import type { PlayerState } from './types';
import type { World } from './world';

/**
 * A recording of one life: where it started and the button state on every
 * frame. Stored run-length encoded as [inputBits, count, inputBits, count, ...]
 * which keeps a typical 30 second life to a few hundred bytes.
 */
export interface LifeRecording {
  checkpoint: number;
  inputs: number[];
}

export class Recorder {
  private runs: number[] = [];
  constructor(public checkpoint: number) {}

  push(input: number): void {
    const n = this.runs.length;
    if (n > 0 && this.runs[n - 2] === input && this.runs[n - 1] < 0xffff) {
      this.runs[n - 1]++;
    } else {
      this.runs.push(input, 1);
    }
  }

  finish(): LifeRecording {
    return { checkpoint: this.checkpoint, inputs: this.runs.slice() };
  }
}

export function frameCount(rec: LifeRecording): number {
  let n = 0;
  for (let i = 1; i < rec.inputs.length; i += 2) n += rec.inputs[i];
  return n;
}

/**
 * Re-run a recording through the same physics. This is what the server will
 * do to check that a death or finish really happened.
 */
export function replay(world: World, rec: LifeRecording, maxFrames = 60 * 60 * 10): PlayerState {
  const s = spawnPlayer(world, rec.checkpoint);
  let frames = 0;
  for (let i = 0; i < rec.inputs.length; i += 2) {
    const input = rec.inputs[i];
    const count = rec.inputs[i + 1];
    for (let k = 0; k < count; k++) {
      if (s.dead || s.finished || frames >= maxFrames) return s;
      step(world, s, input);
      frames++;
    }
  }
  return s;
}
