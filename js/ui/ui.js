// Switches between the menu screens, the in-game HUD, and the on-screen controls.
// Running a game is delegated to onStart(mode) / onHome().
import { byId } from './dom.js';
import { CharactersScreen } from './characters-screen.js';
import { GameOverScreen } from './gameover-screen.js';
import { Hud } from './hud.js';
import { MissionsScreen } from './missions-screen.js';
import { PlayersScreen } from './players-screen.js';
import { RankingScreen } from './ranking-screen.js';
import { TitleScreen } from './title-screen.js';

export class UI {
  constructor({ profiles, art, onStart, onHome }) {
    this.profiles = profiles;
    this.art = art;
    this.onStart = onStart;
    this.onHome = onHome;
    this.current = null;
    this.controls = byId('controls');
    this.hud = new Hud();
    this.screens = {
      title: new TitleScreen(this),
      players: new PlayersScreen(this),
      characters: new CharactersScreen(this),
      missions: new MissionsScreen(this),
      ranking: new RankingScreen(this),
      gameover: new GameOverScreen(this),
    };
    for (const button of document.querySelectorAll('[data-back]')) {
      button.addEventListener('click', () => this.show('title'));
    }
  }

  // Every screen but the player list needs a selected player, so go there first if there is none.
  show(name, params) {
    const target = name !== 'players' && !this.profiles.current ? 'players' : name;
    this.#hideAll();
    this.current = target;
    const screen = this.screens[target];
    screen.render(params);
    screen.root.hidden = false;
  }

  showGame(mode) {
    this.#hideAll();
    this.current = null;
    this.hud.show(mode);
    this.controls.hidden = false;
  }

  // Enter/Space: start from the title screen, or play again from the game-over screen.
  confirm() {
    if (this.current === 'title') this.onStart('free');
    else if (this.current === 'gameover') this.screens.gameover.retry();
  }

  #hideAll() {
    for (const screen of Object.values(this.screens)) screen.root.hidden = true;
    this.hud.hide();
    this.controls.hidden = true;
    // A focused button inside a hidden screen would otherwise keep keyboard focus.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }
}
