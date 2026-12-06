// Short synthesized sound effects (Web Audio), so no audio files are needed.
// Browsers only allow audio after a user gesture, so call unlock() from an input handler.
// Sounds scheduled while the context is still resuming play once it is running.

const STEP_BASE_HZ = 520;
const STEP_MAX_SEMITONES = 15; // the step sound rises one semitone per combo step, up to this

export class Sfx {
  constructor() {
    this.context = null;
  }

  unlock() {
    if (!this.context) {
      const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContextClass) return;
      this.context = new AudioContextClass();
    }
    if (this.context.state === 'suspended') this.context.resume();
  }

  step(combo) {
    const freq = STEP_BASE_HZ * 2 ** (Math.min(Math.max(combo - 1, 0), STEP_MAX_SEMITONES) / 12);
    this.#tone({ from: freq, to: freq * 1.45, duration: 0.06, type: 'square', volume: 0.04 });
  }

  coin() {
    this.#tone({ from: 990, to: 990, duration: 0.05, type: 'square', volume: 0.035 });
    this.#tone({ from: 1320, to: 1320, duration: 0.1, type: 'square', volume: 0.035, delay: 0.05 });
  }

  gem() {
    this.#arpeggio([1047, 1319, 1568, 2093], 0.05, 'square', 0.035);
  }

  heart() {
    this.#arpeggio([659, 880, 1109], 0.07, 'triangle', 0.08);
  }

  shieldBreak() {
    this.#tone({ from: 300, to: 120, duration: 0.18, type: 'square', volume: 0.06 });
    this.#tone({ from: 1200, to: 1500, duration: 0.15, type: 'triangle', volume: 0.06, delay: 0.12 });
  }

  feverStart() {
    this.#tone({ from: 300, to: 1200, duration: 0.35, type: 'sawtooth', volume: 0.04 });
    this.#arpeggio([784, 988, 1175, 1568], 0.07, 'square', 0.04, 0.3);
  }

  feverEnd() {
    this.#tone({ from: 900, to: 300, duration: 0.3, type: 'triangle', volume: 0.06 });
  }

  milestone() {
    this.#arpeggio([523, 659, 784, 1047, 1319], 0.08, 'square', 0.04);
  }

  overtake() {
    this.#arpeggio([880, 1175], 0.09, 'triangle', 0.09);
  }

  heartbeat() {
    this.#tone({ from: 90, to: 50, duration: 0.12, type: 'sine', volume: 0.35 });
    this.#tone({ from: 80, to: 45, duration: 0.12, type: 'sine', volume: 0.25, delay: 0.16 });
  }

  fail() {
    this.#tone({ from: 420, to: 70, duration: 0.6, type: 'sawtooth', volume: 0.06 });
  }

  record() {
    this.#arpeggio([523, 659, 784, 1047], 0.12, 'triangle', 0.08);
  }

  reward() {
    this.#arpeggio([784, 1047, 1319], 0.09, 'square', 0.035);
  }

  #arpeggio(freqs, gap, type, volume, delay = 0) {
    freqs.forEach((freq, i) => {
      this.#tone({ from: freq, to: freq, duration: gap * 1.4, type, volume, delay: delay + i * gap });
    });
  }

  #tone({ from, to, duration, type, volume, delay = 0 }) {
    const ctx = this.context;
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }
}
