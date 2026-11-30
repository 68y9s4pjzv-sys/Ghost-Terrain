import { IN_JUMP, IN_LEFT, IN_RIGHT } from '../sim/constants';

const LEFT_KEYS = new Set(['ArrowLeft', 'KeyA']);
const RIGHT_KEYS = new Set(['ArrowRight', 'KeyD']);
const JUMP_KEYS = new Set(['Space', 'ArrowUp', 'KeyW', 'KeyZ', 'KeyK']);

/** Collects keyboard, touch and gamepad state into the sim's input bits. */
export class Input {
  private keys = new Set<string>();
  private touch = { left: false, right: false, jump: false };
  /** Single key presses that the game reads once (pose picking, menus). */
  private pressed: string[] = [];

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (LEFT_KEYS.has(e.code) || RIGHT_KEYS.has(e.code) || JUMP_KEYS.has(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.push(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touch = { left: false, right: false, jump: false };
    });
  }

  bindTouchButton(el: HTMLElement, which: 'left' | 'right' | 'jump'): void {
    const set = (v: boolean) => (e: Event) => {
      e.preventDefault();
      this.touch[which] = v;
      el.classList.toggle('down', v);
      if (v && which === 'jump') this.pressed.push('TouchJump');
    };
    el.addEventListener('pointerdown', set(true));
    el.addEventListener('pointerup', set(false));
    el.addEventListener('pointercancel', set(false));
    el.addEventListener('pointerleave', set(false));
  }

  bits(): number {
    let left = this.touch.left;
    let right = this.touch.right;
    let jump = this.touch.jump;
    for (const k of this.keys) {
      if (LEFT_KEYS.has(k)) left = true;
      if (RIGHT_KEYS.has(k)) right = true;
      if (JUMP_KEYS.has(k)) jump = true;
    }
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] ?? 0;
      if (ax < -0.4 || p.buttons[14]?.pressed) left = true;
      if (ax > 0.4 || p.buttons[15]?.pressed) right = true;
      if (p.buttons[0]?.pressed || p.buttons[1]?.pressed) jump = true;
    }
    return (left ? IN_LEFT : 0) | (right ? IN_RIGHT : 0) | (jump ? IN_JUMP : 0);
  }

  /** Key codes pressed since the last call. */
  takePressed(): string[] {
    const p = this.pressed;
    this.pressed = [];
    return p;
  }
}
