// Family player profiles, persisted in localStorage. Records live only in this browser on this device.
//
// A run is { mode: 'free' | 'daily', score, coins, maxCombo, fevers }.
import { CHARACTERS, DEFAULT_CHARACTER_ID, charactersUnlockedBy, findCharacter } from './characters.js';
import {
  ACHIEVEMENTS,
  MISSION_KIND_IDS,
  applyRunToMissions,
  dailyMissions,
  missionStateFor,
  newlyCompletedAchievements,
} from './missions.js';

const STORAGE_KEY = 'kongkong-stairs:v1';
const MAX_NAME_LENGTH = 10;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const STAT_KEYS = ['runs', 'dailyRuns', 'lifetimeCoins', 'bestCombo', 'fevers', 'rocketsUsed', 'nearMisses', 'bossClears', 'weeklyRuns', 'revives'];
const WEEK_PATTERN = /^\d{4}-W\d{2}$/;
const GHOST_MODES = ['free', 'daily', 'weekly'];
const GHOST_MAX_FLOORS = 3000;

function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function toCount(value) {
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

function isDate(value) {
  return typeof value === 'string' && DATE_PATTERN.test(value);
}

function normalizeGhosts(raw) {
  const ghosts = {};
  for (const mode of GHOST_MODES) {
    const ghost = raw?.[mode];
    if (!Array.isArray(ghost?.deltas) || ghost.deltas.length === 0 || ghost.deltas.length > GHOST_MAX_FLOORS) continue;
    if (!ghost.deltas.every((d) => Number.isInteger(d) && d >= 0)) continue;
    const best = toCount(ghost.best);
    if (best <= 0) continue;
    const pattern = GHOST_KEY_PATTERNS[mode];
    if (pattern) {
      if (typeof ghost.key !== 'string' || !pattern.test(ghost.key)) continue;
      ghosts[mode] = { key: ghost.key, best, deltas: ghost.deltas.slice() };
    } else {
      ghosts[mode] = { best, deltas: ghost.deltas.slice() };
    }
  }
  return ghosts;
}

// daily/weekly ghosts belong to one date / ISO week ("YYYY-MM-DD" / "YYYY-Www"); free has no key.
const GHOST_KEY_PATTERNS = { daily: DATE_PATTERN, weekly: WEEK_PATTERN };

function ghostKeyOf(mode, date, week) {
  return mode === 'daily' ? date : mode === 'weekly' ? week : null;
}

// The saved ghost for this mode, or null when it belongs to another date/week.
export function ghostFor(player, mode, date, week) {
  const ghost = player?.ghosts?.[mode];
  if (!ghost) return null;
  if (GHOST_KEY_PATTERNS[mode] && ghost.key !== ghostKeyOf(mode, date, week)) return null;
  return ghost;
}

function emptyStats() {
  return Object.fromEntries(STAT_KEYS.map((key) => [key, 0]));
}

function sortedCharacterIds(ids) {
  return CHARACTERS.filter((c) => ids.has(c.id)).map((c) => c.id);
}

// Saved data can be from an older build or edited by hand; keep only valid fields.
function normalizePlayer(raw) {
  if (!raw || typeof raw.id !== 'string' || typeof raw.name !== 'string') return null;
  const name = raw.name.trim().slice(0, MAX_NAME_LENGTH);
  if (!name) return null;

  const achievements = Array.isArray(raw.achievements)
    ? ACHIEVEMENTS.filter((a) => raw.achievements.includes(a.id)).map((a) => a.id)
    : [];

  const owned = new Set([DEFAULT_CHARACTER_ID]);
  if (Array.isArray(raw.owned)) {
    for (const id of raw.owned) if (findCharacter(id)) owned.add(id);
  }
  for (const id of achievements) for (const c of charactersUnlockedBy(id)) owned.add(c.id);

  const stats = emptyStats();
  for (const key of STAT_KEYS) stats[key] = toCount(raw.stats?.[key]);

  const daily = isDate(raw.daily?.date) ? { date: raw.daily.date, best: toCount(raw.daily.best) } : null;

  const weekly = typeof raw.weekly?.key === 'string' && WEEK_PATTERN.test(raw.weekly.key)
    ? { key: raw.weekly.key, best: toCount(raw.weekly.best) }
    : null;
  const ghosts = normalizeGhosts(raw.ghosts);

  let missions = null;
  if (isDate(raw.missions?.date)) {
    const values = {};
    for (const kind of MISSION_KIND_IDS) {
      if (raw.missions.values?.[kind] !== undefined) values[kind] = toCount(raw.missions.values[kind]);
    }
    const validIds = dailyMissions(raw.missions.date).map((m) => m.id);
    const done = Array.isArray(raw.missions.done) ? validIds.filter((id) => raw.missions.done.includes(id)) : [];
    missions = { date: raw.missions.date, values, done };
  }

  return {
    id: raw.id,
    name,
    best: toCount(raw.best),
    coins: toCount(raw.coins),
    owned: sortedCharacterIds(owned),
    selected: owned.has(raw.selected) ? raw.selected : DEFAULT_CHARACTER_ID,
    stats,
    daily,
    weekly,
    ghosts,
    missions,
    achievements,
  };
}

function normalizeData(raw) {
  const players = [];
  for (const item of Array.isArray(raw?.players) ? raw.players : []) {
    const player = normalizePlayer(item);
    if (player && !players.some((p) => p.id === player.id || p.name === player.name)) players.push(player);
  }
  const currentId = players.some((p) => p.id === raw?.currentId) ? raw.currentId : (players[0]?.id ?? null);
  return { players, currentId };
}

export function dailyBestOf(player, date) {
  return player.daily?.date === date ? player.daily.best : 0;
}

// weekly.best counts only for its own week; another week's record reads as 0.
export function weeklyBestOf(player, week) {
  return player.weekly?.key === week ? player.weekly.best : 0;
}

export class Profiles {
  constructor(storage) {
    this.storage = storage;
    this.data = this.#load();
  }

  get players() {
    return this.data.players;
  }

  get current() {
    return this.data.players.find((p) => p.id === this.data.currentId) ?? null;
  }

  // mode 'free': everyone by best score. mode 'daily': only players who played today's stairs.
  ranking(mode, date) {
    const scoreOf = (p) => (mode === 'daily' ? dailyBestOf(p, date) : p.best);
    return this.data.players
      .map((player) => ({ player, score: scoreOf(player) }))
      .filter((entry) => mode !== 'daily' || entry.score > 0)
      .sort((a, b) => b.score - a.score || a.player.name.localeCompare(b.player.name, 'ko'));
  }

  // Today's missions for the current player, with progress.
  todayMissions(date) {
    const state = missionStateFor(this.#requireCurrent().missions, date);
    return dailyMissions(date).map((mission) => ({
      ...mission,
      progress: Math.min(mission.target, state.values[mission.kind] ?? 0),
      done: state.done.includes(mission.id),
    }));
  }

  add(rawName) {
    const name = rawName.trim();
    if (!name) return { ok: false, error: '이름을 입력해 주세요.' };
    if (name.length > MAX_NAME_LENGTH) return { ok: false, error: `이름은 ${MAX_NAME_LENGTH}자까지 쓸 수 있어요.` };
    if (this.data.players.some((p) => p.name === name)) return { ok: false, error: '같은 이름이 이미 있어요.' };
    const player = normalizePlayer({ id: newId(), name });
    this.data.players.push(player);
    this.data.currentId = player.id;
    this.#save();
    return { ok: true };
  }

  remove(id) {
    this.data.players = this.data.players.filter((p) => p.id !== id);
    if (this.data.currentId === id) this.data.currentId = this.data.players[0]?.id ?? null;
    this.#save();
  }

  select(id) {
    if (!this.data.players.some((p) => p.id === id)) return;
    this.data.currentId = id;
    this.#save();
  }

  // Applies a finished run to the current player: records, coins, stats, missions, achievements.
  // run.bonusCoins (coinBonus ability) goes to the wallet and lifetimeCoins, not to run-coins missions.
  // A weekly run also carries run.week ("YYYY-Www"); run.deltas (ghost floor times) is optional.
  recordRun(run, date) {
    const player = this.#requireCurrent();
    const isDaily = run.mode === 'daily';
    const isWeekly = run.mode === 'weekly';

    const previousBest = player.best;
    player.best = Math.max(previousBest, run.score);
    const previousDailyBest = isDaily ? dailyBestOf(player, date) : 0;
    if (isDaily) player.daily = { date, best: Math.max(previousDailyBest, run.score) };
    const previousWeeklyBest = isWeekly ? weeklyBestOf(player, run.week) : 0;
    if (isWeekly) player.weekly = { key: run.week, best: Math.max(previousWeeklyBest, run.score) };

    // Ghost: only a new best for this mode replaces the saved one.
    // daily/weekly: a ghost from another date/week is ignored, so the first run of a new one is saved.
    const ghost = ghostFor(player, run.mode, date, run.week);
    let newGhost = false;
    if (Array.isArray(run.deltas) && run.deltas.length > 0 && run.score > (ghost?.best ?? 0)) {
      const key = ghostKeyOf(run.mode, date, run.week);
      const deltas = run.deltas.slice(0, GHOST_MAX_FLOORS).map((d) => Math.max(0, Math.round(d)));
      player.ghosts[run.mode] = key ? { key, best: run.score, deltas } : { best: run.score, deltas };
      newGhost = true;
    }

    const stats = player.stats;
    stats.runs += 1;
    if (isDaily) stats.dailyRuns += 1;
    if (isWeekly) stats.weeklyRuns += 1;
    const bonusCoins = toCount(run.bonusCoins);
    stats.lifetimeCoins += run.coins + bonusCoins;
    stats.bestCombo = Math.max(stats.bestCombo, run.maxCombo);
    stats.fevers += run.fevers;
    stats.rocketsUsed += toCount(run.rocketsUsed);
    stats.nearMisses += toCount(run.nearMisses);
    stats.bossClears += toCount(run.bossClears);

    const missionResult = applyRunToMissions(player.missions, run, date);
    player.missions = missionResult.state;
    const achievementsDone = newlyCompletedAchievements({ ...stats, best: player.best }, player.achievements);
    player.achievements = [...player.achievements, ...achievementsDone.map((a) => a.id)];

    const unlockedCharacters = achievementsDone
      .flatMap((a) => charactersUnlockedBy(a.id))
      .filter((c) => !player.owned.includes(c.id));
    player.owned = sortedCharacterIds(new Set([...player.owned, ...unlockedCharacters.map((c) => c.id)]));

    const rewardCoins = [...missionResult.completed, ...achievementsDone].reduce((sum, item) => sum + item.reward, 0);
    player.coins += run.coins + bonusCoins + rewardCoins;
    this.#save();

    return {
      previousBest,
      newBest: run.score > previousBest,
      previousDailyBest,
      newDailyBest: isDaily && run.score > previousDailyBest,
      previousWeeklyBest,
      newWeeklyBest: isWeekly && run.score > previousWeeklyBest,
      newGhost,
      missionsDone: missionResult.completed,
      achievementsDone,
      unlockedCharacters,
      rewardCoins,
    };
  }

  // Revive: pays REVIVE cost from the saved coins (not the current run's coins).
  spendRevive(cost) {
    const player = this.#requireCurrent();
    if (player.coins < cost) return false;
    player.coins -= cost;
    player.stats.revives += 1;
    this.#save();
    return true;
  }

  buy(characterId) {
    const player = this.#requireCurrent();
    const character = findCharacter(characterId);
    if (!character) return { ok: false, error: '없는 캐릭터예요.' };
    if (player.owned.includes(characterId)) return { ok: false, error: '이미 가지고 있어요.' };
    if (character.achievement) return { ok: false, error: '업적을 달성하면 얻는 캐릭터예요.' };
    if (player.coins < character.cost) return { ok: false, error: '코인이 모자라요.' };
    player.coins -= character.cost;
    player.owned = sortedCharacterIds(new Set([...player.owned, characterId]));
    player.selected = characterId;
    this.#save();
    return { ok: true };
  }

  choose(characterId) {
    const player = this.#requireCurrent();
    if (!player.owned.includes(characterId)) return;
    player.selected = characterId;
    this.#save();
  }

  #requireCurrent() {
    const player = this.current;
    if (!player) throw new Error('선택된 플레이어가 없습니다.');
    return player;
  }

  #load() {
    try {
      const text = this.storage.getItem(STORAGE_KEY);
      return normalizeData(text ? JSON.parse(text) : null);
    } catch (error) {
      console.warn('저장된 기록을 읽지 못해 새로 시작합니다.', error);
      return normalizeData(null);
    }
  }

  #save() {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch (error) {
      console.warn('기록을 저장하지 못했습니다. 이번 접속 동안만 유지됩니다.', error);
    }
  }
}
