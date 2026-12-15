import { ABILITIES, CHARACTERS } from '../characters.js';
import { findAchievement } from '../missions.js';
import { byId, characterSprite, element } from './dom.js';

export class CharactersScreen {
  constructor(app) {
    this.app = app;
    this.root = byId('screen-characters');
    this.grid = byId('character-grid');
  }

  render() {
    const { profiles, art } = this.app;
    const player = profiles.current;
    byId('characters-coins').textContent = player.coins;
    this.grid.replaceChildren();
    for (const character of CHARACTERS) {
      const owned = player.owned.includes(character.id);
      const selected = player.selected === character.id;
      let status;
      if (selected) status = '사용 중';
      else if (owned) status = '고르기';
      else if (character.achievement) status = `업적: ${findAchievement(character.achievement).title}`;
      else status = `코인 ${character.cost}`;

      const card = element('button', 'character-card');
      card.classList.toggle('selected', selected);
      card.classList.toggle('locked', !owned);
      card.append(
        characterSprite(art, character.id, 2.5),
        element('span', 'character-name', character.name),
        element('span', 'character-status', status),
      );
      if (character.ability) {
        const ability = element('span', 'character-ability', ABILITIES[character.ability].title);
        ability.title = `능력: ${ABILITIES[character.ability].title} (오늘의 계단·주간 챌린지에서는 꺼져요.)`;
        card.append(ability);
      }
      card.disabled = selected || (!owned && (Boolean(character.achievement) || player.coins < character.cost));
      card.addEventListener('click', () => this.#pick(character, owned));
      this.grid.append(card);
    }
  }

  #pick(character, owned) {
    const { profiles } = this.app;
    if (owned) {
      profiles.choose(character.id);
    } else {
      if (!window.confirm(`${character.name}을(를) 코인 ${character.cost}개로 열까요?`)) return;
      const result = profiles.buy(character.id);
      if (!result.ok) window.alert(result.error);
    }
    this.render();
  }
}
