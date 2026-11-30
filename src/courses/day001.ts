import type { CourseData } from '../sim/types';

// The first hand-made course. Coordinates are in tiles; y grows downward.
// Ground top is row 15. Rows 16-17 of pits are the abyss.
//
// Sections:
//   1. Warm-up: a step, a short spike strip, a low wall.
//   2. First pit, then hopping platforms over the abyss.     (checkpoint 1 after)
//   3. Wall-jump climb, then a long spike field.             (checkpoint 2 after)
//   4. The Big Pit: tiny posts over a wide abyss.            (checkpoint 3 after)
//   5. Spike staircase up to the finish.
//
// Every section is beatable empty, but tough. Deaths fill the spikes and pits,
// so the course gets easier (and stranger) as the day goes on.

const H = 18;
const W = 160;

type R = CourseData['rects'][number];
const rects: R[] = [];
const solid = (x: number, y: number, w: number, h: number) => rects.push({ x, y, w, h, t: 'solid' });
const spike = (x: number, y: number, w: number) => rects.push({ x, y, w, h: 1, t: 'spike' });
const abyss = (x: number, w: number) => rects.push({ x, y: 16, w, h: 2, t: 'abyss' });
const ground = (x0: number, x1: number) => solid(x0, 15, x1 - x0 + 1, 3);

// 1. Warm-up
ground(0, 33);
solid(8, 14, 2, 1); // small step
spike(14, 14, 3);
solid(22, 13, 2, 2); // low wall
spike(27, 14, 2);

// 2. First pit (4 wide), then platforms over the abyss
abyss(34, 4);
ground(38, 44);
abyss(45, 17);
solid(48, 13, 2, 1);
solid(53, 12, 2, 1);
solid(58, 13, 2, 1);
ground(62, 90);

// 3. Wall-jump climb: a tall block with a floating pillar in front of it
solid(68, 3, 1, 8); // floating pillar (rows 3-10)
solid(73, 5, 3, 10); // tall block (rows 5-14)
spike(79, 14, 10);
solid(82, 12, 1, 1);
solid(85, 11, 1, 1);

// 4. The Big Pit
ground(91, 95);
abyss(96, 19);
solid(99, 12, 1, 4);
solid(103, 10, 1, 6);
solid(107, 11, 1, 5);
solid(111, 12, 1, 4);
ground(115, 159);

// 5. Spike staircase
spike(119, 14, 26);
solid(121, 13, 2, 1);
solid(126, 11, 2, 1);
solid(131, 10, 1, 1);
solid(135, 9, 2, 1);
solid(140, 11, 1, 1);
solid(146, 13, 2, 2); // final block before the flag area

export const day001: CourseData = {
  id: 'day-001',
  name: 'Opening Day',
  width: W,
  height: H,
  rects,
  spawn: { x: 2, y: 14 },
  checkpoints: [
    { x: 64, y: 14 },
    { x: 92, y: 14 },
    { x: 117, y: 14 },
  ],
  finish: { x: 154, y: 14 },
};
