import { MAX_GHOSTS_PER_PLAYER_PER_DAY, STEP_HZ } from '../sim/constants';
import { placeGhost } from '../sim/ghosts';
import { spawnPlayer, step } from '../sim/physics';
import { Recorder } from '../sim/replay';
import { EV_CHECKPOINT, EV_JUMP, EV_LAND, EV_WALL_JUMP, POSES, type CourseData, type Pose, type PlayerState, type Rect } from '../sim/types';
import { World } from '../sim/world';
import { Input } from './input';
import { Renderer } from './render';
import { clearDay, courseDate, loadDay, loadProfile, randomId, saveDay, saveProfile, type DayProgress } from './storage';
import { UI } from './ui';

type Mode = 'title' | 'playing' | 'posing' | 'finished';

const STEP_MS = 1000 / STEP_HZ;
const POSE_SECONDS = 3;

export class Game {
  private mode: Mode = 'title';
  private world!: World;
  private day!: DayProgress;
  private profile = loadProfile();
  private player!: PlayerState;
  private prev = { x: 0, y: 0 };
  private acc = 0;
  private recorder!: Recorder;
  private runFrames = 0;
  private runDeaths = 0;
  private poseIndex = 0;
  private poseTimer = 0;
  private posePreview: Rect | null = null;
  private mine = new Set<string>();
  private landSpeed = 0;
  private date = courseDate();

  constructor(
    private course: CourseData,
    private renderer: Renderer,
    private input: Input,
    private ui: UI,
  ) {
    this.loadWorld();
    this.poseIndex = Math.max(0, POSES.indexOf(this.profile.lastPose as Pose));
    this.player = spawnPlayer(this.world, -1);
    this.prev = { x: this.player.x, y: this.player.y };
    this.renderer.snapCamera(this.world, this.player);

    ui.onPlay = (nick) => this.start(nick);
    ui.onPosePick = (i) => {
      this.poseIndex = i;
      this.confirmPose();
    };
    ui.onRunAgain = () => this.start(this.profile.nickname);
    ui.onClearGhosts = () => {
      this.day = clearDay(this.course.id, this.date);
      this.loadWorld();
      this.renderer.invalidateGhosts();
      this.ui.showTitle(this.titleInfo());
    };
    ui.showTitle(this.titleInfo());

    renderer.app.ticker.add((t) => this.frame(t.deltaMS));
  }

  private loadWorld(): void {
    this.day = loadDay(this.course.id, this.date);
    this.world = new World(this.course, this.day.ghosts);
    this.mine = new Set(this.day.ghosts.filter((g) => g.owner === this.profile.playerId).map((g) => g.id));
    this.renderer.buildLevel(this.world);
    this.renderer.invalidateGhosts();
  }

  private titleInfo() {
    return {
      courseName: this.course.name,
      date: this.date,
      nickname: this.profile.nickname,
      deaths: this.day.deaths,
      ghosts: this.world.ghosts.length,
      bestFrames: this.day.bestFinishFrames,
    };
  }

  private start(nickname: string): void {
    this.profile.nickname = nickname.trim().slice(0, 16) || 'Anon';
    saveProfile(this.profile);
    // A new day may have started while the page was open.
    if (courseDate() !== this.date) {
      this.date = courseDate();
      this.loadWorld();
    }
    this.runFrames = 0;
    this.runDeaths = 0;
    this.respawn(-1);
    this.mode = 'playing';
    this.ui.showPlaying();
  }

  private respawn(checkpoint: number): void {
    this.player = spawnPlayer(this.world, checkpoint, this.player?.frame ?? 0);
    this.prev = { x: this.player.x, y: this.player.y };
    this.recorder = new Recorder(checkpoint);
    this.acc = 0;
    this.renderer.snapCamera(this.world, this.player);
  }

  private frame(deltaMS: number): void {
    const dt = Math.min(deltaMS, 100) / 1000;
    const pressed = this.input.takePressed();

    if (this.mode === 'playing') {
      this.acc += Math.min(deltaMS, 100);
      while (this.acc >= STEP_MS) {
        this.acc -= STEP_MS;
        this.prev = { x: this.player.x, y: this.player.y };
        const bits = this.input.bits();
        const vyBefore = this.player.vy;
        this.recorder.push(bits);
        step(this.world, this.player, bits);
        this.runFrames++;
        this.handleEvents(vyBefore);
        if (this.player.dead) {
          this.onDeath();
          break;
        }
        if (this.player.finished) {
          this.onFinish();
          break;
        }
      }
      if (pressed.includes('Escape')) {
        this.mode = 'title';
        this.ui.showTitle(this.titleInfo());
      }
      this.ui.updateHud(this.runFrames, this.runDeaths, this.myGhostsLeft());
    } else if (this.mode === 'posing') {
      this.poseTimer -= dt;
      for (const code of pressed) {
        if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Digit4') {
          this.poseIndex = Number(code.slice(5)) - 1;
          this.confirmPose();
          return;
        }
        if (code === 'ArrowLeft' || code === 'KeyA') this.poseIndex = (this.poseIndex + POSES.length - 1) % POSES.length;
        if (code === 'ArrowRight' || code === 'KeyD') this.poseIndex = (this.poseIndex + 1) % POSES.length;
        if (code === 'Space' || code === 'Enter' || code === 'ArrowUp' || code === 'KeyW' || code === 'KeyZ' || code === 'TouchJump') {
          this.confirmPose();
          return;
        }
      }
      this.posePreview = this.canLeaveGhost() ? placeGhost(this.world, this.player, POSES[this.poseIndex]) : null;
      this.ui.updatePose(this.poseIndex, this.poseTimer / POSE_SECONDS, this.canLeaveGhost(), this.posePreview !== null);
      if (this.poseTimer <= 0) this.confirmPose();
    } else if (this.mode === 'finished' || this.mode === 'title') {
      if (this.mode === 'finished' && pressed.some((c) => c === 'Enter' || c === 'KeyR')) {
        this.start(this.profile.nickname);
      }
    }

    const alpha = this.mode === 'playing' ? this.acc / STEP_MS : 1;
    this.renderer.draw(this.world, this.prev, this.player, alpha, dt, {
      mine: this.mine,
      showPlayer: this.mode === 'playing' || this.mode === 'title' || this.mode === 'finished',
      preview: this.mode === 'posing' && this.posePreview ? { rect: this.posePreview, pose: POSES[this.poseIndex] } : null,
    });
  }

  private handleEvents(vyBefore: number): void {
    const s = this.player;
    if (!s.onGround) this.landSpeed = Math.max(0, vyBefore);
    if (s.events & EV_JUMP) this.renderer.onJump(s);
    if (s.events & EV_WALL_JUMP) this.renderer.onWallJump(s);
    if (s.events & EV_LAND) this.renderer.onLand(s, this.landSpeed);
    if (s.events & EV_CHECKPOINT) {
      this.renderer.onCheckpoint(s);
      this.ui.toast('Checkpoint');
    }
  }

  private myGhostsLeft(): number {
    return Math.max(0, MAX_GHOSTS_PER_PLAYER_PER_DAY - this.day.myGhostsPlaced);
  }

  private canLeaveGhost(): boolean {
    return this.myGhostsLeft() > 0;
  }

  private onDeath(): void {
    this.runDeaths++;
    this.day.deaths++;
    this.renderer.onDeath(this.player);
    this.mode = 'posing';
    this.poseTimer = POSE_SECONDS;
    this.ui.showPosePicker(this.poseIndex, this.canLeaveGhost());
  }

  private confirmPose(): void {
    if (this.mode !== 'posing') return;
    const pose = POSES[this.poseIndex];
    this.profile.lastPose = pose;
    saveProfile(this.profile);
    let ghostId: string | null = null;
    if (this.canLeaveGhost()) {
      const r = placeGhost(this.world, this.player, pose);
      if (r) {
        ghostId = randomId();
        const ghost = { ...r, id: ghostId, pose, owner: this.profile.playerId, createdAt: Date.now() };
        this.world.addGhost(ghost);
        this.day.ghosts.push(ghost);
        this.day.myGhostsPlaced++;
        this.mine.add(ghostId);
      }
    }
    this.day.deathRecordings.push({ ghostId, rec: this.recorder.finish() });
    saveDay(this.day);
    this.ui.hidePosePicker();
    this.respawn(this.player.checkpoint);
    this.mode = 'playing';
  }

  private onFinish(): void {
    this.mode = 'finished';
    this.day.finishes++;
    const best = this.day.bestFinishFrames;
    const isBest = best === null || this.runFrames < best;
    if (isBest) this.day.bestFinishFrames = this.runFrames;
    saveDay(this.day);
    this.ui.showFinish({
      frames: this.runFrames,
      deaths: this.runDeaths,
      ghostsPlaced: this.day.myGhostsPlaced,
      isBest,
      bestFrames: this.day.bestFinishFrames!,
      nickname: this.profile.nickname,
    });
  }
}
