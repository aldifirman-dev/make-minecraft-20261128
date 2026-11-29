// Ambient music for Flipstone Isles: a slow, generative WebAudio pad with no sound files. Soft
// sine and triangle voices drift through an A-minor pentatonic set, a new chord arriving every
// eleven seconds or so, all of it under a gentle lowpass and at a gain low enough to sit beneath
// the mining and placement sounds. The drift is driven by a small seeded generator, so a session's
// melody is its own but a given seed always walks the same path.
//
// Nothing here starts on its own: Sfx creates one pad after the player's first gesture and hands it
// the shared AudioContext and master gain, so the existing mute silences music and effects together.

/** A minor pentatonic, in semitones above the root. */
const PENTATONIC = [0, 3, 5, 7, 10];
/** A2, low enough to feel like air rather than a tune. */
const ROOT_HZ = 110;
/** Ten notes: the scale across two octaves, the pad's whole vocabulary. */
const VOICING = Array.from({ length: 10 }, (_, index) => {
  const octave = Math.floor(index / PENTATONIC.length);
  return ROOT_HZ * 2 ** (PENTATONIC[index % PENTATONIC.length] / 12 + octave);
});

const SECONDS_PER_CHORD = 11;
const FADE_IN = 4.2;
const FADE_OUT = 5.4;

/** A small deterministic generator, so the pad never repeats but never surprises either. */
function drift(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x9e3779b9) | 0;
    let mixed = Math.imul(state ^ (state >>> 16), 0x21f0aaad);
    mixed = Math.imul(mixed ^ (mixed >>> 15), 0x735a2d97);
    return ((mixed ^ (mixed >>> 15)) >>> 0) / 4294967296;
  };
}

export class AmbientPad {
  /**
   * @param {AudioContext} context the game's one AudioContext
   * @param {AudioNode} output where the pad's own gain sends its sound (the sfx master)
   * @param {number} seed the melody's starting point
   */
  constructor(context, output, seed = 0x51a7e) {
    this.context = context;
    this.output = output;
    this.random = drift(seed);
    this.bus = context.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(output);
    this.filter = context.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 940;
    this.filter.Q.value = 0.4;
    this.filter.connect(this.bus);
    this.voices = new Set();
    this.timer = 0;
    this.playing = false;
    this.degree = 2;
  }

  /** Begin the drift; safe to call while already playing. */
  start() {
    if (this.playing) return;
    this.playing = true;
    const now = this.context.currentTime;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setValueAtTime(Math.max(0.0001, this.bus.gain.value), now);
    this.bus.gain.linearRampToValueAtTime(0.05, now + 3.5);
    this.chord(now + 0.15);
    this.scheduleNext();
  }

  /** Fade the pad out and forget its voices. */
  stop() {
    if (!this.playing) return;
    this.playing = false;
    window.clearTimeout(this.timer);
    this.timer = 0;
    const now = this.context.currentTime;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setValueAtTime(this.bus.gain.value, now);
    this.bus.gain.linearRampToValueAtTime(0.0001, now + 0.7);
    for (const osc of this.voices) {
      try {
        osc.stop(now + 0.8);
      } catch {
        // Already stopped by its own envelope; nothing to do.
      }
    }
    this.voices.clear();
  }

  /** Hold the pad silent without tearing it down (the mute key uses this). */
  setAudible(on) {
    if (!this.playing) return;
    const now = this.context.currentTime;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setTargetAtTime(on ? 0.05 : 0.0001, now, 0.25);
  }

  scheduleNext() {
    if (!this.playing) return;
    this.timer = window.setTimeout(() => {
      if (!this.playing) return;
      this.chord(this.context.currentTime + 0.2);
      this.scheduleNext();
    }, (SECONDS_PER_CHORD + this.random() * 4) * 1000);
  }

  /** One slow chord: a root, a fifth-ish colour and an octave, with a whisper of detune. */
  chord(at) {
    const step = Math.floor(this.random() * 3) - 1;
    this.degree = Math.max(0, Math.min(VOICING.length - 4, this.degree + step));
    const root = this.degree;
    const shape = this.random() < 0.5 ? [0, 2, 4] : [0, 3, 5];
    shape.forEach((offset, voice) => {
      const note = VOICING[Math.min(VOICING.length - 1, root + offset)];
      const level = 0.11 / (voice + 1.2);
      const length = SECONDS_PER_CHORD + 3.5 + this.random() * 2.5;
      this.bloom(note, at + voice * 0.9, length, level, voice === 0 ? 'sine' : 'triangle');
      this.bloom(note * 2.005, at + voice * 0.9 + 0.35, length * 0.82, level * 0.3, 'sine');
    });
    if (this.random() < 0.4) {
      this.bloom(VOICING[0] / 2, at, SECONDS_PER_CHORD + 6, 0.07, 'sine');
    }
  }

  /** A single soft voice that swells in and lets go. */
  bloom(frequency, at, length, level, type) {
    const osc = this.context.createOscillator();
    const env = this.context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, at);
    osc.detune.setValueAtTime((this.random() - 0.5) * 7, at);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(level, at + FADE_IN);
    env.gain.setValueAtTime(level, Math.max(at + FADE_IN + 0.1, at + length - FADE_OUT));
    env.gain.linearRampToValueAtTime(0.0001, at + length);
    osc.connect(env);
    env.connect(this.filter);
    osc.start(at);
    osc.stop(at + length + 0.1);
    this.voices.add(osc);
    osc.addEventListener('ended', () => this.voices.delete(osc));
  }
}

/** The pad for a context, or null when WebAudio is missing. */
export function createAmbientPad(context, output, seed) {
  if (!context || typeof context.createGain !== 'function') return null;
  return new AmbientPad(context, output, seed);
}
