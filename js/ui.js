// DOM screens (title, players, characters, ranking, game over), HUD, and on-screen controls.
// Menu actions on profiles are handled here; running a game is delegated to the handlers.
import { SHEETS, TILE, tileRect } from './assets.js';
import { CHARACTERS, findCharacter, DEFAULT_CHARACTER_ID } from './characters.js';

const SCREENS = ['title', 'players', 'characters', 'ranking', 'gameover'];
const GAME_OVER_INPUT_LOCK_MS = 500;

function spriteElement(sheet, index, scale) {
  const { sx, sy, size } = tileRect(sheet, index);
  const element = document.createElement('span');
  element.className = 'sprite';
  Object.assign(element.style, {
    width: `${size * scale}px`,
    height: `${size * scale}px`,
    backgroundImage: `url(${sheet.url})`,
    backgroundSize: `${sheet.cols * size * scale}px ${sheet.rows * size * scale}px`,
    backgroundPosition: `-${sx * scale}px -${sy * scale}px`,
  });
  return element;
}

function characterSprite(characterId, scale) {
  const character = findCharacter(characterId) ?? findCharacter(DEFAULT_CHARACTER_ID);
  return spriteElement(SHEETS.characters, character.frames[0], scale);
}

export class UI {
  constructor(profiles, { onStart, onHome }) {
    this.profiles = profiles;
    this.onStart = onStart;
    this.onHome = onHome;
    this.screen = null;
    this.gameOverLocked = false;
    this.el = Object.fromEntries(
      [...document.querySelectorAll('[id]')].map((element) => [element.id, element]),
    );
    this.el['hud-coin-icon'].replaceChildren(spriteElement(SHEETS.tiles, TILE.coinFrames[0], 1.5));
    this.#bindEvents();
  }

  // Enter/Space: start from the title screen, or play again from the game-over screen.
  confirm() {
    if (this.screen === 'title' || (this.screen === 'gameover' && !this.gameOverLocked)) this.onStart();
  }

  showTitle() {
    const player = this.profiles.current;
    if (!player) {
      this.showPlayers();
      return;
    }
    this.el['title-avatar'].replaceChildren(characterSprite(player.selected, 3));
    this.el['title-name'].textContent = player.name;
    this.el['title-best'].textContent = player.best;
    this.el['title-coins'].textContent = player.coins;
    this.#show('title');
  }

  showPlayers() {
    const list = this.el['player-list'];
    list.replaceChildren();
    for (const player of this.profiles.players) {
      const item = document.createElement('li');
      item.classList.toggle('current', player.id === this.profiles.current?.id);

      const select = document.createElement('button');
      select.className = 'list-main';
      select.append(characterSprite(player.selected, 1.5));
      const name = document.createElement('span');
      name.className = 'list-name';
      name.textContent = player.name;
      const best = document.createElement('span');
      best.className = 'list-value';
      best.textContent = `최고 ${player.best}층`;
      select.append(name, best);
      select.addEventListener('click', () => {
        this.profiles.select(player.id);
        this.showTitle();
      });

      const remove = document.createElement('button');
      remove.className = 'list-remove';
      remove.textContent = '삭제';
      remove.addEventListener('click', () => {
        if (!window.confirm(`${player.name}의 기록과 코인을 모두 지울까요?`)) return;
        this.profiles.remove(player.id);
        this.showPlayers();
      });

      item.append(select, remove);
      list.append(item);
    }
    const hasPlayers = this.profiles.players.length > 0;
    this.el['players-empty'].hidden = hasPlayers;
    this.el['players-back'].hidden = !this.profiles.current;
    this.#setPlayerError('');
    this.#show('players');
  }

  showCharacters() {
    const player = this.profiles.current;
    this.el['characters-coins'].textContent = player.coins;
    const grid = this.el['character-grid'];
    grid.replaceChildren();
    for (const character of CHARACTERS) {
      const owned = player.owned.includes(character.id);
      const selected = player.selected === character.id;
      const card = document.createElement('button');
      card.className = 'character-card';
      card.classList.toggle('selected', selected);
      card.classList.toggle('locked', !owned);
      const name = document.createElement('span');
      name.textContent = character.name;
      const status = document.createElement('span');
      status.className = 'character-status';
      status.textContent = selected ? '사용 중' : owned ? '고르기' : `코인 ${character.cost}`;
      card.append(spriteElement(SHEETS.characters, character.frames[0], 2.5), name, status);
      card.disabled = selected || (!owned && player.coins < character.cost);
      card.addEventListener('click', () => this.#pickCharacter(character, owned));
      grid.append(card);
    }
    this.#show('characters');
  }

  showRanking() {
    const list = this.el['ranking-list'];
    list.replaceChildren();
    this.profiles.ranking().forEach((player, i) => {
      const item = document.createElement('li');
      item.classList.toggle('current', player.id === this.profiles.current?.id);
      const rank = document.createElement('span');
      rank.className = 'rank';
      rank.textContent = `${i + 1}`;
      const name = document.createElement('span');
      name.className = 'list-name';
      name.textContent = player.name;
      const best = document.createElement('span');
      best.className = 'list-value';
      best.textContent = `${player.best}층`;
      item.append(rank, characterSprite(player.selected, 1.5), name, best);
      list.append(item);
    });
    this.#show('ranking');
  }

  showGame() {
    this.#show(null);
    this.el.hud.hidden = false;
    this.el.controls.hidden = false;
  }

  showGameOver({ reason, score, best, newBest, coinsEarned }) {
    this.el['over-title'].textContent = reason === 'timeout' ? '시간이 다 됐어요!' : '헛디뎠어요!';
    this.el['over-score'].textContent = score;
    this.el['over-record'].hidden = !newBest;
    this.el['over-best'].textContent = best;
    this.el['over-coins'].textContent = coinsEarned;
    this.#show('gameover');
    this.gameOverLocked = true;
    this.el['screen-gameover'].classList.add('locked');
    setTimeout(() => {
      this.gameOverLocked = false;
      this.el['screen-gameover'].classList.remove('locked');
    }, GAME_OVER_INPUT_LOCK_MS);
  }

  updateHud(game) {
    const fill = this.el['gauge-fill'];
    fill.style.transform = `scaleX(${game.gauge})`;
    fill.dataset.level = game.gauge > 0.5 ? 'high' : game.gauge > 0.25 ? 'mid' : 'low';
    this.el['hud-score'].textContent = game.score;
    this.el['hud-coins'].textContent = game.coins;
    this.el['hud-hint'].hidden = game.state !== 'ready';
  }

  #show(name) {
    this.screen = name;
    for (const screen of SCREENS) this.el[`screen-${screen}`].hidden = screen !== name;
    this.el.hud.hidden = true;
    this.el.controls.hidden = true;
    // A focused button inside a hidden screen would otherwise keep keyboard focus.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  #pickCharacter(character, owned) {
    if (owned) {
      this.profiles.choose(character.id);
    } else {
      if (!window.confirm(`${character.name}을(를) 코인 ${character.cost}개로 열까요?`)) return;
      const result = this.profiles.buy(character.id);
      if (!result.ok) window.alert(result.error);
    }
    this.showCharacters();
  }

  #setPlayerError(message) {
    this.el['player-error'].textContent = message;
    this.el['player-error'].hidden = !message;
  }

  #bindEvents() {
    const on = (id, handler) => this.el[id].addEventListener('click', handler);
    on('btn-start', () => this.onStart());
    on('btn-open-players', () => this.showPlayers());
    on('btn-open-characters', () => this.showCharacters());
    on('btn-open-ranking', () => this.showRanking());
    on('btn-retry', () => this.onStart());
    on('btn-home', () => this.onHome());
    for (const button of document.querySelectorAll('[data-back]')) {
      button.addEventListener('click', () => this.showTitle());
    }
    this.el['player-form'].addEventListener('submit', (event) => {
      event.preventDefault();
      const input = this.el['player-name'];
      const result = this.profiles.add(input.value);
      if (!result.ok) {
        this.#setPlayerError(result.error);
        return;
      }
      input.value = '';
      this.showTitle();
    });
  }
}
