// Pure game rules: no rendering, DOM, or audio.
//
// Stair i is one row above stair i-1 and exactly one column to its left or right.
// The player stands on stair `step` facing `facing` (-1 left, +1 right).
// "climb" moves one stair in the facing direction; "turn" flips facing, then moves.
// Moving in a direction where the next stair is not = falling (game over).

const LOOKAHEAD = 40;
const TURN_CHANCE = 0.35;
const COIN_CHANCE = 0.12;
const GAUGE_GAIN_PER_STEP = 0.06;
const BASE_DRAIN = 0.12;
const EXTRA_DRAIN = 0.43;
const DRAIN_GROWTH_STEPS = 350;

// Gauge drained per second. Starts slow and approaches BASE_DRAIN + EXTRA_DRAIN as the score grows.
function drainPerSecond(step) {
  return BASE_DRAIN + EXTRA_DRAIN * (1 - Math.exp(-step / DRAIN_GROWTH_STEPS));
}

export class Game {
  constructor(random = Math.random) {
    this.random = random;
    this.reset();
  }

  reset() {
    this.stairs = [{ col: 0, coin: false }];
    this.lastDirection = this.random() < 0.5 ? -1 : 1;
    this.step = 0;
    this.#extendStairs();
    // Start facing the first stair, so the first move is always a plain climb.
    this.facing = this.stairs[1].col - this.stairs[0].col;
    this.gauge = 1;
    this.coins = 0;
    this.state = 'ready'; // 'ready' | 'playing' | 'over'
    this.overReason = null; // 'fall' | 'timeout'
  }

  get score() {
    return this.step;
  }

  climb() {
    if (this.state === 'over') return null;
    return this.#move();
  }

  turn() {
    if (this.state === 'over') return null;
    this.facing = -this.facing;
    return this.#move();
  }

  update(dt) {
    if (this.state !== 'playing') return null;
    this.gauge -= drainPerSecond(this.step) * dt;
    if (this.gauge > 0) return null;
    this.gauge = 0;
    this.#end('timeout');
    return { type: 'timeout' };
  }

  #move() {
    this.state = 'playing';
    const next = this.stairs[this.step + 1];
    if (next.col - this.stairs[this.step].col !== this.facing) {
      this.#end('fall');
      return { type: 'fall' };
    }
    this.step += 1;
    this.gauge = Math.min(1, this.gauge + GAUGE_GAIN_PER_STEP);
    const coin = next.coin;
    if (coin) {
      next.coin = false;
      this.coins += 1;
    }
    this.#extendStairs();
    return { type: 'step', coin };
  }

  #end(reason) {
    this.state = 'over';
    this.overReason = reason;
  }

  #extendStairs() {
    while (this.stairs.length <= this.step + LOOKAHEAD) {
      if (this.random() < TURN_CHANCE) this.lastDirection = -this.lastDirection;
      const last = this.stairs[this.stairs.length - 1];
      this.stairs.push({ col: last.col + this.lastDirection, coin: this.random() < COIN_CHANCE });
    }
  }
}
