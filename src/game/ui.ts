import { MAX_GHOSTS_PER_PLAYER_PER_DAY, STEP_HZ } from '../sim/constants';
import { POSES } from '../sim/types';

const POSE_LABEL: Record<string, string> = {
  plank: 'Plank',
  ball: 'Ball',
  star: 'Star',
  ladder: 'Ladder',
};
const POSE_HINT: Record<string, string> = {
  plank: 'a flat bridge',
  ball: 'a small step',
  star: 'a big chunky block',
  ladder: 'a tall pillar',
};

export function formatTime(frames: number): string {
  const total = frames / STEP_HZ;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error('missing #' + id);
  return el;
}

export interface TitleInfo {
  courseName: string;
  date: string;
  nickname: string;
  deaths: number;
  ghosts: number;
  bestFrames: number | null;
}

export class UI {
  onPlay: (nickname: string) => void = () => {};
  onPosePick: (index: number) => void = () => {};
  onRunAgain: () => void = () => {};
  onClearGhosts: () => void = () => {};

  private title = $('title');
  private hud = $('hud');
  private pose = $('pose');
  private finish = $('finish');
  private touch = $('touch');
  private toastEl = $('toast');
  private nick = $('nick') as HTMLInputElement;
  private poseButtons: HTMLButtonElement[] = [];
  private toastTimer = 0;

  constructor() {
    $('play').addEventListener('click', () => this.onPlay(this.nick.value));
    this.nick.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.onPlay(this.nick.value);
    });
    $('again').addEventListener('click', () => this.onRunAgain());
    $('clear').addEventListener('click', (e) => {
      e.preventDefault();
      this.onClearGhosts();
    });
    const list = $('pose-list');
    POSES.forEach((p, i) => {
      const b = document.createElement('button');
      b.className = 'pose-btn';
      b.innerHTML = `<span class="key">${i + 1}</span><span class="pose-icon pose-${p}"></span><span>${POSE_LABEL[p]}</span>`;
      b.title = POSE_HINT[p];
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.onPosePick(i);
      });
      list.appendChild(b);
      this.poseButtons.push(b);
    });
    const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    document.body.classList.toggle('is-touch', isTouch);
  }

  showTitle(info: TitleInfo): void {
    this.hide(this.hud, this.pose, this.finish, this.touch);
    this.title.hidden = false;
    $('course-name').textContent = info.courseName;
    $('course-date').textContent = new Date(info.date + 'T12:00:00').toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
    if (!this.nick.value) this.nick.value = info.nickname;
    const stats: string[] = [];
    stats.push(`${info.ghosts} ghost${info.ghosts === 1 ? '' : 's'} on the course`);
    if (info.deaths) stats.push(`you died ${info.deaths} time${info.deaths === 1 ? '' : 's'} today`);
    if (info.bestFrames !== null) stats.push(`best ${formatTime(info.bestFrames)}`);
    $('title-stats').textContent = stats.join(' · ');
    setTimeout(() => this.nick.focus(), 0);
  }

  showPlaying(): void {
    this.hide(this.title, this.pose, this.finish);
    this.hud.hidden = false;
    this.touch.hidden = false;
    (document.activeElement as HTMLElement | null)?.blur?.();
  }

  updateHud(frames: number, deaths: number, ghostsLeft: number): void {
    $('hud-time').textContent = formatTime(frames);
    $('hud-deaths').textContent = String(deaths);
    $('hud-ghosts').textContent = `${ghostsLeft}/${MAX_GHOSTS_PER_PLAYER_PER_DAY}`;
  }

  showPosePicker(index: number, canLeaveGhost: boolean): void {
    this.pose.hidden = false;
    this.updatePose(index, 1, canLeaveGhost, true);
  }

  updatePose(index: number, timeLeft: number, canLeaveGhost: boolean, fits: boolean): void {
    this.poseButtons.forEach((b, i) => b.classList.toggle('selected', i === index));
    ($('pose-timer') as HTMLElement).style.transform = `scaleX(${Math.max(0, timeLeft)})`;
    const note = $('pose-note');
    if (!canLeaveGhost) {
      note.textContent = `You've used all ${MAX_GHOSTS_PER_PLAYER_PER_DAY} of today's ghosts. This one won't stay.`;
    } else if (!fits) {
      note.textContent = "No room here, so this one won't stay.";
    } else {
      note.textContent = `Your body becomes ${POSE_HINT[POSES[index]]} for everyone after you.`;
    }
  }

  hidePosePicker(): void {
    this.pose.hidden = true;
  }

  showFinish(r: {
    frames: number;
    deaths: number;
    ghostsPlaced: number;
    isBest: boolean;
    bestFrames: number;
    nickname: string;
  }): void {
    this.hide(this.hud, this.pose, this.touch);
    this.finish.hidden = false;
    $('fin-time').textContent = formatTime(r.frames);
    $('fin-deaths').textContent = String(r.deaths);
    $('fin-ghosts').textContent = String(r.ghostsPlaced);
    $('fin-best').textContent = r.isBest ? 'New personal best!' : `Your best today: ${formatTime(r.bestFrames)}`;
  }

  toast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 1200);
  }

  private hide(...els: HTMLElement[]): void {
    for (const e of els) e.hidden = true;
  }
}
