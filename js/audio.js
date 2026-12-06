// Short synthesized sound effects (Web Audio), so no audio files are needed.
// Browsers only allow audio after a user gesture, so call unlock() from an input handler.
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

  step() {
    this.#tone({ from: 520, to: 760, duration: 0.06, type: 'square', volume: 0.04 });
  }

  coin() {
    this.#tone({ from: 990, to: 990, duration: 0.06, type: 'square', volume: 0.04 });
    this.#tone({ from: 1320, to: 1320, duration: 0.12, type: 'square', volume: 0.04, delay: 0.06 });
  }

  fail() {
    this.#tone({ from: 420, to: 70, duration: 0.6, type: 'sawtooth', volume: 0.06 });
  }

  record() {
    [523, 659, 784, 1047].forEach((freq, i) => {
      this.#tone({ from: freq, to: freq, duration: 0.14, type: 'triangle', volume: 0.08, delay: i * 0.12 });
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
