// M3 game logic: special stairs (gold / crumble), boss floors, stats.bossClears, and daily-seed stability.
// Special stairs are placed by injecting test state into game.stairs; game sources are not changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../js/game.js';
import { createSeededRandom, floorRandom, xr } from '../js/random.js';
import { MemoryStorage } from './helpers.mjs';
import { Profiles } from '../js/profiles.js';

const newGame = (seed = 'test') => new Game(createSeededRandom(seed));
const rightMove = (g) => (g.stairs[g.step + 1].col - g.stairs[g.step].col === g.facing ? 'climb' : 'turn');
const wrongMove = (g) => (rightMove(g) === 'climb' ? 'turn' : 'climb');
const step = (g) => g[rightMove(g)]();
const clearAll = (g) => g.stairs.forEach((s) => { s.item = null; s.extra = null; s.special = null; });
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const ofType = (ev, type) => ev.filter((e) => e.type === type);

// ---- gold stairs ----

test('gold stair: coin on that stair x3, paid once, event emitted', () => {
  const g = newGame();
  clearAll(g);
  g.stairs[1].special = 'gold';
  g.stairs[1].item = 'coin';
  const r = step(g);
  assert.equal(r.coinsGained, 3);
  assert.equal(g.coins, 3);
  assert.equal(g.stairs[1].special, null);
  assert.deepEqual(ofType(g.takeEvents(), 'goldStair'), [{ type: 'goldStair', index: 1, coinsGained: 3 }]);
});

test('gold stair: gem x3; empty gold stair gives nothing but still emits', () => {
  const g = newGame();
  clearAll(g);
  g.stairs[1].special = 'gold';
  g.stairs[1].item = 'gem';
  g.stairs[2].special = 'gold';
  step(g);
  assert.equal(g.coins, 30);
  step(g);
  assert.equal(g.coins, 30);
  assert.deepEqual(ofType(g.takeEvents(), 'goldStair').map((e) => e.coinsGained), [30, 0]);
});

test('decision (a): x3 applies only to that stair\'s coin/gem (not hearts, clock coins, magnet pickups from normal stairs, next stairs)', () => {
  const g = newGame();
  clearAll(g);
  g.shield = true;
  g.stairs[1].special = 'gold';
  g.stairs[1].item = 'heart'; // duplicate heart -> +3, not x3
  g.stairs[2].item = 'coin'; // normal stair after gold
  g.stairs[3].special = 'gold';
  g.stairs[3].extra = 'magnet';
  g.stairs[5].item = 'coin'; // pulled by magnet from a normal stair
  step(g);
  assert.equal(g.coins, 3);
  step(g);
  assert.equal(g.coins, 4);
  step(g); // gold, no coin; magnet pulls floor 5 coin at x1
  assert.equal(g.coins, 5);
  const ev = g.takeEvents();
  assert.deepEqual(ofType(ev, 'magnetPickup').map((e) => e.coinsGained), [1]);
});

test('gold stair in fever: fever x2 and gold x3 stack on the coin', () => {
  const g = newGame();
  clearAll(g);
  g.feverLeft = 3;
  g.stairs[1].special = 'gold';
  g.stairs[1].item = 'coin';
  step(g);
  assert.equal(g.coins, 6);
});

// 10d7baa: a magnet pulling a coin/gem off a gold stair pays x3 too, once.
for (const [label, fever, coin, gem] of [['normal', false, 3, 30], ['fever', true, 6, 60]]) {
  test(`magnet on gold stairs (${label}): coin +${coin}, gem +${gem}, no double pay when stepped on later`, () => {
    const g = newGame();
    clearAll(g);
    if (fever) g.feverLeft = 100;
    g.stairs[1].extra = 'magnet';
    g.stairs[3].special = 'gold';
    g.stairs[3].item = 'coin';
    g.stairs[5].special = 'gold';
    g.stairs[5].item = 'gem';
    step(g); // floor 1: magnet pulls floors 2..6
    const ev = g.takeEvents();
    assert.deepEqual(ofType(ev, 'magnetPickup').map((e) => [e.index, e.item, e.coinsGained]), [[3, 'coin', coin], [5, 'gem', gem]]);
    assert.equal(g.coins, coin + gem);
    assert.equal(g.stairs[3].special, null);
    assert.equal(g.stairs[5].special, null);
    for (let k = 0; k < 5; k++) assert.equal(step(g).coinsGained, 0);
    assert.equal(g.step, 6);
    assert.equal(g.coins, coin + gem);
    const later = g.takeEvents();
    assert.equal(ofType(later, 'goldStair').length, 0);
    assert.equal(ofType(later, 'magnetPickup').length, 0);
  });
}

// ---- crumbling stairs ----

test('crumble stair: leaving within 0.8s is safe', () => {
  const g = newGame();
  clearAll(g);
  g.stairs[1].special = 'crumble';
  step(g);
  assert.equal(g.crumbleLeft, 0.8);
  assert.equal(ofType(g.takeEvents(), 'crumbleStart').length, 1);
  g.update(0.7);
  assert.equal(step(g).type, 'step');
  assert.equal(g.crumbleLeft, 0);
  g.update(0.5);
  assert.equal(g.state, 'playing');
});

test('crumble stair: staying 0.8s without a heart = fall (also during fever)', () => {
  for (const fever of [false, true]) {
    const g = newGame();
    clearAll(g);
    g.stairs[1].special = 'crumble';
    step(g);
    if (fever) g.feverLeft = 3;
    assert.equal(g.update(0.5), null);
    assert.deepEqual(g.update(0.3), { type: 'fall' });
    assert.equal(g.state, 'over');
  }
});

test('decision (b): heart saves a crumble stair, which becomes normal and never falls again', () => {
  const g = newGame();
  clearAll(g);
  g.stairs[1].special = 'crumble';
  step(g);
  g.shield = true;
  g.combo = 5;
  assert.equal(g.update(0.8), null);
  assert.equal(g.state, 'playing');
  assert.equal(g.shield, false);
  assert.equal(g.step, 1, 'player stays on the same stair');
  assert.equal(g.stairs[1].special, null);
  assert.equal(g.crumbleLeft, 0);
  assert.equal(g.combo, 0);
  assert.deepEqual(ofType(g.takeEvents(), 'crumbleSaved'), [{ type: 'crumbleSaved', index: 1 }]);
  g.gauge = 1;
  for (let i = 0; i < 10; i++) g.update(0.1);
  assert.equal(g.state, 'playing', 'restored stair does not crumble again');
});

test('crumble stairs passed by a rocket are ignored', () => {
  const g = newGame();
  clearAll(g);
  g.stairs[1].extra = 'rocket';
  for (let k = 2; k <= 6; k++) g.stairs[k].special = 'crumble';
  step(g);
  for (let i = 0; i < 20; i++) g.update(0.05); // ride 0.5s, then stand 0.5s
  assert.equal(g.step, 6);
  assert.equal(g.state, 'playing');
  assert.equal(g.crumbleLeft, 0);
});

// ---- boss floors ----

function gameAt(floor) {
  const g = newGame();
  clearAll(g);
  while (g.step < floor - 1) {
    step(g);
    g.stairs.forEach((s) => { s.item = null; s.extra = null; s.special = null; });
  }
  g.takeEvents();
  return g;
}

test('boss floor every 100 floors: 10s, double drain, clear = +10 coins and bossClears+1', () => {
  const g = gameAt(100);
  g.feverLeft = 0;
  g.gauge = 1;
  step(g);
  assert.equal(g.step, 100);
  assert.equal(g.bossLeft, 10);
  assert.ok(g.inBoss);
  assert.deepEqual(ofType(g.takeEvents(), 'bossStart'), [{ type: 'bossStart', floor: 100, seconds: 10 }]);
  // double drain compared with the same game without boss
  const before = g.gauge;
  g.update(0.1);
  const bossDrain = before - g.gauge;
  const h = gameAt(100);
  step(h);
  h.bossLeft = 0;
  h.feverLeft = 0;
  h.gauge = before;
  h.elapsed = g.elapsed - 0.1;
  h.update(0.1);
  near(bossDrain, 2 * (before - h.gauge));
  // survive the rest with full gauge
  const coins = g.coins;
  for (let i = 0; i < 99; i++) { g.gauge = 1; g.update(0.1); }
  assert.equal(g.bossLeft, 0);
  assert.equal(g.bossClears, 1);
  assert.equal(g.coins, coins + 10);
  assert.deepEqual(ofType(g.takeEvents(), 'bossClear'), [{ type: 'bossClear', coinsGained: 10 }]);
});

test('boss: not on floor 99/101; fever skips the drain but the boss timer keeps running', () => {
  const g = gameAt(99);
  step(g);
  assert.equal(g.bossLeft, 0);
  step(g);
  assert.equal(g.bossLeft, 10);
  step(g);
  assert.equal(g.bossLeft, 10, 'only the boss floor itself starts it');
  g.feverLeft = 3;
  const gauge = g.gauge;
  g.update(1);
  assert.equal(g.gauge, gauge);
  near(g.bossLeft, 9);
});

test('boss: game over cancels the boss (no clear, no reward)', () => {
  const g = gameAt(100);
  step(g);
  g.shield = false;
  g[wrongMove(g)]();
  assert.equal(g.state, 'over');
  assert.equal(g.bossLeft, 0);
  g.update(20);
  assert.equal(g.bossClears, 0);
});

test('boss: timeout during the boss ends the run without a clear', () => {
  const g = gameAt(100);
  step(g);
  g.feverLeft = 0;
  g.gauge = 0.01;
  assert.deepEqual(g.update(0.5), { type: 'timeout' });
  assert.equal(g.bossClears, 0);
});

test('boss floor reached by a rocket starts the boss', () => {
  const g = gameAt(97);
  g.stairs[97].extra = 'rocket';
  step(g);
  for (let i = 0; i < 10; i++) g.update(0.05);
  assert.equal(g.step, 102);
  assert.ok(g.inBoss);
  assert.equal(ofType(g.takeEvents(), 'bossStart').length, 1);
});

// ---- stats.bossClears ----

test('recordRun accumulates bossClears; missing/invalid value counts as 0', () => {
  const s = new MemoryStorage();
  const pr = new Profiles(s);
  pr.add('진모');
  pr.recordRun({ mode: 'free', score: 250, coins: 0, maxCombo: 1, fevers: 0, bossClears: 2 }, '2026-12-15');
  pr.recordRun({ mode: 'free', score: 10, coins: 0, maxCombo: 1, fevers: 0 }, '2026-12-15');
  pr.recordRun({ mode: 'free', score: 10, coins: 0, maxCombo: 1, fevers: 0, bossClears: -3 }, '2026-12-15');
  assert.equal(pr.current.stats.bossClears, 2);
  assert.equal(new Profiles(s).current.stats.bossClears, 2);
});

// ---- daily seed: stairs, old items, M2 items unchanged; special stairs placement ----

function walk(game, steps) {
  const extras = {};
  const items = {};
  const specials = {};
  const note = () => game.stairs.forEach((s, k) => {
    if (s.item && !(k in items)) items[k] = s.item;
    if (s.special && !(k in specials)) specials[k] = s.special;
  });
  for (let i = 0; i < steps; i++) {
    note();
    game.stairs.forEach((s, k) => { if (s.extra) { extras[k] = s.extra; s.extra = null; } });
    const r = step(game);
    if (r.type !== 'step') throw new Error(`unexpected ${r.type} at ${i}`);
  }
  note();
  game.stairs.forEach((s, k) => { if (s.extra) extras[k] = s.extra; });
  return { extras, items, specials };
}

const fixture = JSON.parse(readFileSync(new URL('./fixtures/daily-stairs.json', import.meta.url), 'utf8'));

for (const day of fixture.days) {
  test(`M3 keeps daily stairs, old items and M2 items (${day.date})`, () => {
    const seed = `daily:${day.date}`;
    const g = new Game(createSeededRandom(seed), seed);
    const base = new Game(createSeededRandom(seed));
    assert.equal(g.facing, day.firstFacing);
    const { extras, items, specials } = walk(g, fixture.steps);
    const b = walk(base, fixture.steps);
    const cols = g.stairs.map((s) => s.col);
    assert.deepEqual(cols, base.stairs.map((s) => s.col));
    assert.equal(cols.slice(0, day.cols.split(',').length).join(','), day.cols);
    assert.deepEqual(items, b.items);
    for (const [k, it] of Object.entries(day.items)) assert.equal(items[k], it, `old item at ${k}`);
    // M2 extras: same floorRandom rule as before M3 (1st xr value)
    for (const [k, e] of Object.entries(extras)) {
      const r = floorRandom(seed, Number(k));
      assert.equal(e, r < 0.01 ? 'magnet' : r < 0.025 ? 'clock' : r < 0.03 ? 'rocket' : null);
    }
    for (let k = 30; k < g.stairs.length; k++) {
      if (day.items[k] !== undefined || items[k]) continue;
      const r = floorRandom(seed, k);
      if (r < 0.03) assert.ok(k in extras, `M2 item expected at ${k}`);
    }
    // specials: floors >= 50, 2nd xr value decides, and some exist
    assert.deepEqual(b.specials, {}, 'no seed -> no special stairs');
    const keys = Object.keys(specials).map(Number);
    assert.ok(keys.length > 0);
    for (let k = 1; k < g.stairs.length; k++) {
      const next = xr(seed, k);
      next();
      const r = next();
      const want = k < 50 ? undefined : r < 0.03 ? 'gold' : r < 0.07 ? 'crumble' : undefined;
      assert.equal(specials[k], want, `special at ${k}`);
    }
  });
}
