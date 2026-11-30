import type { Ghost } from '../sim/types';
import type { LifeRecording } from '../sim/replay';

// Week 1: everything is saved on this device only. Week 2 swaps the ghost
// list for the shared snapshot from the server and posts deaths to it.

export interface DayProgress {
  courseId: string;
  date: string;
  ghosts: Ghost[];
  /** Recordings of each death, kept so they can be sent for checking later. */
  deathRecordings: { ghostId: string | null; rec: LifeRecording }[];
  deaths: number;
  myGhostsPlaced: number;
  bestFinishFrames: number | null;
  finishes: number;
}

const PREFIX = 'ghost-terrain:v1:';

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage full or blocked; the game still works for this session.
  }
}

/** Today's date in US Eastern time, when the daily course resets. */
export function courseDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function loadDay(courseId: string, date: string): DayProgress {
  const raw = safeGet(PREFIX + 'day:' + date + ':' + courseId);
  if (raw) {
    try {
      const d = JSON.parse(raw) as DayProgress;
      if (d && Array.isArray(d.ghosts)) return d;
    } catch {
      // fall through to a fresh day
    }
  }
  return {
    courseId,
    date,
    ghosts: [],
    deathRecordings: [],
    deaths: 0,
    myGhostsPlaced: 0,
    bestFinishFrames: null,
    finishes: 0,
  };
}

export function saveDay(d: DayProgress): void {
  // Keep only the latest recordings so storage stays small.
  if (d.deathRecordings.length > 50) d.deathRecordings = d.deathRecordings.slice(-50);
  safeSet(PREFIX + 'day:' + d.date + ':' + d.courseId, JSON.stringify(d));
}

export function clearDay(courseId: string, date: string): DayProgress {
  try {
    localStorage.removeItem(PREFIX + 'day:' + date + ':' + courseId);
  } catch {
    // ignore
  }
  return loadDay(courseId, date);
}

export interface Profile {
  playerId: string;
  nickname: string;
  lastPose: string;
}

export function loadProfile(): Profile {
  const raw = safeGet(PREFIX + 'profile');
  if (raw) {
    try {
      const p = JSON.parse(raw) as Profile;
      if (p.playerId) return p;
    } catch {
      // fall through
    }
  }
  const p: Profile = { playerId: randomId(), nickname: '', lastPose: 'plank' };
  safeSet(PREFIX + 'profile', JSON.stringify(p));
  return p;
}

export function saveProfile(p: Profile): void {
  safeSet(PREFIX + 'profile', JSON.stringify(p));
}

export function randomId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}
