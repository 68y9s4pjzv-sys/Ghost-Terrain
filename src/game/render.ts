import { Application, Container, Graphics } from 'pixi.js';
import { PLAYER_H, PLAYER_W, TILE } from '../sim/constants';
import type { Ghost, PlayerState, Pose, Rect } from '../sim/types';
import { T_ABYSS, T_SOLID, T_SPIKE, type World } from '../sim/world';

// Simple shapes for now: the art style is still open, so everything is drawn
// from rectangles, circles and polygons and is easy to swap later.

const COLORS = {
  sky: 0x161a33,
  hillFar: 0x1f2547,
  hillNear: 0x272e57,
  solid: 0x3b4374,
  solidTop: 0x7c86c9,
  spike: 0xff5a6e,
  abyss: 0x0b0d1c,
  abyssTop: 0x6b3fa0,
  player: 0x44e0d0,
  playerDark: 0x14313a,
  ghost: 0xdfe4ff,
  ghostMine: 0xffd166,
  ghostEdge: 0x8a93c9,
  flag: 0xffd166,
  checkpointOff: 0x6b729c,
  checkpointOn: 0x6ee7a0,
};

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: number;
}

export class Renderer {
  readonly app: Application;
  private bg = new Graphics();
  private worldLayer = new Container();
  private level = new Graphics();
  private markers = new Graphics();
  private ghostLayer = new Graphics();
  private preview = new Graphics();
  private player = new Graphics();
  private fx = new Graphics();
  private particles: Particle[] = [];
  private camX = 0;
  private camY = 0;
  private shake = 0;
  private scale = 1;
  private squash = 0; // -1 squashed .. +1 stretched
  private ghostCount = -1;
  private checkpointDrawn = -2;
  private time = 0;
  /** Screen pixels reserved at the bottom (touch controls). */
  bottomPad = 0;

  private constructor(app: Application) {
    this.app = app;
    app.stage.addChild(this.bg);
    app.stage.addChild(this.worldLayer);
    this.worldLayer.addChild(this.level, this.markers, this.ghostLayer, this.preview, this.player, this.fx);
  }

  static async create(parent: HTMLElement): Promise<Renderer> {
    const app = new Application();
    await app.init({
      resizeTo: window,
      background: COLORS.sky,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
    });
    parent.appendChild(app.canvas);
    return new Renderer(app);
  }

  /** Draw the static level once. */
  buildLevel(world: World): void {
    const g = this.level;
    g.clear();
    for (let ty = 0; ty < world.rows; ty++) {
      for (let tx = 0; tx < world.cols; tx++) {
        const t = world.tile(tx, ty);
        const x = tx * TILE;
        const y = ty * TILE;
        if (t === T_SOLID) {
          g.rect(x, y, TILE, TILE).fill(COLORS.solid);
          if (world.tile(tx, ty - 1) !== T_SOLID) g.rect(x, y, TILE, 5).fill(COLORS.solidTop);
        } else if (t === T_SPIKE) {
          for (let k = 0; k < 2; k++) {
            const sx = x + k * 16;
            g.poly([sx + 1, y + TILE, sx + 8, y + 12, sx + 15, y + TILE]).fill(COLORS.spike);
          }
        } else if (t === T_ABYSS) {
          g.rect(x, y, TILE, TILE).fill(COLORS.abyss);
          if (world.tile(tx, ty - 1) !== T_ABYSS) g.rect(x, y, TILE, 3).fill(COLORS.abyssTop);
        }
      }
    }
    // Extend each column's bottom tile downward so the view can scroll below the level.
    for (let tx = 0; tx < world.cols; tx++) {
      const t = world.tile(tx, world.rows - 1);
      if (t === T_SOLID || t === T_ABYSS) {
        g.rect(tx * TILE, world.heightPx, TILE, TILE * 12).fill(t === T_SOLID ? COLORS.solid : COLORS.abyss);
      }
    }
    // Finish flag
    const f = world.finishRect;
    g.rect(f.x + 4, f.y - 20, 4, f.h + 20).fill(0xe9ecff);
    g.poly([f.x + 8, f.y - 20, f.x + 44, f.y - 8, f.x + 8, f.y + 4]).fill(COLORS.flag);
    this.checkpointDrawn = -2;
  }

  private drawCheckpoints(world: World, reached: number): void {
    if (reached === this.checkpointDrawn) return;
    this.checkpointDrawn = reached;
    const g = this.markers;
    g.clear();
    world.checkpointRects.forEach((r, i) => {
      const on = i <= reached;
      g.rect(r.x + 14, r.y + 12, 4, r.h - 12).fill(0xc9cdea);
      g.poly([r.x + 18, r.y + 12, r.x + 38, r.y + 20, r.x + 18, r.y + 28]).fill(
        on ? COLORS.checkpointOn : COLORS.checkpointOff,
      );
    });
  }

  private drawGhosts(world: World, mine: Set<string>): void {
    if (world.ghosts.length === this.ghostCount) return;
    this.ghostCount = world.ghosts.length;
    const g = this.ghostLayer;
    g.clear();
    for (const gh of world.ghosts) drawGhostShape(g, gh, gh.pose, mine.has(gh.id) ? COLORS.ghostMine : COLORS.ghost, 1);
  }

  /** Force a ghost redraw (after a reset). */
  invalidateGhosts(): void {
    this.ghostCount = -1;
  }

  onJump(s: PlayerState): void {
    this.squash = 0.35;
    this.dust(s.x + PLAYER_W / 2, s.y + PLAYER_H, 6);
  }

  onLand(s: PlayerState, impact: number): void {
    this.squash = -Math.min(0.45, 0.12 + impact * 0.03);
    this.dust(s.x + PLAYER_W / 2, s.y + PLAYER_H, 4 + Math.floor(impact / 2));
  }

  onWallJump(s: PlayerState): void {
    this.squash = 0.25;
    const side = s.facing > 0 ? s.x : s.x + PLAYER_W;
    this.dust(side, s.y + PLAYER_H / 2, 6);
  }

  onDeath(s: PlayerState): void {
    this.shake = 10;
    const cx = s.x + PLAYER_W / 2;
    const cy = s.y + PLAYER_H / 2;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const sp = 2 + Math.random() * 4;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 2,
        life: 0,
        max: 30 + Math.random() * 20,
        size: 3 + Math.random() * 3,
        color: i % 2 ? COLORS.player : 0xffffff,
      });
    }
  }

  onCheckpoint(s: PlayerState): void {
    for (let i = 0; i < 12; i++) {
      this.particles.push({
        x: s.x + PLAYER_W / 2,
        y: s.y,
        vx: (Math.random() - 0.5) * 4,
        vy: -2 - Math.random() * 3,
        life: 0,
        max: 40,
        size: 3,
        color: COLORS.checkpointOn,
      });
    }
  }

  private dust(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y,
        vx: (Math.random() - 0.5) * 2.5,
        vy: -Math.random() * 1.5,
        life: 0,
        max: 18 + Math.random() * 10,
        size: 2 + Math.random() * 3,
        color: 0xb8bfe8,
      });
    }
  }

  snapCamera(world: World, s: PlayerState): void {
    this.updateScale(world);
    const { tx, ty } = this.cameraTarget(world, s.x, s.y, 0);
    this.camX = tx;
    this.camY = ty;
  }

  private updateScale(_world: World): void {
    const h = this.app.screen.height;
    const w = this.app.screen.width;
    // Aim for about 13 tiles of height, but always show at least 12 tiles of
    // width (phones in portrait) and don't zoom out too far on wide screens.
    const byHeight = h / (13 * TILE);
    const byWidth = w / (12 * TILE);
    const widest = w / (30 * TILE);
    this.scale = Math.max(widest, Math.min(byHeight, byWidth));
  }

  private cameraTarget(world: World, px: number, py: number, vx: number): { tx: number; ty: number } {
    const viewW = this.app.screen.width / this.scale;
    const viewH = this.app.screen.height / this.scale;
    let tx = px + PLAYER_W / 2 - viewW / 2 + vx * 14;
    let ty = py + PLAYER_H / 2 - viewH * 0.5;
    tx = Math.max(0, Math.min(world.widthPx - viewW, tx));
    // Let the view scroll a little below the level so on-screen buttons
    // never cover the player.
    const bottom = world.heightPx + this.bottomPad / this.scale;
    ty = Math.max(Math.min(0, bottom - viewH), Math.min(bottom - viewH, ty));
    return { tx, ty };
  }

  /**
   * Render a frame. `alpha` blends between the previous and current sim
   * positions so movement stays smooth on 120Hz screens.
   */
  draw(
    world: World,
    prev: { x: number; y: number },
    s: PlayerState,
    alpha: number,
    dt: number,
    opts: { mine: Set<string>; showPlayer: boolean; preview: { rect: Rect; pose: Pose } | null },
  ): void {
    this.time += dt;
    this.updateScale(world);
    this.drawGhosts(world, opts.mine);
    this.drawCheckpoints(world, s.checkpoint);

    const px = prev.x + (s.x - prev.x) * alpha;
    const py = prev.y + (s.y - prev.y) * alpha;

    // Camera follows with a little lag and looks ahead in the run direction.
    const { tx, ty } = this.cameraTarget(world, px, py, s.vx);
    const k = 1 - Math.pow(0.0008, dt);
    this.camX += (tx - this.camX) * k;
    this.camY += (ty - this.camY) * Math.min(1, k * 0.8);
    let sx = 0;
    let sy = 0;
    if (this.shake > 0.1) {
      sx = (Math.random() - 0.5) * this.shake;
      sy = (Math.random() - 0.5) * this.shake;
      this.shake *= Math.pow(0.02, dt);
    }
    this.worldLayer.scale.set(this.scale);
    this.worldLayer.position.set(Math.round((-this.camX + sx) * this.scale), Math.round((-this.camY + sy) * this.scale));

    this.drawBackground();

    // Player with squash and stretch
    const p = this.player;
    p.clear();
    if (opts.showPlayer) {
      this.squash *= Math.pow(0.0005, dt);
      const st = this.squash;
      const w = PLAYER_W * (1 - st * 0.45);
      const h = PLAYER_H * (1 + st * 0.55);
      const x = px + (PLAYER_W - w) / 2;
      const y = py + PLAYER_H - h;
      p.roundRect(x, y, w, h, 7).fill(COLORS.player);
      const eyeY = y + h * 0.32;
      const look = s.facing * 3;
      const ex = x + w / 2 + look;
      p.rect(ex - 6, eyeY, 4, 7).fill(COLORS.playerDark);
      p.rect(ex + 3, eyeY, 4, 7).fill(COLORS.playerDark);
    }

    // Pose preview while choosing how to die
    const pr = this.preview;
    pr.clear();
    if (opts.preview) {
      const pulse = 0.55 + 0.3 * Math.sin(this.time * 8);
      drawGhostShape(pr, { ...opts.preview.rect, pose: opts.preview.pose }, opts.preview.pose, COLORS.ghostMine, pulse);
    }

    // Particles
    const fx = this.fx;
    fx.clear();
    const steps = dt * 60;
    this.particles = this.particles.filter((q) => {
      q.life += steps;
      q.x += q.vx * steps;
      q.y += q.vy * steps;
      q.vy += 0.15 * steps;
      const a = 1 - q.life / q.max;
      if (a <= 0) return false;
      fx.rect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size).fill({ color: q.color, alpha: a });
      return true;
    });
  }

  private drawBackground(): void {
    const g = this.bg;
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    g.clear();
    g.rect(0, 0, w, h).fill(COLORS.sky);
    // Two parallax hill bands made of simple bumps.
    const bands: [number, number, number, number][] = [
      [COLORS.hillFar, 0.15, h * 0.55, 160],
      [COLORS.hillNear, 0.35, h * 0.7, 110],
    ];
    for (const [color, par, base, size] of bands) {
      const off = -((this.camX * this.scale * par) % (size * 2));
      const pts: number[] = [0, h];
      for (let x = off - size * 2; x < w + size * 2; x += size) {
        const bump = ((Math.floor((x - off) / size) * 7919) % 5) * 12;
        pts.push(x, base - bump, x + size / 2, base - size * 0.45 - bump);
      }
      pts.push(w, base, w, h);
      g.poly(pts).fill(color);
    }
  }
}

/** Draws a frozen ghost body. Collision is always its bounding box. */
export function drawGhostShape(
  g: Graphics,
  r: Rect & { pose?: Pose } | Ghost,
  pose: Pose,
  color: number,
  alpha: number,
): void {
  const { x, y, w, h } = r;
  const edge = { width: 2, color: COLORS.ghostEdge, alpha };
  const fill = { color, alpha };
  const dark = { color: 0x2a2f55, alpha };
  if (pose === 'ball') {
    g.circle(x + w / 2, y + h / 2, w / 2).fill(fill).stroke(edge);
    xEyes(g, x + w / 2, y + h * 0.42, 5, dark);
  } else if (pose === 'plank') {
    g.roundRect(x, y, w, h, 6).fill(fill).stroke(edge);
    xEyes(g, x + w - 14, y + h / 2, 4, dark);
    // little arms and feet so it reads as a body lying flat
    g.rect(x + 6, y - 3, 3, 3).fill(fill);
    g.rect(x + w * 0.45, y - 3, 3, 3).fill(fill);
  } else if (pose === 'star') {
    const cx = x + w / 2;
    const cy = y + h / 2;
    const pts: number[] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? w / 2 : w / 4.2;
      pts.push(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    // The hitbox is the full square, so show a faint square behind the star.
    g.roundRect(x, y, w, h, 8).fill({ color, alpha: alpha * 0.22 });
    g.poly(pts).fill(fill).stroke(edge);
    xEyes(g, cx, cy - 2, 4, dark);
  } else {
    g.roundRect(x, y, w, h, 6).fill(fill).stroke(edge);
    for (let yy = y + 16; yy < y + h - 6; yy += 16) g.rect(x + 3, yy, w - 6, 3).fill(dark);
    xEyes(g, x + w / 2, y + 8, 3.5, dark);
  }
}

function xEyes(g: Graphics, cx: number, cy: number, s: number, style: { color: number; alpha: number }): void {
  const stroke = { width: 2, color: style.color, alpha: style.alpha };
  for (const dx of [-s - 1, s + 1]) {
    const ex = cx + dx;
    g.moveTo(ex - s / 2, cy - s / 2).lineTo(ex + s / 2, cy + s / 2).stroke(stroke);
    g.moveTo(ex + s / 2, cy - s / 2).lineTo(ex - s / 2, cy + s / 2).stroke(stroke);
  }
}
