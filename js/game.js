// Pure game rules for one run: no rendering, DOM, audio, or storage.
//
// Stair i is one row above stair i-1 and exactly one column to its left or right.
// The player stands on stair `step` facing `facing` (-1 left, +1 right).
// "climb" moves one stair in the facing direction; "turn" flips facing, then moves.
// Moving where the next stair is not = falling (game over), unless a heart shield absorbs it.
//
// `random` is used only while generating stairs, so the same seeded random function always
// produces the same stairs and items (daily stairs rely on this).

const LOOKAHEAD = 40;
const GAUGE_GAIN_PER_STEP = 0.06;
const BASE_DRAIN = 0.12;
const EXTRA_DRAIN = 0.43;
const DRAIN_GROWTH_STEPS = 350;

const COMBO_WINDOW_SECONDS = 0.5; // max gap between steps that keeps a combo going
export const FEVER_CHARGE_STEPS = 40; // combo steps (outside fever) needed to start a fever
export const FEVER_SECONDS = 3;
const FEVER_COIN_MULTIPLIER = 2;

const ITEM_COINS = { coin: 1, gem: 10 };
const HEART_CHANCE = 0.008;
const HEART_MIN_STEP = 30;
const HEART_DUPLICATE_COINS = 3; // picking up a heart while already holding one
const GEM_CHANCE = 0.006;
const COIN_CHANCE = 0.12;

// The stairs are built from segments; each segment has its own chance of changing direction.
const SEGMENTS = {
  mixed: { turnChance: 0.35, minLength: 10, maxLength: 25 },
  straight: { turnChance: 0.05, minLength: 8, maxLength: 14 },
  zigzag: { turnChance: 0.85, minLength: 6, maxLength: 12 },
};
const PATTERN_MIN_STEP = 50; // below this only "mixed" segments appear

// Gauge drained per second. Starts slow and approaches BASE_DRAIN + EXTRA_DRAIN as the score grows.
function drainPerSecond(step) {
  return BASE_DRAIN + EXTRA_DRAIN * (1 - Math.exp(-step / DRAIN_GROWTH_STEPS));
}

export class Game {
  constructor(random) {
    this.random = random;
    this.stairs = [{ col: 0, item: null }];
    this.direction = random() < 0.5 ? -1 : 1;
    this.segment = null;
    this.segmentLeft = 0;
    this.step = 0;
    this.#extendStairs();
    // Start facing the first stair, so the first move is always a plain climb.
    this.facing = this.stairs[1].col - this.stairs[0].col;
    this.gauge = 1;
    this.coins = 0;
    this.state = 'ready'; // 'ready' | 'playing' | 'over'
    this.overReason = null; // 'fall' | 'timeout'
    this.elapsed = 0; // seconds of play, starting at the first move
    this.lastStepAt = -Infinity;
    this.combo = 0;
    this.maxCombo = 0;
    this.feverCharge = 0;
    this.feverLeft = 0;
    this.fevers = 0;
    this.shield = false;
  }

  get score() {
    return this.step;
  }

  get inFever() {
    return this.feverLeft > 0;
  }

  climb() {
    if (this.state === 'over') return null;
    return this.#move(false);
  }

  turn() {
    if (this.state === 'over') return null;
    this.facing = -this.facing;
    return this.#move(true);
  }

  // Returns { type: 'timeout' } or { type: 'feverEnd' } when that happens during this frame.
  update(dt) {
    if (this.state !== 'playing') return null;
    this.elapsed += dt;
    if (this.combo > 0 && this.elapsed - this.lastStepAt > COMBO_WINDOW_SECONDS) this.#breakCombo();
    // 1) timers
    const wasInFever = this.inFever;
    if (wasInFever) this.feverLeft = Math.max(0, this.feverLeft - dt);
    // 2) a fever only skips the gauge drain
    if (!wasInFever) this.gauge -= drainPerSecond(this.step) * dt;
    // 3) gauge
    if (this.gauge > 0) return wasInFever && !this.inFever ? { type: 'feverEnd' } : null;
    this.gauge = 0;
    this.#end('timeout');
    return { type: 'timeout' };
  }

  #move(turned) {
    this.state = 'playing';
    const next = this.stairs[this.step + 1];
    if (next.col - this.stairs[this.step].col !== this.facing) {
      if (!this.shield) {
        this.#end('fall');
        return { type: 'fall' };
      }
      this.shield = false;
      if (turned) this.facing = -this.facing;
      this.#breakCombo();
      return { type: 'blocked' };
    }

    const keepsCombo = this.elapsed - this.lastStepAt <= COMBO_WINDOW_SECONDS;
    this.combo = keepsCombo ? this.combo + 1 : 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.lastStepAt = this.elapsed;
    this.step += 1;
    this.gauge = Math.min(1, this.gauge + GAUGE_GAIN_PER_STEP);

    let feverStarted = false;
    if (!this.inFever) {
      this.feverCharge = keepsCombo ? this.feverCharge + 1 : 1;
      if (this.feverCharge >= FEVER_CHARGE_STEPS) {
        this.feverCharge = 0;
        this.feverLeft = FEVER_SECONDS;
        this.fevers += 1;
        this.gauge = 1;
        feverStarted = true;
      }
    }

    const item = next.item;
    let coinsGained = 0;
    if (item) {
      next.item = null;
      if (item === 'heart') {
        if (this.shield) {
          coinsGained = HEART_DUPLICATE_COINS;
          this.coins += coinsGained;
        }
        this.shield = true; // at most one heart
      } else {
        coinsGained = ITEM_COINS[item] * (this.inFever ? FEVER_COIN_MULTIPLIER : 1);
        this.coins += coinsGained;
      }
    }
    this.#extendStairs();
    return { type: 'step', item, coinsGained, feverStarted };
  }

  #breakCombo() {
    this.combo = 0;
    if (!this.inFever) this.feverCharge = 0;
  }

  #end(reason) {
    this.state = 'over';
    this.overReason = reason;
    this.feverLeft = 0;
  }

  #extendStairs() {
    while (this.stairs.length <= this.step + LOOKAHEAD) {
      const index = this.stairs.length;
      if (this.segmentLeft === 0) {
        this.segment = SEGMENTS[this.#pickSegment(index)];
        const { minLength, maxLength } = this.segment;
        this.segmentLeft = minLength + Math.floor(this.random() * (maxLength - minLength + 1));
      }
      this.segmentLeft -= 1;
      if (this.random() < this.segment.turnChance) this.direction = -this.direction;
      const last = this.stairs[index - 1];
      this.stairs.push({ col: last.col + this.direction, item: this.#rollItem(index) });
    }
  }

  #pickSegment(index) {
    if (index < PATTERN_MIN_STEP) return 'mixed';
    const r = this.random();
    if (r < 0.6) return 'mixed';
    return r < 0.8 ? 'straight' : 'zigzag';
  }

  #rollItem(index) {
    const r = this.random();
    if (r < HEART_CHANCE) return index >= HEART_MIN_STEP ? 'heart' : 'coin';
    if (r < HEART_CHANCE + GEM_CHANCE) return 'gem';
    if (r < HEART_CHANCE + GEM_CHANCE + COIN_CHANCE) return 'coin';
    return null;
  }
}
