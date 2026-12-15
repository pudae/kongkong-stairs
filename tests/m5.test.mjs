// M5: revive (이어하기), coinBonus after revive (#21), date/week-keyed ghosts (#23),
// weekly challenge seed and rule rotation, abilities off in weekly, weekly-1, weeklyRuns/revives.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Game, REVIVE_COST, WEEKLY_RULES, canRevive } from '../js/game.js';
import { createSeededRandom } from '../js/random.js';
import { abilityFor } from '../js/characters.js';
import { weekKey, weekNumber } from '../js/calendar.js';
import { ACHIEVEMENTS, applyRunToMissions, dailyMissions } from '../js/missions.js';
import { Profiles, ghostFor, weeklyBestOf } from '../js/profiles.js';
import { MemoryStorage } from './helpers.mjs';

const mainSrc = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../js/main.js'), 'utf8');
const newGame = (ability = null, seed = 'test', options = {}) => new Game(createSeededRandom(seed), null, ability, options);
const rightMove = (g) => (g.stairs[g.step + 1].col - g.stairs[g.step].col === g.facing ? 'climb' : 'turn');
const wrongMove = (g) => (rightMove(g) === 'climb' ? 'turn' : 'climb');
const step = (g) => g[rightMove(g)]();
const fall = (g) => g[wrongMove(g)]();
const profilesWith = (coins = 0) => {
  const pr = new Profiles(new MemoryStorage());
  pr.add('a');
  pr.current.coins = coins;
  return pr;
};
const run = (extra = {}) => ({ mode: 'free', score: 10, coins: 0, maxCombo: 1, fevers: 0, ...extra });

// ---- revive ----

test('revive: costs 30 from the wallet, once per run; continues on the same floor', () => {
  assert.equal(REVIVE_COST, 30);
  const pr = profilesWith(45);
  const g = newGame();
  for (let i = 0; i < 5; i++) step(g);
  g.coins = 7; // run coins are not used to pay
  fall(g);
  assert.ok(canRevive(g, 'free', pr.current.coins));
  assert.equal(pr.spendRevive(REVIVE_COST), true);
  assert.equal(pr.current.coins, 15);
  assert.equal(pr.current.stats.revives, 1);
  assert.equal(g.revive().type, 'revive');
  assert.equal(g.state, 'playing');
  assert.equal(g.score, 5);
  assert.equal(g.coins, 7);
  step(g);
  fall(g);
  assert.equal(canRevive(g, 'free', 999), false, 'only once per run');
  assert.equal(g.revive(), null);
});

test('revive: not offered when the wallet has less than 30; spendRevive refuses and changes nothing', () => {
  const g = newGame();
  step(g);
  fall(g);
  assert.equal(canRevive(g, 'free', 29), false);
  assert.equal(canRevive(g, 'free', 30), true);
  const pr = profilesWith(29);
  assert.equal(pr.spendRevive(REVIVE_COST), false);
  assert.equal(pr.current.coins, 29);
  assert.equal(pr.current.stats.revives, 0);
});

test('revive: never in daily or weekly; not while playing', () => {
  const g = newGame();
  step(g);
  assert.equal(canRevive(g, 'free', 100), false, 'still playing');
  fall(g);
  assert.equal(canRevive(g, 'daily', 100), false);
  assert.equal(canRevive(g, 'weekly', 100), false);
});

test('revive: main.js checks canRevive with the wallet and pays through spendRevive before game.revive', () => {
  assert.match(mainSrc, /canRevive\(game, run\.mode, profiles\.current\.coins\)/);
  assert.match(mainSrc, /profiles\.spendRevive\(REVIVE_COST\)\)\s*\{\s*game\.revive\(\)/);
});

test('revived run counts for best and ghost', () => {
  const pr = profilesWith(30);
  const g = newGame();
  for (let i = 0; i < 3; i++) step(g);
  fall(g);
  pr.spendRevive(REVIVE_COST);
  g.revive();
  for (let i = 0; i < 4; i++) step(g);
  fall(g);
  const r = pr.recordRun(run({ score: g.score, deltas: g.floorDeltas }), '2026-12-15');
  assert.equal(g.score, 7);
  assert.equal(g.floorDeltas.length, 7);
  assert.equal(r.newBest, true);
  assert.equal(pr.current.best, 7);
  assert.equal(r.newGhost, true);
  assert.equal(pr.current.ghosts.free.best, 7);
});

// ---- coinBonus after revive (#21) ----

test('coinBonus after revive: computed once on the final game over from all run coins, outside game.coins', () => {
  const g = newGame('coinBonus');
  step(g);
  g.coins = 19;
  fall(g);
  assert.equal(g.abilityCoins, 1);
  g.revive();
  assert.equal(g.abilityCoins, 0, 'reset on revive');
  assert.equal(g.coins, 19);
  step(g);
  g.coins = 25;
  fall(g);
  assert.equal(g.abilityCoins, 2);
  assert.equal(g.coins, 25);
});

test('coinBonus: wallet and lifetimeCoins get it, run-coins missions do not', () => {
  const date = '2026-12-15'; // run-floors-100, daily-runs-1, run-coins-20
  assert.ok(dailyMissions(date).some((m) => m.id === 'run-coins-20'));
  const pr = profilesWith(0);
  const r = pr.recordRun(run({ coins: 19, bonusCoins: 1 }), date);
  assert.equal(pr.current.missions.values['run-coins'], 19);
  assert.ok(!r.missionsDone.some((m) => m.id === 'run-coins-20'));
  assert.equal(pr.current.stats.lifetimeCoins, 20);
  assert.equal(pr.current.coins, 20 + r.rewardCoins);
  assert.equal(applyRunToMissions(null, run({ coins: 19, bonusCoins: 5 }), date).state.values['run-coins'], 19);
});

test('coinBonus: main.js passes abilityCoins as bonusCoins and to the game over summary', () => {
  assert.match(mainSrc, /coins: game\.coins, bonusCoins: game\.abilityCoins/);
  assert.match(mainSrc, /bonusCoins: game\.abilityCoins,\s*\n/);
  const over = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../js/ui/gameover-screen.js'), 'utf8');
  assert.match(over, /`\+\$\{summary\.bonusCoins\} 보너스`/);
});

// ---- ghosts keyed by date / week (#23) ----

test('daily ghost: shown only for the same date; another date is replaced by the first run', () => {
  const pr = profilesWith();
  pr.recordRun(run({ mode: 'daily', score: 50, deltas: [500, 500] }), '2026-12-15');
  assert.deepEqual(pr.current.ghosts.daily, { key: '2026-12-15', best: 50, deltas: [500, 500] });
  assert.deepEqual(ghostFor(pr.current, 'daily', '2026-12-15', '2026-W51')?.deltas, [500, 500]);
  assert.equal(ghostFor(pr.current, 'daily', '2026-12-16', '2026-W51'), null);
  const lower = pr.recordRun(run({ mode: 'daily', score: 30, deltas: [1] }), '2026-12-15');
  assert.equal(lower.newGhost, false);
  const next = pr.recordRun(run({ mode: 'daily', score: 5, deltas: [700] }), '2026-12-16');
  assert.equal(next.newGhost, true, 'a lower score on a new date still records');
  assert.deepEqual(pr.current.ghosts.daily, { key: '2026-12-16', best: 5, deltas: [700] });
});

test('weekly ghost: keyed by week; free ghost has no key and is kept across dates', () => {
  const pr = profilesWith();
  pr.recordRun(run({ mode: 'weekly', week: '2026-W51', score: 40, deltas: [300] }), '2026-12-15');
  assert.deepEqual(pr.current.ghosts.weekly, { key: '2026-W51', best: 40, deltas: [300] });
  assert.ok(ghostFor(pr.current, 'weekly', '2026-12-20', '2026-W51'));
  assert.equal(ghostFor(pr.current, 'weekly', '2026-12-21', '2026-W52'), null);
  const r = pr.recordRun(run({ mode: 'weekly', week: '2026-W52', score: 3, deltas: [900] }), '2026-12-21');
  assert.equal(r.newGhost, true);
  assert.equal(pr.current.ghosts.weekly.key, '2026-W52');

  pr.recordRun(run({ score: 60, deltas: [100] }), '2026-12-15');
  assert.deepEqual(pr.current.ghosts.free, { best: 60, deltas: [100] });
  assert.ok(ghostFor(pr.current, 'free', '2027-03-01', '2027-W09'));
  assert.equal(pr.recordRun(run({ score: 20, deltas: [1] }), '2027-03-01').newGhost, false);
});

test('main.js reads the ghost through ghostFor with today and this week', () => {
  assert.match(mainSrc, /ghostFor\(profiles\.current, mode, date, week\)/);
});

// ---- weekly seed and rules ----

test('weekly seed: same week = same stairs, new week = other stairs and rule; independent of the daily seed', () => {
  assert.match(mainSrc, /mode === 'weekly' \? `weekly:\$\{week\}`/);
  assert.match(mainSrc, /WEEKLY_RULES\[weekNumber\(week\) % 3\]/);
  const cols = (seed) => {
    const g = new Game(createSeededRandom(seed), seed);
    return g.stairs.slice(0, 40).map((s) => s.col).join();
  };
  const mon = weekKey(new Date(2026, 11, 14));
  const sun = weekKey(new Date(2026, 11, 20));
  const nextMon = weekKey(new Date(2026, 11, 21));
  assert.equal(mon, '2026-W51');
  assert.equal(sun, mon);
  assert.equal(nextMon, '2026-W52');
  assert.equal(cols(`weekly:${mon}`), cols(`weekly:${sun}`));
  assert.notEqual(cols(`weekly:${mon}`), cols(`weekly:${nextMon}`));
  assert.notEqual(cols(`weekly:${mon}`), cols('daily:2026-12-14'));
  const rule = (k) => WEEKLY_RULES[weekNumber(k) % 3].id;
  assert.notEqual(rule(mon), rule(nextMon));
  // rules rotate through all three over 3 weeks, also across the year boundary (2026-W53 -> 2027-W01)
  assert.equal(new Set(['2026-W50', '2026-W51', '2026-W52'].map(rule)).size, 3);
  assert.equal(weekKey(new Date(2027, 0, 1)), '2026-W53');
  assert.notEqual(rule('2026-W53'), rule('2027-W01'));
});

// ---- abilities off in weekly ----

test('weekly: abilities off; a weekly game behaves like no ability', () => {
  for (const id of ['shadow', 'gold', 'gold-bat']) assert.equal(abilityFor(id, 'weekly'), null);
  const g = newGame(abilityFor('gold', 'weekly'), 'w', { rule: WEEKLY_RULES[0] });
  assert.equal(g.shield, false);
  step(g);
  g.coins = 50;
  fall(g);
  assert.equal(g.abilityCoins, 0);
  assert.equal(newGame(abilityFor('shadow', 'weekly')).shield, false);
});

// ---- weekly-1, weeklyRuns, revives ----

test('weekly-1 achievement: one weekly run completes it; weeklyRuns counts weekly runs only', () => {
  const pr = profilesWith();
  let r = pr.recordRun(run(), '2026-12-15');
  r = pr.recordRun(run({ mode: 'daily' }), '2026-12-15');
  assert.equal(pr.current.stats.weeklyRuns, 0);
  assert.ok(!pr.current.achievements.includes('weekly-1'));
  r = pr.recordRun(run({ mode: 'weekly', week: '2026-W51', score: 12 }), '2026-12-15');
  assert.equal(pr.current.stats.weeklyRuns, 1);
  assert.ok(r.achievementsDone.some((a) => a.id === 'weekly-1'));
  assert.equal(ACHIEVEMENTS.find((a) => a.id === 'weekly-1').reward, r.achievementsDone.find((a) => a.id === 'weekly-1').reward);
  assert.deepEqual(pr.current.weekly, { key: '2026-W51', best: 12 });
  assert.equal(weeklyBestOf(pr.current, '2026-W52'), 0);
  r = pr.recordRun(run({ mode: 'weekly', week: '2026-W51' }), '2026-12-16');
  assert.ok(!r.achievementsDone.some((a) => a.id === 'weekly-1'), 'only once');
  assert.equal(pr.current.stats.weeklyRuns, 2);
  assert.equal(pr.current.stats.runs, 4);
  assert.equal(pr.current.stats.dailyRuns, 1);
});

test('revives stat counts each paid revive and survives save/load', () => {
  const s = new MemoryStorage();
  const pr = new Profiles(s);
  pr.add('a');
  pr.current.coins = 70;
  pr.spendRevive(REVIVE_COST);
  pr.spendRevive(REVIVE_COST);
  assert.equal(pr.spendRevive(REVIVE_COST), false);
  assert.equal(pr.current.stats.revives, 2);
  assert.equal(new Profiles(s).current.stats.revives, 2);
  assert.equal(new Profiles(s).current.coins, 10);
});
