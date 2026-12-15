// M4: character abilities (startShield, coinBonus, gaugeBonus; off in daily/weekly),
// mission pool V2 (from 2027-01-01) and the new missions/achievements in saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Game } from '../js/game.js';
import { createSeededRandom } from '../js/random.js';
import { ABILITIES, CHARACTERS, RANKING_MODES, abilityFor } from '../js/characters.js';
import { MISSION_POOL_V2_DATE, missionPoolFor, dailyMissions, ACHIEVEMENTS, MISSION_KIND_IDS, applyRunToMissions } from '../js/missions.js';
import { importWithInternals, MemoryStorage } from './helpers.mjs';
import { Profiles } from '../js/profiles.js';

const { normalizePlayer } = await importWithInternals('profiles.js', ['normalizePlayer']);

const newGame = (ability = null, seed = 'test') => new Game(createSeededRandom(seed), null, ability);
const rightMove = (g) => (g.stairs[g.step + 1].col - g.stairs[g.step].col === g.facing ? 'climb' : 'turn');
const wrongMove = (g) => (rightMove(g) === 'climb' ? 'turn' : 'climb');
const step = (g) => g[rightMove(g)]();
const clearAll = (g) => g.stairs.forEach((s) => { s.item = null; s.extra = null; s.special = null; });
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const endByFall = (g) => g[wrongMove(g)]();

// ---- ability assignment ----

test('characters with abilities: shadow=startShield, gold=coinBonus, gold-bat=gaugeBonus; all have titles', () => {
  const withAbility = Object.fromEntries(CHARACTERS.filter((c) => c.ability).map((c) => [c.id, c.ability]));
  assert.deepEqual(withAbility, { shadow: 'startShield', gold: 'coinBonus', 'gold-bat': 'gaugeBonus' });
  for (const id of Object.values(withAbility)) assert.ok(ABILITIES[id]?.title);
  assert.equal(ABILITIES.gaugeBonus.title, '계단마다 시간 +0.07');
});

test('abilityFor: on in free mode, off (null) in daily and weekly for all three abilities', () => {
  assert.deepEqual(RANKING_MODES, ['daily', 'weekly']);
  for (const [id, ability] of [['shadow', 'startShield'], ['gold', 'coinBonus'], ['gold-bat', 'gaugeBonus']]) {
    assert.equal(abilityFor(id, 'free'), ability);
    assert.equal(abilityFor(id, 'daily'), null);
    assert.equal(abilityFor(id, 'weekly'), null);
  }
  assert.equal(abilityFor('green', 'free'), null);
  assert.equal(abilityFor('nope', 'free'), null);
});

test('main.js passes abilityFor(selected, mode) into new Game', () => {
  const src = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../js/main.js'), 'utf8');
  assert.match(src, /abilityFor\([^)]*,\s*mode\)/);
  assert.match(src, /new Game\([^;]*,\s*ability\s*[,)]/); // M5 adds a 4th argument { rule, ghost }
});

// ---- startShield ----

test('startShield: run starts with a heart that blocks one wrong move; no ability = no heart', () => {
  const g = newGame('startShield');
  assert.equal(g.shield, true);
  assert.equal(endByFall(g).type, 'blocked');
  assert.equal(g.shield, false);
  assert.equal(g.state, 'playing');
  assert.equal(endByFall(g).type, 'fall');
  assert.equal(newGame().shield, false);
  assert.equal(newGame('coinBonus').shield, false);
});

// ---- gaugeBonus ----

test('gaugeBonus: +0.07 gauge per floor instead of 0.06', () => {
  for (const [ability, gain] of [['gaugeBonus', 0.07], [null, 0.06], ['coinBonus', 0.06]]) {
    const g = newGame(ability);
    clearAll(g);
    g.gauge = 0.5;
    step(g);
    near(g.gauge, 0.5 + gain);
  }
  const g = newGame('gaugeBonus');
  g.gauge = 0.97;
  clearAll(g);
  step(g);
  assert.equal(g.gauge, 1, 'still capped at 1');
});

// ---- coinBonus ----

test('coinBonus: at game over computes floor(10%) of the run coins as abilityCoins, kept out of game.coins (#21)', () => {
  for (const [coins, bonus] of [[19, 1], [9, 0], [10, 1], [0, 0], [123, 12]]) {
    const g = newGame('coinBonus');
    step(g);
    g.coins = coins;
    endByFall(g);
    assert.equal(g.state, 'over');
    assert.equal(g.abilityCoins, bonus, `coins ${coins}`);
    assert.equal(g.coins, coins, 'bonus is not added to game.coins');
  }
});

test('coinBonus: also on timeout; nothing added before game over; no bonus without ability', () => {
  const g = newGame('coinBonus');
  step(g);
  g.coins = 30;
  g.update(0.01);
  assert.equal(g.coins, 30);
  g.gauge = 0.0001;
  assert.equal(g.abilityCoins, 0);
  assert.equal(g.update(1).type, 'timeout');
  assert.equal(g.coins, 30);
  assert.equal(g.abilityCoins, 3);
  g.update(1);
  assert.equal(g.abilityCoins, 3, 'not computed twice');

  const p = newGame();
  step(p);
  p.coins = 19;
  endByFall(p);
  assert.equal(p.coins, 19);
  assert.equal(p.abilityCoins, 0);
});

test('abilities off in daily/weekly: Game built with abilityFor(..., daily|weekly) behaves like no ability', () => {
  for (const mode of ['daily', 'weekly']) {
    for (const id of ['shadow', 'gold', 'gold-bat']) {
      const g = newGame(abilityFor(id, mode));
      assert.equal(g.shield, false);
      clearAll(g);
      g.gauge = 0.5;
      step(g);
      near(g.gauge, 0.56);
      g.coins = 19;
      endByFall(g);
      assert.equal(g.coins, 19);
    }
  }
});

// ---- mission pool V2 ----

// dailyMissions() ids from 10d7baa (pre-M4) js/missions.js.
const PRE_M4 = {"2026-01-01":["day-floors-300","run-fevers-1","daily-runs-1"],"2026-03-15":["day-runs-3","day-floors-300","run-coins-20"],"2026-06-15":["run-coins-20","day-runs-3","run-combo-30"],"2026-09-30":["day-runs-3","run-floors-50","run-coins-20"],"2026-12-15":["run-floors-100","daily-runs-1","run-coins-20"],"2026-12-31":["run-coins-10","run-fevers-1","run-combo-30"]};

const days = (from, count) => Array.from({ length: count }, (_, i) =>
  new Date(Date.parse(`${from}T00:00:00Z`) + i * 864e5).toISOString().slice(0, 10));

const V1_IDS = ['run-floors-50', 'run-floors-100', 'run-floors-150', 'run-coins-10', 'run-coins-20', 'run-combo-30',
  'run-combo-60', 'run-fevers-1', 'run-fevers-2', 'day-runs-3', 'day-runs-5', 'day-floors-300', 'day-floors-600', 'daily-runs-1'];
const NEW_IDS = ['run-rockets-1', 'run-bosses-1', 'run-near-misses-3']; // PM #21 final

test('mission pools: V1 ids unchanged; V2 = V1 + 3 new missions (#21 final), V1 ids not renumbered', () => {
  assert.equal(MISSION_POOL_V2_DATE, '2027-01-01');
  assert.deepEqual(missionPoolFor('2026-12-31').map((m) => m.id), V1_IDS);
  assert.deepEqual(missionPoolFor('2027-01-01').map((m) => m.id), [...V1_IDS, ...NEW_IDS]);
  assert.deepEqual(missionPoolFor('2027-01-01').slice(0, V1_IDS.length), missionPoolFor('2026-12-31'));
  for (const id of ['run-rockets', 'run-bosses', 'run-near-misses']) assert.ok(MISSION_KIND_IDS.includes(id));
  const rewards = Object.fromEntries(missionPoolFor('2027-01-01').slice(V1_IDS.length).map((m) => [m.id, m.reward]));
  assert.deepEqual(rewards, { 'run-rockets-1': 15, 'run-bosses-1': 20, 'run-near-misses-3': 20 });
});

test('2026 daily missions use only V1 (365 days, snapshot of a few dates); 2027 uses V2', () => {
  for (const d of days('2026-01-01', 365)) {
    for (const m of dailyMissions(d)) assert.ok(V1_IDS.includes(m.id), `${d} ${m.id}`);
  }
  assert.deepEqual(dailyMissions('2027-01-01').map((m) => m.id), ['run-rockets-1', 'run-floors-50', 'run-fevers-1']);
  const newKindDays = days('2027-01-01', 365).filter((d) => dailyMissions(d).some((m) => NEW_IDS.includes(m.id)));
  assert.ok(newKindDays.length > 0);
});

test('2026 daily missions equal the pre-M4 (10d7baa) selection: pinned dates', () => {
  // Pinned from 10d7baa js/missions.js dailyMissions (full 365-day equality was checked in review).
  for (const [date, ids] of Object.entries(PRE_M4)) assert.deepEqual(dailyMissions(date).map((m) => m.id), ids, date);
});

test('new mission kinds: per-run max of rocketsUsed / bossClears / nearMisses', () => {
  const date = days('2027-01-01', 365).find((d) => dailyMissions(d).some((m) => m.id === 'run-near-misses-3'));
  let state = applyRunToMissions(null, { mode: 'free', score: 10, coins: 0, maxCombo: 1, fevers: 0, nearMisses: 2 }, date);
  assert.ok(!state.state.done.includes('run-near-misses-3'));
  state = applyRunToMissions(state.state, { mode: 'free', score: 10, coins: 0, maxCombo: 1, fevers: 0, nearMisses: 1 }, date);
  assert.equal(state.state.values['run-near-misses'], 2, 'max per run, not a sum');
  state = applyRunToMissions(state.state, { mode: 'free', score: 10, coins: 0, maxCombo: 1, fevers: 0, nearMisses: 3 }, date);
  assert.ok(state.state.done.includes('run-near-misses-3'));
});

// ---- achievements ----

test('new achievements: boss-1, rockets-10, near-misses-10; weekly-1 defined but not done without weeklyRuns', () => {
  const find = (id) => ACHIEVEMENTS.find((a) => a.id === id);
  const s = { best: 0, runs: 0, dailyRuns: 0, lifetimeCoins: 0, bestCombo: 0, fevers: 0, rocketsUsed: 9, nearMisses: 9, bossClears: 0 };
  assert.equal(find('boss-1').isDone(s), false);
  assert.equal(find('boss-1').isDone({ ...s, bossClears: 1 }), true);
  assert.equal(find('rockets-10').isDone(s), false);
  assert.equal(find('rockets-10').isDone({ ...s, rocketsUsed: 10 }), true);
  assert.equal(find('near-misses-10').isDone(s), false);
  assert.equal(find('near-misses-10').isDone({ ...s, nearMisses: 10 }), true);
  assert.equal(find('weekly-1').isDone(s), false);
});

// ---- saves ----

test('normalizePlayer keeps new achievement ids and new mission kinds; ability is not stored', () => {
  const p = normalizePlayer({
    id: 'x', name: 'a', owned: ['shadow'], selected: 'shadow',
    achievements: ['boss-1', 'rockets-10', 'near-misses-10', 'weekly-1', 'bogus'],
    missions: { date: '2027-01-01', values: { 'run-near-misses': 2, 'run-rockets': '1', 'run-bosses': -4, bogus: 1 }, done: ['run-near-misses-3', 'run-rockets-1', 'run-near-misses-1'] },
    stats: { rocketsUsed: 3, nearMisses: 4, bossClears: 1 },
  });
  assert.deepEqual(p.achievements, ['boss-1', 'rockets-10', 'near-misses-10', 'weekly-1']);
  assert.deepEqual(p.missions.values, { 'run-rockets': 0, 'run-bosses': 0, 'run-near-misses': 2 });
  assert.deepEqual(p.missions.done, ['run-rockets-1']); // 2027-01-01 = rockets-1, floors-50, fevers-1; removed id dropped
  assert.equal(p.stats.rocketsUsed, 3);
  assert.equal(p.stats.nearMisses, 4);
  assert.equal(p.stats.bossClears, 1);
  assert.ok(!('ability' in p));
  assert.equal(p.stats.weeklyRuns, 0);
  assert.equal(p.stats.revives, 0);
});

test('normalizePlayer: 2026 saved mission progress keeps its V1 ids', () => {
  const date = '2026-12-31';
  const ids = dailyMissions(date).map((m) => m.id);
  const p = normalizePlayer({ id: 'x', name: 'a', missions: { date, values: {}, done: ids } });
  assert.deepEqual(p.missions.done, ids);
});

test('recordRun with coinBonus: bonus goes to wallet and lifetimeCoins via bonusCoins (#21)', () => {
  const s = new MemoryStorage();
  const pr = new Profiles(s);
  pr.add('a');
  const g = newGame('coinBonus');
  step(g);
  g.coins = 19;
  endByFall(g);
  const r = pr.recordRun({ mode: 'free', score: g.score, coins: g.coins, bonusCoins: g.abilityCoins, maxCombo: g.maxCombo, fevers: g.fevers }, '2026-12-15');
  assert.equal(pr.current.stats.lifetimeCoins, 20);
  assert.equal(pr.current.coins, 20 + r.rewardCoins);
});
