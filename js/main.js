import { loadSheetImages } from './assets.js';
import { Sfx } from './audio.js';
import { DEFAULT_CHARACTER_ID, findCharacter } from './characters.js';
import { Game } from './game.js';
import { bindInput } from './input.js';
import { Profiles } from './profiles.js';
import { Renderer } from './renderer.js';
import { UI } from './ui.js';

const GAME_OVER_DELAY_MS = 900; // lets the fall animation play before the result screen
const MAX_FRAME_SECONDS = 0.05; // a long pause (hidden tab) must not drain the gauge at once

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

async function main() {
  const images = await loadSheetImages();
  const canvas = document.getElementById('stage');
  const profiles = new Profiles(browserStorage());
  const game = new Game();
  const renderer = new Renderer(canvas, images);
  const sfx = new Sfx();
  let session = 'menu'; // 'menu' | 'playing' | 'ending'

  const resetStage = () => {
    game.reset();
    renderer.reset(game);
  };

  const ui = new UI(profiles, {
    onStart: () => {
      sfx.unlock();
      resetStage();
      session = 'playing';
      ui.showGame();
      ui.updateHud(game);
    },
    onHome: () => {
      resetStage();
      ui.showTitle();
    },
  });

  const finishRun = () => {
    session = 'ending';
    sfx.fail();
    const { previousBest, newBest } = profiles.recordRun(game.score, game.coins);
    const summary = {
      reason: game.overReason,
      score: game.score,
      best: Math.max(previousBest, game.score),
      newBest,
      coinsEarned: game.coins,
    };
    setTimeout(() => {
      session = 'menu';
      if (newBest) sfx.record();
      ui.showGameOver(summary);
    }, GAME_OVER_DELAY_MS);
  };

  bindInput({
    turnButton: document.getElementById('btn-turn'),
    climbButton: document.getElementById('btn-climb'),
    onAction: (action) => {
      if (session !== 'playing') return;
      sfx.unlock();
      const result = action === 'turn' ? game.turn() : game.climb();
      if (result?.type === 'step') {
        if (result.coin) sfx.coin();
        else sfx.step();
      } else if (result?.type === 'fall') {
        finishRun();
      }
      ui.updateHud(game);
    },
    onConfirm: () => ui.confirm(),
  });

  window.addEventListener('resize', () => renderer.resize());

  let lastTime = performance.now();
  const frame = (now) => {
    const dt = Math.min(MAX_FRAME_SECONDS, (now - lastTime) / 1000);
    lastTime = now;
    if (session === 'playing') {
      if (game.update(dt)?.type === 'timeout') finishRun();
      ui.updateHud(game);
    }
    renderer.update(dt, game);
    const character = findCharacter(profiles.current?.selected) ?? findCharacter(DEFAULT_CHARACTER_ID);
    renderer.draw(game, character);
    requestAnimationFrame(frame);
  };

  resetStage();
  ui.showTitle();
  requestAnimationFrame(frame);
}

main().catch((error) => {
  console.error(error);
  document.getElementById('load-error').hidden = false;
});
