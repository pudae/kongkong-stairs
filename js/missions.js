// Daily missions and one-time achievements. Pure rules; Profiles stores the results.
//
// A run is { mode: 'free' | 'daily', score, coins, maxCombo, fevers }.
import { createSeededRandom } from './random.js';

// How one run changes today's progress value for each mission kind.
const MISSION_KINDS = {
  'run-floors': { combine: 'max', valueOf: (run) => run.score, title: (n) => `한 판에 ${n}층 오르기` },
  'run-coins': { combine: 'max', valueOf: (run) => run.coins, title: (n) => `한 판에 코인 ${n}개 모으기` },
  'run-combo': { combine: 'max', valueOf: (run) => run.maxCombo, title: (n) => `콤보 ${n} 달성하기` },
  'run-fevers': { combine: 'max', valueOf: (run) => run.fevers, title: (n) => `한 판에 피버 ${n}번 하기` },
  'day-runs': { combine: 'sum', valueOf: () => 1, title: (n) => `오늘 ${n}판 하기` },
  'day-floors': { combine: 'sum', valueOf: (run) => run.score, title: (n) => `오늘 모두 합쳐 ${n}층 오르기` },
  'daily-runs': { combine: 'sum', valueOf: (run) => (run.mode === 'daily' ? 1 : 0), title: (n) => `오늘의 계단 ${n}번 하기` },
};

export const MISSION_KIND_IDS = Object.keys(MISSION_KINDS);

const MISSION_POOL = [
  { kind: 'run-floors', target: 50, reward: 10 },
  { kind: 'run-floors', target: 100, reward: 20 },
  { kind: 'run-floors', target: 150, reward: 30 },
  { kind: 'run-coins', target: 10, reward: 10 },
  { kind: 'run-coins', target: 20, reward: 20 },
  { kind: 'run-combo', target: 30, reward: 10 },
  { kind: 'run-combo', target: 60, reward: 20 },
  { kind: 'run-fevers', target: 1, reward: 15 },
  { kind: 'run-fevers', target: 2, reward: 30 },
  { kind: 'day-runs', target: 3, reward: 10 },
  { kind: 'day-runs', target: 5, reward: 15 },
  { kind: 'day-floors', target: 300, reward: 20 },
  { kind: 'day-floors', target: 600, reward: 30 },
  { kind: 'daily-runs', target: 1, reward: 10 },
].map((mission) => ({
  ...mission,
  id: `${mission.kind}-${mission.target}`,
  title: MISSION_KINDS[mission.kind].title(mission.target),
}));

const DAILY_MISSION_COUNT = 3;

// The same three missions for everyone on the same date; no two share a kind.
export function dailyMissions(date) {
  const random = createSeededRandom(`missions:${date}`);
  const shuffled = [...MISSION_POOL];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const picked = [];
  for (const mission of shuffled) {
    if (picked.length === DAILY_MISSION_COUNT) break;
    if (!picked.some((m) => m.kind === mission.kind)) picked.push(mission);
  }
  return picked;
}

// state: { date, values: { [kind]: number }, done: [missionId] } for one player, or null.
export function missionStateFor(state, date) {
  return state?.date === date ? state : { date, values: {}, done: [] };
}

export function applyRunToMissions(state, run, date) {
  const current = missionStateFor(state, date);
  const missions = dailyMissions(date);
  const values = { ...current.values };
  for (const { kind } of missions) {
    const { combine, valueOf } = MISSION_KINDS[kind];
    const before = values[kind] ?? 0;
    values[kind] = combine === 'max' ? Math.max(before, valueOf(run)) : before + valueOf(run);
  }
  const completed = missions.filter((m) => !current.done.includes(m.id) && values[m.kind] >= m.target);
  return {
    state: { date, values, done: [...current.done, ...completed.map((m) => m.id)] },
    completed,
  };
}

// stats: { best, runs, dailyRuns, lifetimeCoins, bestCombo, fevers }
export const ACHIEVEMENTS = [
  { id: 'best-50', title: '50층 오르기', reward: 20, isDone: (s) => s.best >= 50 },
  { id: 'best-100', title: '100층 오르기', reward: 40, isDone: (s) => s.best >= 100 },
  { id: 'best-200', title: '200층 오르기', reward: 80, isDone: (s) => s.best >= 200 },
  { id: 'best-300', title: '300층 오르기', reward: 120, isDone: (s) => s.best >= 300 },
  { id: 'best-500', title: '500층 오르기', reward: 200, isDone: (s) => s.best >= 500 },
  { id: 'combo-50', title: '콤보 50 달성하기', reward: 30, isDone: (s) => s.bestCombo >= 50 },
  { id: 'combo-100', title: '콤보 100 달성하기', reward: 60, isDone: (s) => s.bestCombo >= 100 },
  { id: 'fever-1', title: '처음으로 피버 하기', reward: 20, isDone: (s) => s.fevers >= 1 },
  { id: 'fever-30', title: '피버 모두 30번 하기', reward: 80, isDone: (s) => s.fevers >= 30 },
  { id: 'coins-300', title: '코인 모두 300개 모으기', reward: 30, isDone: (s) => s.lifetimeCoins >= 300 },
  { id: 'coins-1000', title: '코인 모두 1000개 모으기', reward: 100, isDone: (s) => s.lifetimeCoins >= 1000 },
  { id: 'runs-30', title: '모두 30판 하기', reward: 30, isDone: (s) => s.runs >= 30 },
  { id: 'runs-100', title: '모두 100판 하기', reward: 80, isDone: (s) => s.runs >= 100 },
  { id: 'daily-10', title: '오늘의 계단 모두 10번 하기', reward: 50, isDone: (s) => s.dailyRuns >= 10 },
];

export function findAchievement(id) {
  return ACHIEVEMENTS.find((a) => a.id === id) ?? null;
}

export function newlyCompletedAchievements(stats, doneIds) {
  return ACHIEVEMENTS.filter((a) => !doneIds.includes(a.id) && a.isDone(stats));
}
