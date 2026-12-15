// In-game overlay: time gauge, fever meter, score, combo, coins, heart shield, banners,
// and the red warning edge when time is running out.
import { TILE } from '../assets.js';
import { FEVER_CHARGE_STEPS, FEVER_SECONDS } from '../game.js';
import { byId, tileSprite } from './dom.js';

const SHOW_COMBO_FROM = 5;
const DANGER_GAUGE = 0.25;

export class Hud {
  constructor() {
    this.root = byId('hud');
    this.gaugeFill = byId('gauge-fill');
    this.feverFill = byId('fever-fill');
    this.feverLabel = byId('fever-label');
    this.score = byId('hud-score');
    this.combo = byId('hud-combo');
    this.coins = byId('hud-coins');
    this.shield = byId('hud-shield');
    this.mode = byId('hud-mode');
    this.hint = byId('hud-hint');
    this.banner = byId('hud-banner');
    this.danger = byId('danger');
    this.revive = byId('revive-overlay');
    this.reviveButton = byId('btn-revive');
    this.reviveTime = byId('revive-time');
    byId('hud-coin-icon').replaceChildren(tileSprite(TILE.coinFrames[0], 1.5));
    this.shield.replaceChildren(tileSprite(TILE.heart, 1.5));
    this.lastCombo = 0;
  }

  show(mode) {
    this.root.hidden = false;
    this.mode.hidden = mode !== 'daily' && mode !== 'weekly';
    this.mode.textContent = mode === 'weekly' ? '주간 챌린지' : '오늘의 계단';
    this.revive.hidden = true;
    this.banner.classList.remove('show');
    this.combo.hidden = true;
    this.lastCombo = 0;
  }

  showRevive(cost, secondsLeft) {
    this.revive.hidden = false;
    this.reviveButton.textContent = `이어하기(${cost}코인)`;
    this.reviveTime.textContent = `${Math.ceil(secondsLeft)}`;
  }

  hideRevive() {
    this.revive.hidden = true;
  }

  hide() {
    this.root.hidden = true;
    this.revive.hidden = true;
    this.danger.classList.remove('active');
  }

  update(game) {
    this.gaugeFill.style.transform = `scaleX(${game.gauge})`;
    this.gaugeFill.dataset.level = game.gauge > 0.5 ? 'high' : game.gauge > DANGER_GAUGE ? 'mid' : 'low';
    const feverRatio = game.inFever ? game.feverLeft / FEVER_SECONDS : game.feverCharge / FEVER_CHARGE_STEPS;
    this.feverFill.style.transform = `scaleX(${feverRatio})`;
    this.root.classList.toggle('fever', game.inFever);
    this.feverLabel.textContent = game.inFever ? 'FEVER!' : '피버';

    this.score.textContent = game.score;
    this.coins.textContent = game.coins;
    this.shield.hidden = !game.shield;
    this.hint.hidden = game.state !== 'ready';

    if (game.combo !== this.lastCombo) {
      this.lastCombo = game.combo;
      this.combo.hidden = game.combo < SHOW_COMBO_FROM;
      this.combo.textContent = `${game.combo} 콤보`;
      if (!this.combo.hidden) this.#restartAnimation(this.combo, 'pop');
    }

    const danger = game.state === 'playing' && !game.inFever && game.gauge < DANGER_GAUGE;
    this.danger.classList.toggle('active', danger);
  }

  // tone: 'normal' | 'gold' | 'pink'
  showBanner(text, tone = 'normal') {
    this.banner.textContent = text;
    this.banner.dataset.tone = tone;
    this.#restartAnimation(this.banner, 'show');
  }

  #restartAnimation(node, className) {
    node.classList.remove(className);
    void node.offsetWidth; // forces a reflow so the CSS animation starts again
    node.classList.add(className);
  }
}
