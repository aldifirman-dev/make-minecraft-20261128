// The browser-side interface: the shard goal, hearts, clock, gravity banner, hotbar, crosshair,
// toast messages, damage vignette, and the title, pause, win and lose screens. It reads a plain
// snapshot of the run and changes no rule; the only input it sends back is a hotbar pick.
import { BLOCKS, HOTBAR } from './config.js';

const byId = (id) => document.getElementById(id);

/** Seconds as mm:ss. */
function clock(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

export class Hud {
  constructor() {
    this.root = byId('hud');
    this.shardCount = byId('shard-count');
    this.hearts = byId('hearts');
    this.timer = byId('timer');
    this.gravity = byId('gravity');
    this.gravBox = byId('grav-box');
    this.toastEl = byId('toast');
    this.vignette = byId('vignette');
    this.voidWarn = byId('void-warn');
    this.hotbar = byId('hotbar');
    this.flipButton = byId('flip-btn');
    this.screens = {
      title: byId('title-screen'),
      pause: byId('pause-screen'),
      win: byId('win-screen'),
      lose: byId('lose-screen'),
    };
    this.slots = [];
    this.onSelect = null;
    this.toastTimer = 0;
    this.hurtTimer = 0;
    this.buildHotbar();
    this.addFootingNote();
    this.addSoundNote();
  }

  buildHotbar() {
    HOTBAR.forEach((id, index) => {
      const block = BLOCKS[id];
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.title = block.name;
      const swatch = document.createElement('div');
      swatch.className = 'swatch';
      swatch.style.background = block.swatch;
      const count = document.createElement('div');
      count.className = 'count';
      const key = document.createElement('div');
      key.className = 'key';
      key.textContent = String(index + 1);
      slot.append(swatch, count, key);
      slot.addEventListener('click', () => {
        if (this.onSelect) this.onSelect(index);
      });
      this.hotbar.append(slot);
      this.slots.push({ root: slot, count });
    });
  }

  /** The line under the gravity pointer that says what the flip means for your feet. */
  addFootingNote() {
    this.footing = document.createElement('div');
    this.footing.id = 'footing';
    this.footing.style.cssText = 'margin-top:4px;font-size:10px;letter-spacing:1.6px;color:#9fb4c2;text-transform:uppercase';
    this.gravBox.append(this.footing);
  }

  /** A quiet reminder that the mix has a key of its own. */
  addSoundNote() {
    this.sound = document.createElement('div');
    this.sound.id = 'sound-note';
    this.sound.style.cssText = 'margin-top:3px;font-size:10px;letter-spacing:1.2px;color:#6f8896';
    this.sound.textContent = 'M · sound';
    this.gravBox.append(this.sound);
  }

  showScreen(name) {
    for (const [screen, element] of Object.entries(this.screens)) {
      element.classList.toggle('hidden', screen !== name);
    }
    // Keep the HUD and the flip button up while paused, so the button stays clickable.
    this.root.classList.toggle('hidden', !['play', 'paused'].includes(name));
    this.flipButton.classList.toggle('hidden', !['play', 'paused'].includes(name));
    if (name !== 'play') {
      this.vignette.classList.remove('on');
      this.voidWarn.classList.remove('on');
      this.toastEl.classList.remove('show');
    }
  }

  update(run) {
    this.shardCount.innerHTML = `${run.shards} <small>/ ${run.goal} sky-shards</small>`;
    let hearts = '';
    for (let i = 0; i < run.maxHearts; i += 1) {
      hearts += i < run.hearts ? '♥' : '<span class="empty">♥</span>';
    }
    this.hearts.innerHTML = hearts;
    this.timer.textContent = clock(run.time);
    this.gravity.classList.toggle('up', run.flipped);
    this.gravity.innerHTML = run.flipped
      ? '<span class="arrow">▲</span> GRAVITY UP'
      : '<span class="arrow">▼</span> GRAVITY DOWN';
    this.gravity.title = run.flipped
      ? 'The sky island is the floor now'
      : 'The isles are the floor';
    this.footing.textContent = run.flipped
      ? 'feet on the turf ceiling · build upside down'
      : 'feet on the isles';
    this.footing.style.color = run.flipped ? '#ff8ad8' : '#9fb4c2';
    this.slots.forEach((slot, index) => {
      const id = HOTBAR[index];
      const count = run.inventory[id] ?? 0;
      slot.root.classList.toggle('active', index === run.slot);
      slot.root.classList.toggle('empty-slot', count <= 0);
      slot.count.textContent = String(count);
    });
  }

  /** A short message above the hotbar, with an optional second line. */
  toast(text, hint = '') {
    this.toastEl.innerHTML = hint ? `${text}<span class="hint">${hint}</span>` : text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), 2800);
  }

  flashHurt() {
    this.vignette.classList.add('on');
    clearTimeout(this.hurtTimer);
    this.hurtTimer = setTimeout(() => this.vignette.classList.remove('on'), 420);
  }

  setVoidWarning(on) {
    this.voidWarn.classList.toggle('on', on);
  }

  showWin(stats) {
    byId('win-score').textContent = String(stats.score);
    byId('win-time').textContent = clock(stats.time);
    byId('win-hearts').textContent = String(stats.hearts);
    byId('win-dug').textContent = String(stats.dug);
    this.showScreen('win');
  }

  showLose(stats) {
    byId('lose-shards').textContent = String(stats.shards);
    byId('lose-time').textContent = clock(stats.time);
    byId('lose-dug').textContent = String(stats.dug);
    this.showScreen('lose');
  }
}

