// Family player profiles (name, best score, coins, owned characters), persisted in localStorage.
// Records live only in this browser on this device.
import { CHARACTERS, DEFAULT_CHARACTER_ID, findCharacter } from './characters.js';

const STORAGE_KEY = 'kongkong-stairs:v1';
export const MAX_NAME_LENGTH = 10;

function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function toCount(value) {
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

// Saved data can be from an older build or edited by hand; keep only valid fields.
function normalizePlayer(raw) {
  if (!raw || typeof raw.id !== 'string' || typeof raw.name !== 'string') return null;
  const name = raw.name.trim().slice(0, MAX_NAME_LENGTH);
  if (!name) return null;
  const owned = new Set([DEFAULT_CHARACTER_ID]);
  if (Array.isArray(raw.owned)) {
    for (const id of raw.owned) if (findCharacter(id)) owned.add(id);
  }
  return {
    id: raw.id,
    name,
    best: toCount(raw.best),
    coins: toCount(raw.coins),
    owned: CHARACTERS.filter((c) => owned.has(c.id)).map((c) => c.id),
    selected: owned.has(raw.selected) ? raw.selected : DEFAULT_CHARACTER_ID,
  };
}

function normalizeData(raw) {
  const players = [];
  const names = new Set();
  for (const item of Array.isArray(raw?.players) ? raw.players : []) {
    const player = normalizePlayer(item);
    if (player && !names.has(player.name) && !players.some((p) => p.id === player.id)) {
      players.push(player);
      names.add(player.name);
    }
  }
  const currentId = players.some((p) => p.id === raw?.currentId) ? raw.currentId : (players[0]?.id ?? null);
  return { players, currentId };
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

  ranking() {
    return [...this.data.players].sort((a, b) => b.best - a.best || a.name.localeCompare(b.name, 'ko'));
  }

  add(rawName) {
    const name = rawName.trim();
    if (!name) return { ok: false, error: '이름을 입력해 주세요.' };
    if (name.length > MAX_NAME_LENGTH) return { ok: false, error: `이름은 ${MAX_NAME_LENGTH}자까지 쓸 수 있어요.` };
    if (this.data.players.some((p) => p.name === name)) return { ok: false, error: '같은 이름이 이미 있어요.' };
    const player = {
      id: newId(),
      name,
      best: 0,
      coins: 0,
      owned: [DEFAULT_CHARACTER_ID],
      selected: DEFAULT_CHARACTER_ID,
    };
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

  // Returns the best score before this run so callers can tell whether it was beaten.
  recordRun(score, coins) {
    const player = this.#requireCurrent();
    const previousBest = player.best;
    player.best = Math.max(player.best, score);
    player.coins += coins;
    this.#save();
    return { previousBest, newBest: score > previousBest };
  }

  buy(characterId) {
    const player = this.#requireCurrent();
    const character = findCharacter(characterId);
    if (!character) return { ok: false, error: '없는 캐릭터예요.' };
    if (player.owned.includes(characterId)) return { ok: false, error: '이미 가지고 있어요.' };
    if (player.coins < character.cost) return { ok: false, error: '코인이 모자라요.' };
    player.coins -= character.cost;
    player.owned = CHARACTERS.filter((c) => c.id === characterId || player.owned.includes(c.id)).map((c) => c.id);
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
