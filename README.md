# Ghost Terrain

One obstacle course a day for the whole world. When you die, your body freezes in the pose you pick and becomes solid terrain for everyone who plays after you that day.

This is the **week 1 build**: running, jumping and wall-jumping, one hand-made course, death poses, and ghosts saved on your own device. Shared ghosts (Netlify Functions + Supabase) come in week 2.

## Play it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173). To try it on your phone, connect it to the same Wi-Fi and open the "Network" address it prints.

## Controls

- **Keyboard:** arrows or A/D to move, Space / Up / W to jump. Hold jump to go higher. Jump into a wall, then jump again to wall-jump.
- **Phone:** on-screen left/right buttons and a big jump button.
- **When you die:** press 1-4 (or tap) to pick a pose: Plank, Ball, Star or Ladder. Your choice is remembered for next time.
- Esc goes back to the title screen.

## Put it online with Netlify (free)

1. Go to https://app.netlify.com/signup and sign up with your GitHub account.
2. Click **Add new site**, then **Import an existing project**, then **GitHub**.
3. Pick the `Ghost-Terrain` repository. Netlify reads the settings from `netlify.toml`, so leave everything as it is and click **Deploy**.
4. After a minute or two you get a link like `https://something.netlify.app`. Every change merged into `main` updates it automatically, and every pull request gets its own preview link.

No keys or passwords are needed for this step.

## How the code is laid out

| Folder | What's in it |
| --- | --- |
| `src/sim/` | The physics and rules. No graphics, fully deterministic (fixed 60 steps per second), so the server can replay a run later to check it. Movement tuning is all in `constants.ts`. |
| `src/courses/` | Courses as plain data (rectangles of tiles), ready for a level editor later. |
| `src/game/` | Drawing (PixiJS), input, the HTML overlays and saving to this device. |
| `tests/` | Physics tests, plus a search bot that proves the course can be finished with no ghosts. |

```bash
npm test         # run the tests
npm run build    # production build into dist/
```

## Notes on choices made in this build

- **Art is simple shapes for now** (rectangles, circles, a star). Everything is drawn in `src/game/render.ts`, so a real art style can replace it later.
- **Checkpoints:** the course has three. Dying sends you back to the last one you touched.
- **Ghost cap:** each player leaves at most 10 ghosts per day. After that you still respawn, but your body doesn't stay.
- **Collision:** every pose collides as its rectangle (the star's square is shown faintly behind it).
