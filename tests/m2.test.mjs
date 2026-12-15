// M2 game logic: magnet, clock, rocket, near miss, and new-item placement (floorRandom / #rollExtra).
// Items are placed by injecting test state into game.stairs; game sources are not changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game, FEVER_CHARGE_STEPS } from '../js/game.js';
import { createSeededRandom, floorRandom } from '../js/random.js';

const newGame = (seed = 'test') => new Game(createSeededRandom(seed));
const rightMove = (g) => (g.stairs[g.step + 1].col - g.stairs[g.step].col === g.facing ? 'climb' : 'turn');
const wrongMove = (g) => (rightMove(g) === 'climb' ? 'turn' : 'climb');
const step = (g) => g[rightMove(g)]();
const clearAll = (g) => g.stairs.forEach((s) => { s.item = null; s.extra = null; });
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

// ---- magnet ----

test('magnet pulls coins and gems on the next 5 floors, not hearts', () => {
  const g = newGame();
  clearAll(g);
  g.stairs[1].extra = 'magnet';
  g.stairs[2].item = 'coin';
  g.stairs[3].item = 'gem';
  g.stairs[4].item = 'heart';
  g.stairs[6].item = 'coin';
  g.stairs[8].item = 'coin'; // out of range (step 1 + 5 = 6)
  const r = step(g);
  assert.equal(r.type, 'step');
  assert.equal(g.magnetLeft, 3);
  assert.equal(g.coins, 12);
  assert.equal(g.stairs[2].item, null);
  assert.equal(g.stairs[3].item, null);
  assert.equal(g.stairs[6].item, null);
  assert.equal(g.stairs[4].item, 'heart');
  assert.equal(g.stairs[8].item, 'coin');
  const ev = g.takeEvents();
  assert.deepEqual(ev.filter((e) => e.type === 'itemMagnet'), [{ type: 'itemMagnet', seconds: 3 }]);
  assert.deepEqual(ev.filter((e) => e.type === 'magnetPickup').map((e) => e.index), [2, 3, 6]);
});

test('magnet keeps pulling while active and stops after 3 seconds', () => {
  const g = newGame();
  clearAll(g);
  g.stairs[1].extra = 'magnet';
  step(g);
  g.stairs[7].item = 'coin'; // comes into range after one more step
  step(g);
  assert.equal(g.coins, 1);
  assert.equal(g.stairs[7].item, null);
  g.update(1.5);
  assert.ok(g.magnetLeft > 0);
  g.gauge = 1;
  g.update(1.6);
  assert.equal(g.magnetLeft, 0);
  g.gauge = 1;
  g.stairs[g.step + 2].item = 'coin';
  step(g);
  assert.equal(g.coins, 1, 'no pull after the effect ended');
  assert.equal(g.stairs[g.step + 1].item, 'coin');
});

// ---- clock ----

test('clock adds 0.3 gauge', () => {
  const g = newGame();
  clearAll(g);
  g.stairs[1].extra = 'clock';
  g.gauge = 0.4;
  step(g);
  near(g.gauge, 0.4 + 0.06 + 0.3);
  const ev = g.takeEvents().find((e) => e.type === 'itemClock');
  near(ev.gauge, 0.3);
  assert.equal(ev.coinsGained, 0);
});

test('clock gauge is capped at 1', () => {
  const g = newGame();
  clearAll(g);
  g.stairs[1].extra = 'clock';
  g.gauge = 0.85;
  step(g);
  assert.equal(g.gauge, 1);
});

test('clock during fever gives 3 coins instead of gauge', () => {
  const g = newGame();
  clearAll(g);
  g.stairs[1].extra = 'clock';
  g.gauge = 0.5;
  g.feverLeft = 2;
  step(g);
  near(g.gauge, 0.56);
  assert.equal(g.coins, 3);
  assert.deepEqual(g.takeEvents().find((e) => e.type === 'itemClock'), { type: 'itemClock', gauge: 0, coinsGained: 3 });
});

// ---- rocket ----

function rocketGame() {
  const g = newGame();
  clearAll(g);
  g.stairs[1].extra = 'rocket';
  const r = step(g);
  assert.equal(r.type, 'step');
  return g;
}

test('rocket: +5 combo, 5 floors over 0.5 s, then lands', () => {
  const g = rocketGame();
  assert.equal(g.combo, 6);
  assert.equal(g.maxCombo, 6);
  assert.equal(g.rocketsUsed, 1);
  assert.ok(g.inRocket);
  let frames = 0;
  while (g.inRocket && frames < 10) { g.update(0.1); frames++; }
  assert.equal(g.step, 6);
  assert.ok(frames <= 6, `landed after ${frames} frames`);
  assert.equal(g.state, 'playing');
  const steps = g.takeEvents().filter((e) => e.type === 'rocketStep');
  assert.equal(steps.length, 5);
  assert.equal(steps.at(-1).last, true);
});

test('rocket: one big frame still climbs exactly 5 floors', () => {
  const g = rocketGame();
  g.update(0.5);
  assert.equal(g.step, 6);
  assert.ok(!g.inRocket);
});

test('rocket: no direction check (facing follows the stairs)', () => {
  const g = rocketGame();
  g.facing = -(g.stairs[2].col - g.stairs[1].col); // wrong facing would be a fall on a normal climb
  g.update(0.5);
  assert.equal(g.state, 'playing');
  assert.equal(g.step, 6);
  assert.equal(g.facing, g.stairs[6].col - g.stairs[5].col);
});

test('rocket: climb/turn ignored during the ride', () => {
  const g = rocketGame();
  const facing = g.facing;
  assert.equal(g.climb(), null);
  assert.equal(g.turn(), null);
  assert.equal(g.step, 1);
  assert.equal(g.facing, facing);
});

test('rocket: no gauge drain (and no per-floor gauge gain) during the ride', () => {
  const g = rocketGame();
  g.gauge = 0.5;
  g.update(0.2);
  g.update(0.3);
  assert.equal(g.gauge, 0.5);
});

test('decided: fever time keeps running during a rocket ride', () => {
  const g = rocketGame();
  g.feverLeft = 2;
  g.update(0.5);
  near(g.feverLeft, 1.5);
});

test('decided: rocket floors and +5 combo do not count toward feverCharge', () => {
  const g = rocketGame();
  assert.equal(g.feverCharge, 1, 'only the real step charged');
  g.feverCharge = FEVER_CHARGE_STEPS - 1;
  g.gauge = 0.5;
  g.update(0.5);
  assert.equal(g.step, 6);
  assert.equal(g.feverCharge, FEVER_CHARGE_STEPS - 1);
  assert.equal(g.fevers, 0);
  assert.ok(!g.inFever);
  assert.equal(g.gauge, 0.5, 'no +0.06 per rocket floor');
});

test('rocket collects items on the floors it passes (heart with shield -> 3 coins)', () => {
  const g = rocketGame();
  g.shield = true;
  g.stairs[2].item = 'coin';
  g.stairs[3].item = 'heart';
  g.update(0.5);
  assert.equal(g.coins, 1 + 3);
  assert.equal(g.shield, true);
});

// ---- near miss ----

function lowGaugeGame() {
  const g = newGame();
  clearAll(g);
  step(g);
  g.gauge = 0.05;
  g.update(0.001);
  assert.equal(g.nearMissArmed, true);
  return g;
}

test('near miss: below 0.1 then back to 0.25 gives 5 coins once', () => {
  const g = lowGaugeGame();
  for (let i = 0; i < 3; i++) step(g);
  assert.equal(g.nearMisses, 0, 'gauge ~0.23 is not yet recovered');
  step(g);
  assert.ok(g.gauge >= 0.25);
  assert.equal(g.nearMisses, 1);
  assert.equal(g.coins, 5);
  assert.deepEqual(g.takeEvents().filter((e) => e.type === 'nearMiss'), [{ type: 'nearMiss', coinsGained: 5 }]);
  for (let i = 0; i < 10; i++) step(g);
  assert.equal(g.nearMisses, 1);
  assert.equal(g.coins, 5);
});

test('near miss: not armed when gauge never drops below 0.1', () => {
  const g = newGame();
  clearAll(g);
  step(g);
  g.gauge = 0.12;
  g.update(0.001);
  for (let i = 0; i < 5; i++) step(g);
  assert.equal(g.nearMisses, 0);
});

test('near miss: not triggered after game over', () => {
  const g = lowGaugeGame();
  g[wrongMove(g)]();
  assert.equal(g.state, 'over');
  g.gauge = 0.5;
  g.update(0.1);
  assert.equal(g.climb(), null);
  assert.equal(g.nearMisses, 0);
  assert.equal(g.coins, 0);
});

// ---- new item placement ----

// Walks `steps` floors with new items removed before they are reached, so rockets do not change the run.
function walk(game, steps) {
  const extras = {};
  const items = {};
  const note = () => game.stairs.forEach((s, k) => { if (s.item && !(k in items)) items[k] = s.item; });
  for (let i = 0; i < steps; i++) {
    note();
    game.stairs.forEach((s, k) => { if (s.extra) { extras[k] = s.extra; s.extra = null; } });
    const r = step(game);
    if (r.type !== 'step') throw new Error(`unexpected ${r.type} at ${i}`);
  }
  note();
  game.stairs.forEach((s, k) => { if (s.extra) extras[k] = s.extra; });
  return { extras, items };
}

const fixture = JSON.parse(readFileSync(new URL('./fixtures/daily-stairs.json', import.meta.url), 'utf8'));

for (const day of fixture.days) {
  test(`new items keep daily stairs and old items (${day.date})`, () => {
    const seed = `daily:${day.date}`;
    const withItems = new Game(createSeededRandom(seed), seed);
    const without = new Game(createSeededRandom(seed));
    assert.equal(withItems.facing, day.firstFacing);
    const { extras, items } = walk(withItems, fixture.steps);
    const base = walk(without, fixture.steps);
    const cols = withItems.stairs.map((s) => s.col);
    assert.deepEqual(cols, without.stairs.map((s) => s.col));
    assert.equal(cols.slice(0, day.cols.split(',').length).join(','), day.cols);
    assert.deepEqual(items, base.items);
    for (const [k, it] of Object.entries(day.items)) assert.equal(items[k], it, `old item at ${k}`);
    // extras: only on empty floors >= 30, exactly as floorRandom decides, and some exist
    const keys = Object.keys(extras).map(Number);
    assert.ok(keys.length > 0, 'some new items appear');
    for (const k of keys) {
      assert.ok(k >= 30);
      assert.equal(day.items[k], undefined, `floor ${k} had an old item`);
      const r = floorRandom(seed, k);
      const want = r < 0.01 ? 'magnet' : r < 0.025 ? 'clock' : r < 0.03 ? 'rocket' : null;
      assert.equal(extras[k], want);
    }
  });
}

test('no seed -> no new items', () => {
  const g = newGame('daily:2026-12-15');
  assert.deepEqual(walk(g, 200).extras, {});
});
