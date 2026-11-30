import './style.css';
import { day001 } from './courses/day001';
import { Game } from './game/game';
import { Input } from './game/input';
import { Renderer } from './game/render';
import { UI } from './game/ui';

async function boot(): Promise<void> {
  const input = new Input();
  input.bindTouchButton(document.getElementById('t-left')!, 'left');
  input.bindTouchButton(document.getElementById('t-right')!, 'right');
  input.bindTouchButton(document.getElementById('t-jump')!, 'jump');
  const renderer = await Renderer.create(document.getElementById('stage')!);
  const ui = new UI();
  if (document.body.classList.contains('is-touch')) renderer.bottomPad = 130;
  // One course for now. Week 3 picks the course from a daily schedule.
  new Game(day001, renderer, input, ui);
}

boot();
