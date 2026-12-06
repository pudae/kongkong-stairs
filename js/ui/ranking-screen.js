import { todayKey } from '../calendar.js';
import { byId, characterSprite, element } from './dom.js';

export class RankingScreen {
  constructor(app) {
    this.app = app;
    this.root = byId('screen-ranking');
    this.list = byId('ranking-list');
    this.empty = byId('ranking-empty');
    this.tabs = [...this.root.querySelectorAll('[data-ranking-mode]')];
    this.mode = 'free';
    for (const tab of this.tabs) {
      tab.addEventListener('click', () => {
        this.mode = tab.dataset.rankingMode;
        this.render();
      });
    }
  }

  render() {
    const { profiles, art } = this.app;
    for (const tab of this.tabs) tab.classList.toggle('active', tab.dataset.rankingMode === this.mode);
    const entries = profiles.ranking(this.mode, todayKey());
    this.list.replaceChildren();
    entries.forEach(({ player, score }, i) => {
      const item = element('li');
      item.classList.toggle('current', player.id === profiles.current?.id);
      item.append(
        element('span', 'rank', `${i + 1}`),
        characterSprite(art, player.selected, 1.5),
        element('span', 'list-name', player.name),
        element('span', 'list-value', `${score}층`),
      );
      this.list.append(item);
    });
    this.empty.hidden = entries.length > 0;
  }
}
