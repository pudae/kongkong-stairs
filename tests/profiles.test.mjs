import test from 'node:test';
import assert from 'node:assert/strict';
import { importWithInternals, MemoryStorage } from './helpers.mjs';

const { Profiles, normalizePlayer, normalizeData, STAT_KEYS, dailyBestOf } =
  await importWithInternals('profiles.js', ['normalizePlayer', 'normalizeData', 'STAT_KEYS', 'STORAGE_KEY']);
const KEY = 'kongkong-stairs:v1';

test('STAT_KEYS', () => {
  assert.deepEqual(STAT_KEYS, ['runs', 'dailyRuns', 'lifetimeCoins', 'bestCombo', 'fevers', 'rocketsUsed', 'nearMisses', 'bossClears', 'weeklyRuns', 'revives']);
});

test('normalizePlayer rejects invalid', () => {
  assert.equal(normalizePlayer(null), null);
  assert.equal(normalizePlayer({ id: 1, name: 'a' }), null);
  assert.equal(normalizePlayer({ id: 'x' }), null);
  assert.equal(normalizePlayer({ id: 'x', name: '   ' }), null);
});

test('normalizePlayer defaults', () => {
  assert.deepEqual(normalizePlayer({ id: 'x', name: ' 진모 ' }), {
    id: 'x', name: '진모', best: 0, coins: 0, owned: ['green'], selected: 'green',
    stats: { runs: 0, dailyRuns: 0, lifetimeCoins: 0, bestCombo: 0, fevers: 0, rocketsUsed: 0, nearMisses: 0, bossClears: 0, weeklyRuns: 0, revives: 0 },
    daily: null, weekly: null, ghosts: {}, missions: null, achievements: [],
  });
});

test('normalizePlayer cleans fields', () => {
  const p = normalizePlayer({
    id: 'x', name: '가나다라마바사아자차카타', best: 12.5, coins: -3,
    owned: ['pink', 'nope', 'blue'], selected: 'red',
    stats: { runs: 4, dailyRuns: '2', lifetimeCoins: -1, bestCombo: 7, fevers: 1, extra: 9 },
    daily: { date: '2026-12-15', best: 30 },
    missions: { date: 'bad' },
    achievements: ['best-300', 'unknown'],
  });
  assert.equal(p.name, '가나다라마바사아자차');
  assert.equal(p.best, 0);
  assert.equal(p.coins, 0);
  assert.deepEqual(p.owned, ['green', 'blue', 'pink', 'gold'], 'owned sorted by CHARACTERS order, achievement unlocks added');
  assert.equal(p.selected, 'green');
  assert.deepEqual(p.stats, { runs: 4, dailyRuns: 0, lifetimeCoins: 0, bestCombo: 7, fevers: 1, rocketsUsed: 0, nearMisses: 0, bossClears: 0, weeklyRuns: 0, revives: 0 });
  assert.deepEqual(p.daily, { date: '2026-12-15', best: 30 });
  assert.equal(p.missions, null);
  assert.deepEqual(p.achievements, ['best-300']);
});

test('old 5-key stats save loads with rocketsUsed/nearMisses filled as 0 (+ weeklyRuns/revives)', () => {
  const oldStats = { runs: 3, dailyRuns: 1, lifetimeCoins: 50, bestCombo: 12, fevers: 2 };
  const expected = { ...oldStats, rocketsUsed: 0, nearMisses: 0, bossClears: 0, weeklyRuns: 0, revives: 0 };
  assert.deepEqual(normalizePlayer({ id: 'x', name: 'old', stats: oldStats }).stats, expected);
  const s = new MemoryStorage({ [KEY]: JSON.stringify({ players: [{ id: 'p', name: 'P', stats: oldStats }], currentId: 'p' }) });
  assert.deepEqual(new Profiles(s).current.stats, expected);
});

test('old 7-key stats save loads with bossClears filled as 0 (+ weeklyRuns/revives)', () => {
  const oldStats = { runs: 3, dailyRuns: 1, lifetimeCoins: 50, bestCombo: 12, fevers: 2, rocketsUsed: 4, nearMisses: 1 };
  const expected = { ...oldStats, bossClears: 0, weeklyRuns: 0, revives: 0 };
  assert.deepEqual(normalizePlayer({ id: 'x', name: 'old', stats: oldStats }).stats, expected);
  const s = new MemoryStorage({ [KEY]: JSON.stringify({ players: [{ id: 'p', name: 'P', stats: oldStats }], currentId: 'p' }) });
  assert.deepEqual(new Profiles(s).current.stats, expected);
});

test('normalizePlayer missions keep only valid kinds and today ids', () => {
  const p = normalizePlayer({ id: 'x', name: 'a', missions: { date: '2026-12-15', values: { 'day-runs': 2, bogus: 5, 'run-coins': -1 }, done: ['nope'] } });
  assert.deepEqual(p.missions, { date: '2026-12-15', values: { 'day-runs': 2, 'run-coins': 0 }, done: [] });
});

test('normalizeData dedups by id and name, fixes currentId', () => {
  const d = normalizeData({ players: [{ id: 'a', name: 'A' }, { id: 'a', name: 'B' }, { id: 'c', name: 'A' }, { id: 'd', name: 'D' }], currentId: 'zz' });
  assert.deepEqual(d.players.map((p) => p.id), ['a', 'd']);
  assert.equal(d.currentId, 'a');
  assert.deepEqual(normalizeData(null), { players: [], currentId: null });
});

test('Profiles loads from fake storage; broken JSON starts fresh', (t) => {
  t.mock.method(console, 'warn', () => {});
  assert.equal(new Profiles(new MemoryStorage({ [KEY]: '{bad' })).players.length, 0);
  const s = new MemoryStorage({ [KEY]: JSON.stringify({ players: [{ id: 'p', name: 'P', best: 5 }], currentId: 'p' }) });
  const pr = new Profiles(s);
  assert.equal(pr.current.best, 5);
});

test('Profiles add/select/remove persist', () => {
  const s = new MemoryStorage();
  const pr = new Profiles(s);
  assert.equal(pr.add('  ').ok, false);
  assert.equal(pr.add('12345678901').ok, false);
  assert.equal(pr.add('진모').ok, true);
  assert.equal(pr.add('진모').ok, false);
  pr.add('엄마');
  assert.equal(pr.current.name, '엄마');
  const saved = JSON.parse(s.getItem(KEY));
  assert.equal(saved.players.length, 2);
  pr.select(pr.players[0].id);
  assert.equal(pr.current.name, '진모');
  pr.remove(pr.current.id);
  assert.equal(new Profiles(s).current.name, '엄마');
});

test('recordRun updates records/stats and storage round-trips through normalize', () => {
  const s = new MemoryStorage();
  const pr = new Profiles(s);
  pr.add('진모');
  const r = pr.recordRun({ mode: 'daily', score: 120, coins: 15, maxCombo: 40, fevers: 1 }, '2026-12-15');
  assert.equal(r.newBest, true);
  assert.equal(r.newDailyBest, true);
  const p = pr.current;
  assert.equal(p.best, 120);
  assert.equal(dailyBestOf(p, '2026-12-15'), 120);
  assert.equal(dailyBestOf(p, '2026-12-16'), 0);
  assert.deepEqual(p.stats, { runs: 1, dailyRuns: 1, lifetimeCoins: 15, bestCombo: 40, fevers: 1, rocketsUsed: 0, nearMisses: 0, bossClears: 0, weeklyRuns: 0, revives: 0 });
  assert.equal(p.coins, 15 + r.rewardCoins);
  assert.deepEqual(new Profiles(s).current, JSON.parse(JSON.stringify(p)));
});

test('buy / choose', () => {
  const pr = new Profiles(new MemoryStorage());
  pr.add('a');
  assert.equal(pr.buy('blue').error, '코인이 모자라요.');
  pr.current.coins = 25;
  assert.equal(pr.buy('blue').ok, true);
  assert.equal(pr.current.coins, 5);
  assert.equal(pr.current.selected, 'blue');
  assert.equal(pr.buy('shadow').ok, false);
  pr.choose('red');
  assert.equal(pr.current.selected, 'blue');
  pr.choose('green');
  assert.equal(pr.current.selected, 'green');
});

test('old 8-key save without ghosts/weekly loads with M5 fields as defaults', () => {
  const oldStats = { runs: 3, dailyRuns: 1, lifetimeCoins: 50, bestCombo: 12, fevers: 2, rocketsUsed: 4, nearMisses: 1, bossClears: 2 };
  const old = { id: 'p', name: 'P', best: 40, coins: 9, stats: oldStats, daily: { date: '2026-12-14', best: 30 } };
  for (const p of [normalizePlayer(old), new Profiles(new MemoryStorage({ [KEY]: JSON.stringify({ players: [old], currentId: 'p' }) })).current]) {
    assert.deepEqual(p.stats, { ...oldStats, weeklyRuns: 0, revives: 0 });
    assert.equal(p.weekly, null);
    assert.deepEqual(p.ghosts, {});
    assert.deepEqual(p.daily, { date: '2026-12-14', best: 30 });
  }
});

test('weekly and ghosts are validated on load', () => {
  const p = normalizePlayer({ id: 'x', name: 'a', weekly: { key: '2026-W51', best: 7 }, ghosts: {
    free: { best: 5, deltas: [100, 200] }, daily: { best: 5, deltas: [1] }, weekly: { key: '2026-51', best: 3, deltas: [1] } } });
  assert.deepEqual(p.weekly, { key: '2026-W51', best: 7 });
  assert.deepEqual(p.ghosts, { free: { best: 5, deltas: [100, 200] } }, 'daily without key and bad week key are dropped');
  assert.equal(normalizePlayer({ id: 'x', name: 'a', weekly: { key: 'bad', best: 1 } }).weekly, null);
});
