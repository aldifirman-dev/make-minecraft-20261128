// The browser-side interface: shard goal, hearts, clock, gravity pointer, hotbar, crosshair,
// messages, damage vignette, and the title, pause, win and lose screens. It reads a plain snapshot
// of the run and never changes the rules.
import { BLOCKS, HOTBAR, RULES } from './config.js';

const $ = (id) => document.getElementById(id);

function clock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export class Hud {
  constructor() {
    this.root = $('hud');
    this.shardCount = $('shard-count');
    this.hearts = $('hearts');
    this.timer = $('timer');
    this.gravity = $('gravity');
    this.toastEl = $('toast');
    this.vignette = $('vignette');
    this.voidWarn = $('void-warn');
    this.hotbar = $('hotbar');
    this.flipButton = $('flip-btn');
    this.screens = {
      title: $('title-screen'),
      pause: $('pause-screen'),
      win: $('win-screen'),
      lose: $('lose-screen'),
    };
    this.slots = [];
    this.slotIndex = 0;
    this.onSelect = null;
    this.toastTimer = 0;
    this.buildHotbar();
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

  showScreen(name) {
    for (const [key, element] of Object.entries(this.screens)) {
      element.classList.toggle('hidden', key !== name);
    }
    // The HUD stays up while paused so the on-screen flip button can be reached.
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
    if (run.flipped) this.gravity.title = 'Your feet rest on the sky island above';
    this.slotIndex = run.slot;
    this.slots.forEach((slot, index) => {
      const id = HOTBAR[index];
      const count = run.inventory[id] ?? 0;
      slot.root.classList.toggle('active', index === run.slot);
      slot.root.classList.toggle('empty-slot', count <= 0);
      slot.count.textContent = String(count);
    });
  }

  toast(text, hint = '') {
    this.toastEl.innerHTML = hint ? `${text}<span class="hint">${hint}</span>` : text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), 2600);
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
    $('win-score').textContent = String(stats.score);
    $('win-time').textContent = clock(stats.time);
    $('win-hearts').textContent = String(stats.hearts);
    $('win-dug').textContent = String(stats.dug);
    this.showScreen('win');
  }

  showLose(stats) {
    $('lose-shards').textContent = String(stats.shards);
    $('lose-time').textContent = clock(stats.time);
    $('lose-dug').textContent = String(stats.dug);
    this.showScreen('lose');
  }
}
