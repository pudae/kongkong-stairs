// Pure game rules for one run: no rendering, DOM, audio, or storage.
//
// Stair i is one row above stair i-1 and exactly one column to its left or right.
// The player stands on stair `step` facing `facing` (-1 left, +1 right).
// "climb" moves one stair in the facing direction; "turn" flips facing, then moves.
// Moving where the next stair is not = falling (game over), unless a heart shield absorbs it.
//
// `random` is used only while generating stairs, so the same seeded random function always
// produces the same stairs and items (daily stairs rely on this).

import { RANKING_MODES } from './characters.js';
import { floorRandom, xr } from './random.js';

const LOOKAHEAD = 40;
const GAUGE_GAIN_PER_STEP = 0.06;
const GAUGE_BONUS_GAIN_PER_STEP = 0.07; // gaugeBonus ability
const COIN_BONUS_RATE = 0.1; // coinBonus ability: +10% of the run's coins, rounded down, at game over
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

// M2 items: placed only on floors whose item roll was empty, using the per-floor hash RNG (stair.extra).
const EXTRA_MIN_STEP = 30;
const MAGNET_CHANCE = 0.01;
const CLOCK_CHANCE = 0.015;
const ROCKET_CHANCE = 0.005;
const MAGNET_SECONDS = 3;
const MAGNET_RANGE = 5;
const CLOCK_GAUGE = 0.3;
const CLOCK_FEVER_COINS = 3;
const ROCKET_SECONDS = 0.5;
const ROCKET_FLOORS = 5;
const ROCKET_COMBO = 5;
const NEAR_MISS_LOW = 0.1;
const NEAR_MISS_RECOVER = 0.25;
const NEAR_MISS_COINS = 5;

// M3 special stairs: one kind per floor at most, rolled on the 2nd value of xr(floor) (stair.special).
const SPECIAL_MIN_STEP = 50;
const GOLD_CHANCE = 0.03;
const CRUMBLE_CHANCE = 0.04;
const GOLD_COIN_MULTIPLIER = 3;
export const CRUMBLE_SECONDS = 0.8;

// M3 boss floors: every BOSS_FLOORS-th floor doubles the gauge drain for BOSS_SECONDS.
const BOSS_FLOORS = 100;
export const BOSS_SECONDS = 10;
const BOSS_DRAIN_MULTIPLIER = 2;
const BOSS_CLEAR_COINS = 10;
const TIMER_EPSILON = 1e-9; // float leftovers from summing frame times count as 0

// The stairs are built from segments; each segment has its own chance of changing direction.
const SEGMENTS = {
  mixed: { turnChance: 0.35, minLength: 10, maxLength: 25 },
  straight: { turnChance: 0.05, minLength: 8, maxLength: 14 },
  zigzag: { turnChance: 0.85, minLength: 6, maxLength: 12 },
};
const PATTERN_MIN_STEP = 50; // below this only "mixed" segments appear

// M5 weekly challenge rules (week number % 3). Only used in mode 'weekly'.
export const WEEKLY_RULES = [
  { id: 'straight', title: '직진만', segment: 'straight' },
  { id: 'zigzag', title: '지그재그만', segment: 'zigzag' },
  { id: 'drain', title: '시간 감소 ×1.5', drainMultiplier: 1.5 },
];

// M5 ghost: per-floor time deltas (integer ms from the previous floor), at most GHOST_MAX_FLOORS.
export const GHOST_MAX_FLOORS = 3000;

// Floor the ghost has reached after elapsedMs of play.
export function ghostFloorAt(deltas, elapsedMs) {
  let total = 0;
  let floor = 0;
  for (const delta of deltas) {
    total += delta;
    if (total > elapsedMs) break;
    floor += 1;
  }
  return floor;
}

// M5 revive: once per run, paid from the player's saved coins, never in ranking modes.
export const REVIVE_COST = 30;
export const REVIVE_SECONDS = 5;
const REVIVE_GAUGE = 0.5;

export function canRevive(game, mode, walletCoins) {
  return game.state === 'over' && !game.revived && !RANKING_MODES.includes(mode) && walletCoins >= REVIVE_COST;
}

// Gauge drained per second. Starts slow and approaches BASE_DRAIN + EXTRA_DRAIN as the score grows.
function drainPerSecond(step) {
  return BASE_DRAIN + EXTRA_DRAIN * (1 - Math.exp(-step / DRAIN_GROWTH_STEPS));
}

export class Game {
  // seed: text for the per-floor RNG of new items; without it no new items appear.
  // ability: character ability id (see characters.js abilityFor) or null.
  // options.rule: a WEEKLY_RULES entry (weekly mode); options.ghost: saved deltas[] to race against.
  constructor(random, seed = null, ability = null, options = {}) {
    this.random = random;
    this.rule = options.rule ?? null;
    this.ghost = Array.isArray(options.ghost) && options.ghost.length > 0 ? options.ghost : null;
    this.ghostAhead = false;
    this.ghostPassed = false;
    this.floorDeltas = [];
    this.lastFloorAt = 0;
    this.revived = false;
    this.seed = seed;
    this.ability = ability;
    this.gaugeGain = ability === 'gaugeBonus' ? GAUGE_BONUS_GAIN_PER_STEP : GAUGE_GAIN_PER_STEP;
    this.abilityCoins = 0; // coinBonus coins added at game over
    this.stairs = [{ col: 0, item: null, extra: null, special: null }];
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
    this.shield = ability === 'startShield';
    this.magnetLeft = 0;
    this.rocketLeft = 0;
    this.rocketFloorsLeft = 0;
    this.rocketProgress = 0;
    this.rocketsUsed = 0;
    this.nearMisses = 0;
    this.nearMissArmed = false;
    this.crumbleLeft = 0; // > 0 while standing on a crumbling stair
    this.bossLeft = 0;
    this.bossClears = 0;
    this.pending = []; // extra events (item effects, magnet pickups, rocket steps, near misses)
  }

  // Returns and clears the extra events queued since the last call.
  takeEvents() {
    const events = this.pending;
    this.pending = [];
    return events;
  }

  get inRocket() {
    return this.rocketFloorsLeft > 0;
  }

  get score() {
    return this.step;
  }

  get ghostFloor() {
    return this.ghost ? ghostFloorAt(this.ghost, Math.round(this.elapsed * 1000)) : 0;
  }

  // Continue after a fall or timeout on the same floor (see canRevive; the caller pays the coins).
  revive() {
    if (this.state !== 'over' || this.revived) return null;
    this.revived = true;
    this.coins -= this.abilityCoins; // coinBonus is applied again on the final game over
    this.abilityCoins = 0;
    this.state = 'playing';
    this.overReason = null;
    this.stairs[this.step].special = null; // a crumbled stair is restored
    this.crumbleLeft = 0;
    this.facing = this.stairs[this.step + 1].col - this.stairs[this.step].col;
    this.gauge = REVIVE_GAUGE;
    this.nearMissArmed = false;
    this.#breakCombo();
    this.feverCharge = 0;
    this.lastStepAt = this.elapsed;
    const event = { type: 'revive', index: this.step };
    this.pending.push(event);
    return event;
  }

  get inBoss() {
    return this.bossLeft > 0;
  }

  get inFever() {
    return this.feverLeft > 0;
  }

  climb() {
    if (this.state === 'over' || this.inRocket) return null;
    return this.#move(false);
  }

  turn() {
    if (this.state === 'over' || this.inRocket) return null;
    this.facing = -this.facing;
    return this.#move(true);
  }

  // Returns { type: 'timeout' }, { type: 'fall' } (crumbled stair) or { type: 'feverEnd' }
  // when that happens during this frame.
  update(dt) {
    if (this.state !== 'playing') return null;
    this.elapsed += dt;
    if (this.combo > 0 && this.elapsed - this.lastStepAt > COMBO_WINDOW_SECONDS) this.#breakCombo();
    // 1) timers (boss and crumbling stairs keep running during a fever)
    if (this.crumbleLeft > 0 && this.#advanceCrumble(dt)) return { type: 'fall' };
    const wasInBoss = this.inBoss;
    if (wasInBoss) this.#advanceBoss(dt);
    const wasInFever = this.inFever;
    if (wasInFever) this.feverLeft = Math.max(0, this.feverLeft - dt);
    const wasInRocket = this.inRocket;
    if (wasInRocket) this.#advanceRocket(dt);
    if (this.magnetLeft > 0) {
      this.magnetLeft = Math.max(0, this.magnetLeft - dt);
      this.#magnetPull();
    }
    // 2) a fever (or a rocket ride) only skips the gauge drain
    if (!wasInFever && !wasInRocket) {
      this.gauge -= drainPerSecond(this.step) * dt * (wasInBoss ? BOSS_DRAIN_MULTIPLIER : 1)
        * (this.rule?.drainMultiplier ?? 1);
    }
    this.#checkGhost();
    // 3) gauge
    this.#checkNearMiss();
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
    this.gauge = Math.min(1, this.gauge + this.gaugeGain);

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
    const coinsGained = this.#collect(next);
    this.#extendStairs();
    this.crumbleLeft = 0; // left the previous stair in time
    if (next.special === 'crumble') {
      this.crumbleLeft = CRUMBLE_SECONDS;
      this.pending.push({ type: 'crumbleStart', index: this.step, seconds: CRUMBLE_SECONDS });
    }
    this.#afterStep();
    return { type: 'step', item, coinsGained, feverStarted };
  }

  // Picks up the stair's item (coin/gem/heart); new items are applied as events. Returns coins gained.
  #collect(stair) {
    const item = stair.item;
    let coinsGained = 0;
    const gold = stair.special === 'gold';
    if (gold) stair.special = null; // paid out once
    if (item) {
      stair.item = null;
      if (item === 'heart') {
        if (this.shield) {
          coinsGained = HEART_DUPLICATE_COINS;
          this.coins += coinsGained;
        }
        this.shield = true; // at most one heart
      } else {
        coinsGained = this.#coinValue(item) * (gold ? GOLD_COIN_MULTIPLIER : 1);
        this.coins += coinsGained;
      }
    }
    if (gold) this.pending.push({ type: 'goldStair', index: this.stairs.indexOf(stair), coinsGained });
    if (stair.extra) {
      const extra = stair.extra;
      stair.extra = null;
      this.#useExtra(extra);
    }
    return coinsGained;
  }

  #coinValue(item) {
    return ITEM_COINS[item] * (this.inFever ? FEVER_COIN_MULTIPLIER : 1);
  }

  #useExtra(extra) {
    if (extra === 'magnet') {
      this.magnetLeft = MAGNET_SECONDS;
      this.pending.push({ type: 'itemMagnet', seconds: MAGNET_SECONDS });
    } else if (extra === 'clock') {
      if (this.inFever) {
        this.coins += CLOCK_FEVER_COINS;
        this.pending.push({ type: 'itemClock', gauge: 0, coinsGained: CLOCK_FEVER_COINS });
      } else {
        const before = this.gauge;
        this.gauge = Math.min(1, this.gauge + CLOCK_GAUGE);
        this.pending.push({ type: 'itemClock', gauge: this.gauge - before, coinsGained: 0 });
      }
    } else if (extra === 'rocket') {
      this.rocketsUsed += 1;
      this.rocketFloorsLeft = ROCKET_FLOORS; // a rocket picked up mid-ride restarts the 5 floors
      this.rocketProgress = 0;
      this.rocketLeft = ROCKET_SECONDS;
      this.combo += ROCKET_COMBO;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.pending.push({ type: 'itemRocket', floors: ROCKET_FLOORS });
    }
  }

  // Rocket: ROCKET_FLOORS floors spread evenly over ROCKET_SECONDS, no direction check.
  #advanceRocket(dt) {
    this.rocketLeft = Math.max(0, this.rocketLeft - dt);
    this.rocketProgress += dt;
    const interval = ROCKET_SECONDS / ROCKET_FLOORS;
    while (this.inRocket && (this.rocketProgress >= interval || this.rocketLeft === 0)) {
      this.rocketProgress = Math.max(0, this.rocketProgress - interval);
      this.rocketFloorsLeft -= 1;
      const next = this.stairs[this.step + 1];
      this.step += 1;
      this.facing = next.col - this.stairs[this.step - 1].col;
      const item = next.item;
      const coinsGained = this.#collect(next);
      this.#extendStairs();
      this.crumbleLeft = 0; // crumbling stairs on the rocket path are ignored
      this.pending.push({ type: 'rocketStep', item, coinsGained, last: !this.inRocket });
      this.#afterStep();
    }
    // Keep the combo alive after landing.
    this.lastStepAt = this.elapsed;
  }

  // Boss timer: runs during fevers and rockets too; only the drain itself follows the fever rule.
  #advanceBoss(dt) {
    this.bossLeft = Math.max(0, this.bossLeft - dt);
    if (this.bossLeft > TIMER_EPSILON) return;
    this.bossLeft = 0;
    this.bossClears += 1;
    this.coins += BOSS_CLEAR_COINS;
    this.pending.push({ type: 'bossClear', coinsGained: BOSS_CLEAR_COINS });
  }

  // Crumbling stair: not left within CRUMBLE_SECONDS = fall. A heart is used instead: the player
  // stays on the same stair (no automatic move), which is restored to a normal stair.
  // Returns true when the run ended.
  #advanceCrumble(dt) {
    this.crumbleLeft = Math.max(0, this.crumbleLeft - dt);
    if (this.crumbleLeft > TIMER_EPSILON) return false;
    this.crumbleLeft = 0;
    if (!this.shield) {
      this.#end('fall');
      return true;
    }
    this.shield = false;
    this.stairs[this.step].special = null;
    this.#breakCombo();
    this.pending.push({ type: 'crumbleSaved', index: this.step });
    return false;
  }

  #afterStep() {
    if (this.floorDeltas.length < GHOST_MAX_FLOORS) {
      const now = Math.round(this.elapsed * 1000);
      this.floorDeltas.push(now - this.lastFloorAt);
      this.lastFloorAt = now;
    }
    this.#checkGhost();
    if (this.step % BOSS_FLOORS === 0) {
      this.bossLeft = BOSS_SECONDS; // a new boss floor during a boss restarts the timer
      this.pending.push({ type: 'bossStart', floor: this.step, seconds: BOSS_SECONDS });
    }
    if (this.magnetLeft > 0) this.#magnetPull();
    this.#checkNearMiss();
  }

  // Magnet: coins and gems on the next MAGNET_RANGE floors are collected at once.
  #magnetPull() {
    for (let i = this.step + 1; i <= this.step + MAGNET_RANGE; i++) {
      const stair = this.stairs[i];
      if (stair.item !== 'coin' && stair.item !== 'gem') continue;
      const item = stair.item;
      stair.item = null;
      // Same reward as stepping on it: a gold stair's x3 applies to its coin/gem here too.
      const gold = stair.special === 'gold';
      if (gold) stair.special = null; // paid out once
      const coinsGained = this.#coinValue(item) * (gold ? GOLD_COIN_MULTIPLIER : 1);
      this.coins += coinsGained;
      this.pending.push({ type: 'magnetPickup', index: i, item, coinsGained });
    }
  }

  // Near miss: gauge fell below NEAR_MISS_LOW, then recovered to NEAR_MISS_RECOVER.
  #checkNearMiss() {
    if (this.state === 'over') return;
    if (this.gauge < NEAR_MISS_LOW) {
      if (this.gauge > 0) this.nearMissArmed = true;
    } else if (this.nearMissArmed && this.gauge >= NEAR_MISS_RECOVER) {
      this.nearMissArmed = false;
      this.nearMisses += 1;
      this.coins += NEAR_MISS_COINS;
      this.pending.push({ type: 'nearMiss', coinsGained: NEAR_MISS_COINS });
    }
  }

  // Ghost: passing it after it was ahead shows 「추월!」 once per run.
  #checkGhost() {
    if (!this.ghost || this.ghostPassed || this.state === 'over') return;
    const ghostFloor = this.ghostFloor;
    if (ghostFloor > this.step) this.ghostAhead = true;
    else if (this.ghostAhead && this.step > ghostFloor) {
      this.ghostPassed = true;
      this.pending.push({ type: 'ghostPass', floor: this.step });
    }
  }

  #breakCombo() {
    this.combo = 0;
    if (!this.inFever) this.feverCharge = 0;
  }

  #end(reason) {
    this.state = 'over';
    this.overReason = reason;
    this.feverLeft = 0;
    this.magnetLeft = 0;
    this.rocketLeft = 0;
    this.rocketFloorsLeft = 0;
    this.crumbleLeft = 0;
    this.bossLeft = 0; // no boss reward after game over
    if (this.ability === 'coinBonus') {
      this.abilityCoins = Math.floor(this.coins * COIN_BONUS_RATE);
      this.coins += this.abilityCoins;
    }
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
      const item = this.#rollItem(index);
      const extra = item ? null : this.#rollExtra(index);
      this.stairs.push({ col: last.col + this.direction, item, extra, special: this.#rollSpecial(index) });
    }
  }

  #pickSegment(index) {
    if (this.rule?.segment) return this.rule.segment; // weekly only: daily/free keep their random() order
    if (index < PATTERN_MIN_STEP) return 'mixed';
    const r = this.random();
    if (r < 0.6) return 'mixed';
    return r < 0.8 ? 'straight' : 'zigzag';
  }

  // New items use only the per-floor hash RNG, never this.random (daily stairs stay the same).
  #rollExtra(index) {
    if (this.seed === null || index < EXTRA_MIN_STEP) return null;
    const r = floorRandom(this.seed, index);
    if (r < MAGNET_CHANCE) return 'magnet';
    if (r < MAGNET_CHANCE + CLOCK_CHANCE) return 'clock';
    if (r < MAGNET_CHANCE + CLOCK_CHANCE + ROCKET_CHANCE) return 'rocket';
    return null;
  }

  // Special stairs: 2nd value of xr(floor), so the M2 items (1st value) stay where they were.
  #rollSpecial(index) {
    if (this.seed === null || index < SPECIAL_MIN_STEP) return null;
    const next = xr(this.seed, index);
    next();
    const r = next();
    if (r < GOLD_CHANCE) return 'gold';
    if (r < GOLD_CHANCE + CRUMBLE_CHANCE) return 'crumble';
    return null;
  }

  #rollItem(index) {
    const r = this.random();
    if (r < HEART_CHANCE) return index >= HEART_MIN_STEP ? 'heart' : 'coin';
    if (r < HEART_CHANCE + GEM_CHANCE) return 'gem';
    if (r < HEART_CHANCE + GEM_CHANCE + COIN_CHANCE) return 'coin';
    return null;
  }
}
