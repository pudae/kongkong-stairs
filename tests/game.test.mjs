import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, FEVER_CHARGE_STEPS, FEVER_SECONDS } from '../js/game.js';
import { createSeededRandom } from '../js/random.js';

const newGame = (seed = 'test') => new Game(createSeededRandom(seed));
const rightMove = (g) => (g.stairs[g.step + 1].col - g.stairs[g.step].col === g.facing ? 'climb' : 'turn');
const wrongMove = (g) => (rightMove(g) === 'climb' ? 'turn' : 'climb');
const clearItems = (g) => g.stairs.forEach((s) => (s.item = null));

test('initial state', () => {
  const g = newGame();
  assert.equal(g.state, 'ready');
  assert.equal(g.step, 0);
  assert.equal(g.gauge, 1);
  assert.equal(g.stairs.length, 41);
  assert.equal(g.facing, g.stairs[1].col - g.stairs[0].col, 'first move is a plain climb');
  for (let i = 1; i < g.stairs.length; i++) assert.equal(Math.abs(g.stairs[i].col - g.stairs[i - 1].col), 1);
});

test('correct move climbs and keeps lookahead', () => {
  const g = newGame();
  const r = g[rightMove(g)]();
  assert.equal(r.type, 'step');
  assert.equal(g.state, 'playing');
  assert.equal(g.step, 1);
  assert.equal(g.score, 1);
  assert.equal(g.stairs.length, 42);
});

test('turn flips facing before moving', () => {
  const g = newGame('turn');
  while (rightMove(g) === 'climb') g.climb();
  const before = g.facing;
  assert.equal(g.turn().type, 'step');
  assert.equal(g.facing, -before);
});

test('wrong move without shield = fall, then no more moves', () => {
  const g = newGame();
  const r = g[wrongMove(g)]();
  assert.deepEqual(r, { type: 'fall' });
  assert.equal(g.state, 'over');
  assert.equal(g.overReason, 'fall');
  assert.equal(g.climb(), null);
  assert.equal(g.turn(), null);
  assert.equal(g.update(1), null);
});

test('heart shield absorbs one wrong move; wrong turn restores facing', () => {
  const g = newGame();
  g.shield = true;
  g.combo = 5;
  const facing = g.facing;
  assert.equal(g.turn().type, 'blocked'); // first stair is a climb, so turn is wrong
  assert.equal(g.facing, facing);
  assert.equal(g.shield, false);
  assert.equal(g.combo, 0);
  assert.equal(g.step, 0);
  assert.equal(g.state, 'playing');
  assert.equal(g[wrongMove(g)]().type, 'fall');
});

test('gauge: +0.06 per step capped at 1, drains over time, timeout at 0', () => {
  const g = newGame();
  clearItems(g);
  g.gauge = 0.5;
  g[rightMove(g)]();
  assert.ok(Math.abs(g.gauge - 0.56) < 1e-9);
  g.gauge = 0.99;
  g[rightMove(g)]();
  assert.equal(g.gauge, 1);
  const before = g.gauge;
  assert.equal(g.update(1), null);
  // drain at step 2 = 0.12 + 0.43*(1-exp(-2/350))
  assert.ok(Math.abs(before - g.gauge - (0.12 + 0.43 * (1 - Math.exp(-2 / 350)))) < 1e-9);
  assert.deepEqual(g.update(100), { type: 'timeout' });
  assert.equal(g.gauge, 0);
  assert.equal(g.state, 'over');
  assert.equal(g.overReason, 'timeout');
});

test('update does nothing before first move', () => {
  const g = newGame();
  assert.equal(g.update(10), null);
  assert.equal(g.gauge, 1);
  assert.equal(g.elapsed, 0);
});

test('combo: steps within 0.5s chain, longer gap breaks', () => {
  const g = newGame();
  clearItems(g);
  g[rightMove(g)]();
  assert.equal(g.combo, 1);
  g.update(0.4); g[rightMove(g)]();
  assert.equal(g.combo, 2);
  g.update(0.5); g[rightMove(g)]();
  assert.equal(g.combo, 3);
  g.update(0.6);
  assert.equal(g.combo, 0, 'update breaks combo after window');
  assert.equal(g.feverCharge, 0);
  g[rightMove(g)]();
  assert.equal(g.combo, 1);
  assert.equal(g.maxCombo, 3);
});

function chargeFever(g) {
  for (let i = 0; i < FEVER_CHARGE_STEPS - 1; i++) {
    clearItems(g);
    g[rightMove(g)]();
    g.update(0.1);
  }
  clearItems(g);
  return g[rightMove(g)]();
}

test('fever starts after FEVER_CHARGE_STEPS combo steps, refills gauge', () => {
  const g = newGame();
  g.gauge = 0.3;
  const r = chargeFever(g);
  assert.equal(r.feverStarted, true);
  assert.equal(g.inFever, true);
  assert.equal(g.feverLeft, FEVER_SECONDS);
  assert.equal(g.fevers, 1);
  assert.equal(g.gauge, 1);
  assert.equal(g.feverCharge, 0);
});

test('during fever gauge does not drain (current behavior), and fever ends', () => {
  const g = newGame();
  chargeFever(g);
  g.update(1);
  assert.equal(g.gauge, 1, 'gauge skipped during fever');
  assert.equal(g.combo, 0, 'combo broken by 1s gap even in fever');
  assert.ok(Math.abs(g.feverLeft - 2) < 1e-9);
  assert.equal(g.update(1.5), null);
  assert.deepEqual(g.update(1), { type: 'feverEnd' });
  assert.equal(g.inFever, false);
  assert.equal(g.gauge, 1, 'frame that ends fever also skips drain');
  g.update(1);
  assert.ok(g.gauge < 1);
});

test('fever charge does not grow during fever; break in fever keeps charge', () => {
  const g = newGame();
  chargeFever(g);
  clearItems(g);
  g[rightMove(g)]();
  assert.equal(g.feverCharge, 0);
});

test('fall ends fever', () => {
  const g = newGame();
  chargeFever(g);
  g[wrongMove(g)]();
  assert.equal(g.feverLeft, 0);
  assert.equal(g.overReason, 'fall');
});

function stepOnto(g, item) {
  clearItems(g);
  g.stairs[g.step + 1].item = item;
  return g[rightMove(g)]();
}

test('items: coin +1, gem +10, heart gives shield, item removed', () => {
  const g = newGame();
  let r = stepOnto(g, 'coin');
  assert.deepEqual(r, { type: 'step', item: 'coin', coinsGained: 1, feverStarted: false });
  assert.equal(g.stairs[g.step].item, null);
  r = stepOnto(g, 'gem');
  assert.equal(r.coinsGained, 10);
  assert.equal(g.coins, 11);
  r = stepOnto(g, 'heart');
  assert.equal(r.coinsGained, 0);
  assert.equal(g.shield, true);
  assert.equal(g.coins, 11);
});

test('items: coins doubled during fever (incl. the step that starts fever)', () => {
  const g = newGame();
  for (let i = 0; i < FEVER_CHARGE_STEPS - 1; i++) { clearItems(g); g[rightMove(g)](); g.update(0.1); }
  const r = stepOnto(g, 'gem');
  assert.equal(r.feverStarted, true);
  assert.equal(r.coinsGained, 20);
  assert.equal(stepOnto(g, 'coin').coinsGained, 2);
});

test('generated items: no heart before step 30, only known item types', () => {
  for (const seed of ['a', 'b', 'c', 'd', 'e']) {
    const g = newGame(seed);
    for (let i = 0; i < 200; i++) {
      const r = g[rightMove(g)]();
      if (r.item === 'heart') assert.ok(g.step >= 30);
      assert.ok([null, 'coin', 'gem', 'heart'].includes(r.item));
    }
  }
});

test('same seed builds same stairs', () => {
  const a = newGame('x'), b = newGame('x');
  assert.deepEqual(a.stairs, b.stairs);
  assert.equal(a.direction, b.direction);
});
