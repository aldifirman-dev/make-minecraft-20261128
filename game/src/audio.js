// Every sound is synthesised on the spot with WebAudio: a muffled thock for mining, a light click
// for placing, a rising whoosh for the gravity flip, a glassy chime for a shard, a dull thud for
// damage, and a short arpeggio for the win. No sound files, no samples.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
  }

  ensure() {
    if (!this.ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.42;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  get now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  tone({ type = 'sine', from, to, start = 0, length = 0.2, gain = 0.3, attack = 0.005 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const t = this.now + start;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to && to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  noise({ start = 0, length = 0.15, gain = 0.3, cutoff = 1200, sweepTo = null, q = 0.8 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const t = this.now + start;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * length));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(cutoff, t);
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, sweepTo), t + length);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    source.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    source.start(t);
    source.stop(t + length + 0.02);
  }

  dig() {
    this.noise({ length: 0.14, gain: 0.5, cutoff: 900, sweepTo: 260 });
    this.tone({ type: 'triangle', from: 170, to: 90, length: 0.12, gain: 0.16 });
  }

  place() {
    this.noise({ length: 0.05, gain: 0.16, cutoff: 2600 });
    this.tone({ type: 'square', from: 520, to: 300, length: 0.06, gain: 0.06 });
  }

  flip(up) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    this.noise({ length: 0.62, gain: 0.3, cutoff: up ? 280 : 2400, sweepTo: up ? 2400 : 260, q: 1.4 });
    this.tone({ type: 'sine', from: up ? 180 : 520, to: up ? 520 : 180, length: 0.5, gain: 0.12 });
  }

  chime() {
    const notes = [880, 1320, 1760];
    notes.forEach((freq, i) => {
      this.tone({ type: 'sine', from: freq, to: freq * 1.004, start: i * 0.055, length: 0.55, gain: 0.14 });
      this.tone({ type: 'triangle', from: freq * 2, to: freq * 2, start: i * 0.055, length: 0.3, gain: 0.045 });
    });
  }

  hurt() {
    this.tone({ type: 'sine', from: 120, to: 48, length: 0.4, gain: 0.4 });
    this.noise({ length: 0.2, gain: 0.25, cutoff: 500, sweepTo: 120 });
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((freq, i) => {
      this.tone({ type: 'triangle', from: freq, to: freq, start: i * 0.12, length: 0.5, gain: 0.16 });
      this.tone({ type: 'sine', from: freq * 2, to: freq * 2, start: i * 0.12, length: 0.4, gain: 0.06 });
    });
  }

  lose() {
    [392, 329.6, 261.6].forEach((freq, i) => {
      this.tone({ type: 'triangle', from: freq, to: freq * 0.99, start: i * 0.16, length: 0.6, gain: 0.15 });
    });
  }
}
