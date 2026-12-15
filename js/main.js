import { loadSheetImages } from './assets.js';
import { Sfx } from './audio.js';
import { todayKey, weekKey, weekNumber } from './calendar.js';
import { buildCharacterArt } from './character-art.js';
import { DEFAULT_CHARACTER_ID, abilityFor } from './characters.js';
import { Game, REVIVE_COST, REVIVE_SECONDS, WEEKLY_RULES, canRevive } from './game.js';
import { bindInput } from './input.js';
import { Profiles, dailyBestOf, ghostFor, weeklyBestOf } from './profiles.js';
import { createSeededRandom } from './random.js';
import { Renderer } from './renderer.js';
import { THEME_FLOORS, THEMES, themeIndexAt } from './themes.js';
import { UI } from './ui/ui.js';

const GAME_OVER_DELAY_MS = 1200; // lets the slow-motion fall play before the result screen
const MAX_FRAME_SECONDS = 0.05; // a long pause (hidden tab) must not drain the gauge at once
const HEARTBEAT_GAUGE = 0.25; // heartbeat sound below this gauge level, faster as it drops

// localStorage can be blocked (e.g. some private modes); fall back to keeping records in memory.
function browserStorage() {
  try {
    const storage = window.localStorage;
    storage.getItem('');
    return storage;
  } catch (error) {
    console.warn('이 브라우저에서는 기록을 저장할 수 없습니다.', error);
    const memory = new Map();
    return { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
  }
}

// Record markers for one run: the current player's record and everyone else's on this device.
// Players with the same record share one flag.
function recordFlags(profiles, mode, date, week) {
  const me = profiles.current;
  const byHeight = new Map();
  for (const player of profiles.players) {
    const height = mode === 'daily' ? dailyBestOf(player, date) : mode === 'weekly' ? weeklyBestOf(player, week) : player.best;
    if (height <= 0) continue;
    const flag = byHeight.get(height) ?? { height, own: false, others: [], passed: false };
    if (player.id === me.id) flag.own = true;
    else flag.others.push(player.name);
    byHeight.set(height, flag);
  }
  return [...byHeight.values()].map((flag) => ({
    ...flag,
    label: [...(flag.own ? ['내 기록'] : []), ...flag.others].join(' · '),
  }));
}

async function main() {
  const images = await loadSheetImages();
  const art = buildCharacterArt(images.characters);
  const canvas = document.getElementById('stage');
  const profiles = new Profiles(browserStorage());
  const renderer = new Renderer(canvas, images, art);
  const sfx = new Sfx();

  let session = 'menu'; // 'menu' | 'playing' | 'reviving' | 'ending'
  let reviveLeft = 0; // seconds left on the 「이어하기」 offer
  let game = new Game(Math.random); // also drawn behind the menus
  let run = null; // { mode, date, flags, overtaken } while a run is played
  let heartbeatTimer = 0;
  let paused = false;
  let resumed = false; // the first frame after resuming starts from dt 0
  const pauseButton = document.getElementById('btn-pause');
  const pauseOverlay = document.getElementById('pause-overlay');

  const setPaused = (value) => {
    if (value && session !== 'playing') return;
    if (!value && paused) resumed = true;
    paused = value;
    pauseOverlay.hidden = !paused;
  };

  const showMenuStage = () => {
    game = new Game(Math.random);
    renderer.reset(game, []);
  };

  const startRun = (mode) => {
    sfx.unlock();
    const date = todayKey();
    const week = weekKey();
    const seed = mode === 'daily' ? `daily:${date}` : mode === 'weekly' ? `weekly:${week}` : `free:${Math.random()}`;
    const ability = abilityFor(profiles.current?.selected ?? DEFAULT_CHARACTER_ID, mode);
    const rule = mode === 'weekly' ? WEEKLY_RULES[weekNumber(week) % 3] : null;
    const ghost = ghostFor(profiles.current, mode, date, week)?.deltas ?? null;
    const seeded = mode === 'daily' || mode === 'weekly';
    game = new Game(seeded ? createSeededRandom(seed) : Math.random, seed, ability, { rule, ghost });
    run = { mode, date, week, flags: recordFlags(profiles, mode, date, week), overtaken: [] };
    renderer.reset(game, run.flags);
    session = 'playing';
    setPaused(false);
    heartbeatTimer = 0;
    run.firstRecord = profiles.current.best <= 0; // previous best 0: 「첫 기록!」 at floor 1, once
    ui.showGame(mode);
    ui.hud.update(game);
  };

  const ui = new UI({
    profiles,
    art,
    onStart: startRun,
    onHome: () => {
      showMenuStage();
      ui.show('title');
    },
  });

  // Banners for passing a record flag or a 100-floor milestone, right after a step.
  const announceProgress = () => {
    const floor = game.score;
    const passed = run.flags.filter((flag) => !flag.passed && floor > flag.height);
    for (const flag of passed) {
      flag.passed = true;
      run.overtaken.push(...flag.others);
    }
    const lines = [];
    let tone = 'gold';
    if (floor % THEME_FLOORS === 0) {
      const index = themeIndexAt(floor);
      const reachedNewTheme = index * THEME_FLOORS === floor;
      lines.push(reachedNewTheme ? `${floor}층 돌파! ${THEMES[index].name}` : `${floor}층 돌파!`);
      sfx.milestone();
    }
    if (passed.some((flag) => flag.own)) {
      lines.push('새 기록!');
      sfx.record();
    } else if (passed.length > 0) {
      lines.push(`${passed.flatMap((flag) => flag.others).join(', ')} 추월!`);
      if (lines.length === 1) tone = 'pink';
      sfx.overtake();
    }
    if (run.firstRecord && floor === 1) {
      run.firstRecord = false; // once per run
      lines.push('첫 기록!');
    }
    if (lines.length > 0) ui.hud.showBanner(lines.join('\n'), tone);
  };

  // Extra events from item effects, magnet pickups, rocket steps and near misses.
  const handleExtraEvents = () => {
    for (const event of game.takeEvents()) {
      renderer.handle(event, game);
      switch (event.type) {
        case 'itemMagnet':
          sfx.gem();
          ui.hud.showBanner('자석!', 'gold');
          break;
        case 'itemClock':
          sfx.heart();
          break;
        case 'itemRocket':
          sfx.feverStart();
          ui.hud.showBanner('로켓!', 'gold');
          break;
        case 'magnetPickup':
          if (event.item === 'gem') sfx.gem();
          else sfx.coin();
          break;
        case 'rocketStep':
          sfx.step(game.combo);
          if (event.item === 'coin') sfx.coin();
          else if (event.item === 'gem') sfx.gem();
          else if (event.item === 'heart') sfx.heart();
          announceProgress();
          break;
        case 'nearMiss':
          sfx.reward();
          ui.hud.showBanner('아슬아슬!', 'gold');
          break;
        case 'goldStair':
          sfx.gem();
          break;
        case 'crumbleStart':
          sfx.shieldBreak();
          break;
        case 'crumbleSaved':
          sfx.shieldBreak();
          ui.hud.showBanner('하트 사용!', 'pink');
          break;
        case 'bossStart':
          sfx.feverStart();
          ui.hud.showBanner(`보스 층! ${event.seconds}초 버텨라`, 'pink');
          break;
        case 'ghostPass':
          sfx.overtake();
          ui.hud.showBanner('고스트 추월!', 'pink');
          break;
        case 'revive':
          sfx.heart();
          ui.hud.showBanner('이어하기!', 'gold');
          break;
        case 'bossClear':
          sfx.reward();
          ui.hud.showBanner(`보스 클리어! +${event.coinsGained}`, 'gold');
          break;
        default:
          break;
      }
    }
  };

  // Fall or timeout: offer 「이어하기」 once per run when allowed, otherwise end the run.
  const onRunOver = () => {
    if (canRevive(game, run.mode, profiles.current.coins)) {
      session = 'reviving';
      reviveLeft = REVIVE_SECONDS;
      ui.hud.showRevive(REVIVE_COST, reviveLeft);
      return;
    }
    finishRun();
  };

  const answerRevive = (accept) => {
    if (session !== 'reviving') return;
    ui.hud.hideRevive();
    if (accept && profiles.spendRevive(REVIVE_COST)) {
      game.revive();
      session = 'playing';
      handleExtraEvents();
      ui.hud.update(game);
      return;
    }
    finishRun();
  };

  const finishRun = () => {
    session = 'ending';
    sfx.fail();
    const result = profiles.recordRun(
      {
        mode: run.mode, week: run.week, deltas: game.floorDeltas, score: game.score, coins: game.coins, bonusCoins: game.abilityCoins, maxCombo: game.maxCombo, fevers: game.fevers,
        rocketsUsed: game.rocketsUsed, nearMisses: game.nearMisses, bossClears: game.bossClears,
      },
      run.date,
    );
    const summary = {
      mode: run.mode,
      reason: game.overReason,
      score: game.score,
      best: Math.max(result.previousBest, game.score),
      newBest: result.newBest,
      dailyBest: Math.max(result.previousDailyBest, game.score),
      newDailyBest: result.newDailyBest,
      weeklyBest: Math.max(result.previousWeeklyBest, game.score),
      newWeeklyBest: result.newWeeklyBest,
      ruleTitle: game.rule?.title ?? null,
      coinsEarned: game.coins,
      bonusCoins: game.abilityCoins,
      overtaken: run.overtaken,
      missionsDone: result.missionsDone,
      achievementsDone: result.achievementsDone,
      unlockedCharacters: result.unlockedCharacters,
    };
    setTimeout(() => {
      session = 'menu';
      if (result.newBest || result.newDailyBest || result.newWeeklyBest) sfx.record();
      else if (result.rewardCoins > 0) sfx.reward();
      ui.show('gameover', summary);
    }, GAME_OVER_DELAY_MS);
  };

  bindInput({
    turnButton: document.getElementById('btn-turn'),
    climbButton: document.getElementById('btn-climb'),
    onAction: (action) => {
      if (session !== 'playing' || paused) return;
      sfx.unlock();
      const event = action === 'turn' ? game.turn() : game.climb();
      if (!event) return;
      renderer.handle(event, game);
      if (event.type === 'step') {
        sfx.step(game.combo);
        if (event.item === 'coin') sfx.coin();
        else if (event.item === 'gem') sfx.gem();
        else if (event.item === 'heart') sfx.heart();
        announceProgress();
        if (event.feverStarted) {
          sfx.feverStart();
          ui.hud.showBanner('FEVER!', 'gold');
        }
      } else if (event.type === 'blocked') {
        sfx.shieldBreak();
      } else if (event.type === 'fall') {
        onRunOver();
      }
      handleExtraEvents();
      ui.hud.update(game);
    },
    onConfirm: () => {
      if (session === 'reviving') answerRevive(true);
      else if (paused) setPaused(false);
      else ui.confirm();
    },
    onPause: () => {
      if (paused) setPaused(false);
      else if (session === 'playing') setPaused(true);
    },
  });

  pauseButton.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    setPaused(!paused);
  });
  document.getElementById('btn-resume').addEventListener('click', () => setPaused(false));
  document.getElementById('btn-revive').addEventListener('click', () => answerRevive(true));
  document.getElementById('btn-revive-no').addEventListener('click', () => answerRevive(false));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session === 'playing') setPaused(true);
  });

  window.addEventListener('resize', () => renderer.resize());

  let lastTime = performance.now();
  const frame = (now) => {
    let dt = Math.min(MAX_FRAME_SECONDS, (now - lastTime) / 1000);
    lastTime = now;
    if (paused) {
      // Stopped: no game update, no animation; only resume input is handled.
      requestAnimationFrame(frame);
      return;
    }
    if (resumed) {
      resumed = false;
      dt = 0;
    }
    if (session === 'playing') {
      const event = game.update(dt);
      handleExtraEvents();
      if (event?.type === 'timeout' || event?.type === 'fall') {
        renderer.handle(event, game);
        onRunOver();
      } else if (event?.type === 'feverEnd') {
        sfx.feverEnd();
      }
      if (game.state === 'playing' && !game.inFever && game.gauge < HEARTBEAT_GAUGE) {
        heartbeatTimer -= dt;
        if (heartbeatTimer <= 0) {
          sfx.heartbeat();
          heartbeatTimer = 0.35 + game.gauge * 2.4;
        }
      } else {
        heartbeatTimer = 0;
      }
      ui.hud.update(game);
    } else if (session === 'reviving') {
      reviveLeft -= dt;
      if (reviveLeft <= 0) answerRevive(false);
      else ui.hud.showRevive(REVIVE_COST, reviveLeft);
    }
    renderer.update(dt, game);
    renderer.draw(game, profiles.current?.selected ?? DEFAULT_CHARACTER_ID);
    requestAnimationFrame(frame);
  };

  showMenuStage();
  ui.show('title');
  requestAnimationFrame(frame);
}

main().catch((error) => {
  console.error(error);
  document.getElementById('load-error').hidden = false;
});
