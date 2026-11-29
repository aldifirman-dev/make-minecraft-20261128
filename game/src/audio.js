// Sound for Flipstone Isles, all of it synthesised in the browser: a muffled knock for mining, a
// light tick for placing, an airy sweep for the gravity flip, a glass chime for a shard, a low thud
// for damage, and short arpeggios for the win and the loss. No sound files, no samples, no network.
//
// This module also owns the ambient pad from music.js. It creates one only after the game's first
// gesture (main.js calls startAmbientMusic from the play callback), routes it through the same
// master gain as the effects so one mute silences everything, and fades it out on a win or a loss.
// M anywhere in play toggles the whole mix.

import { createAmbientPad } from './music.js';

const MASTER_LEVEL = 0.46;
const MUSIC_LEVEL = 0.05;

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.pad = null;
    this.muted = false;
    /** Screenshot staging sets this so no browser audio context is opened while it holds a frame. */
    this.silent = false;
    /** Called with the new mute state, so the HUD can say what happened. */
    this.onMuteChange = null;
    this.onMuteKey = (event) => {
      if (event.repeat || event.code !== 'KeyM') return;
      this.toggleMute();
    };
    window.addEventListener('keydown', this.onMuteKey);
  }

  /** Open the audio graph on the first gesture; later calls only wake a suspended context. */
  ensure() {
    if (this.silent) return null;
    if (!this.ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return null;
      this.ctx = new Audio();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : MASTER_LEVEL;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  get now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /** A pitched blip with an exponential envelope. */
  voice({ type = 'sine', from, to, start = 0, length = 0.2, gain = 0.3, attack = 0.006 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const at = this.now + start;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    if (to && to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + length);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(env);
    env.connect(this.master);
    osc.start(at);
    osc.stop(at + length + 0.03);
  }

  /** A filtered burst of noise, optionally swept, for impacts and scoops. */
  hiss({ start = 0, length = 0.15, gain = 0.28, cutoff = 1200, sweepTo = null, q = 0.8 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const at = this.now + start;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * length));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) samples[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(cutoff, at);
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), at + length);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    source.start(at);
    source.stop(at + length + 0.03);
  }

  // ---------------------------------------------------------------- music

  /** The pad the game keeps: created once, after the first gesture that opens the context. */
  ambient() {
    const ctx = this.ensure();
    if (!ctx || !this.master) return null;
    if (!this.pad) {
      this.pad = createAmbientPad(ctx, this.master);
      this.pad.bus.gain.value = MUSIC_LEVEL;
    }
    return this.pad;
  }

  /** Start the slow pad; called when play begins. */
  startAmbientMusic() {
    const pad = this.ambient();
    if (!pad) return false;
    pad.setAudible(!this.muted);
    pad.start();
    return true;
  }

  /** Fade the pad out; called on the win and loss screens, and when leaving play. */
  stopAmbientMusic() {
    if (!this.pad) return;
    this.pad.stop();
  }

  get musicPlaying() {
    return Boolean(this.pad && this.pad.playing);
  }

  // ---------------------------------------------------------------- mute

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.master) {
      this.master.gain.cancelScheduledValues(this.now);
      this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER_LEVEL, this.now, 0.05);
    }
    if (this.pad) this.pad.setAudible(!this.muted);
    if (this.onMuteChange) this.onMuteChange(this.muted);
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // ---------------------------------------------------------------- effects

  dig() {
    this.hiss({ length: 0.15, gain: 0.5, cutoff: 880, sweepTo: 240 });
    this.voice({ type: 'triangle', from: 168, to: 88, length: 0.13, gain: 0.17 });
  }

  place() {
    this.hiss({ length: 0.05, gain: 0.17, cutoff: 2500 });
    this.voice({ type: 'square', from: 500, to: 290, length: 0.07, gain: 0.06 });
  }

  flip(up) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    this.hiss({ length: 0.62, gain: 0.3, cutoff: up ? 270 : 2300, sweepTo: up ? 2300 : 250, q: 1.4 });
    this.voice({ type: 'sine', from: up ? 175 : 500, to: up ? 500 : 175, length: 0.5, gain: 0.12 });
  }

  chime() {
    [820, 1230, 1640].forEach((freq, index) => {
      const at = index * 0.055;
      this.voice({ type: 'sine', from: freq, to: freq * 1.004, start: at, length: 0.55, gain: 0.14 });
      this.voice({ type: 'triangle', from: freq * 2, to: freq * 2, start: at, length: 0.28, gain: 0.04 });
    });
  }

  hurt() {
    this.voice({ type: 'sine', from: 118, to: 46, length: 0.4, gain: 0.4 });
    this.hiss({ length: 0.2, gain: 0.24, cutoff: 480, sweepTo: 110 });
  }

  /** The win arpeggio; the pad steps aside so the ending reads as an ending. */
  win() {
    this.stopAmbientMusic();
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, index) => {
      const at = index * 0.12;
      this.voice({ type: 'triangle', from: freq, to: freq, start: at, length: 0.5, gain: 0.16 });
      this.voice({ type: 'sine', from: freq * 2, to: freq * 2, start: at, length: 0.4, gain: 0.06 });
    });
  }

  /** The losing phrase, and the pad fades with it. */
  lose() {
    this.stopAmbientMusic();
    [392, 329.6, 261.6].forEach((freq, index) => {
      this.voice({ type: 'triangle', from: freq, to: freq * 0.99, start: index * 0.16, length: 0.6, gain: 0.15 });
    });
  }
}
