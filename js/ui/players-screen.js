import { byId, characterSprite, element } from './dom.js';

export class PlayersScreen {
  constructor(app) {
    this.app = app;
    this.root = byId('screen-players');
    this.list = byId('player-list');
    this.error = byId('player-error');
    const input = byId('player-name');
    byId('player-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const result = app.profiles.add(input.value);
      if (!result.ok) {
        this.#setError(result.error);
        return;
      }
      input.value = '';
      app.show('title');
    });
  }

  render() {
    const { profiles, art } = this.app;
    this.list.replaceChildren();
    for (const player of profiles.players) {
      const item = element('li');
      item.classList.toggle('current', player.id === profiles.current?.id);

      const select = element('button', 'list-main');
      select.append(
        characterSprite(art, player.selected, 1.5),
        element('span', 'list-name', player.name),
        element('span', 'list-value', `최고 ${player.best}층`),
      );
      select.addEventListener('click', () => {
        profiles.select(player.id);
        this.app.show('title');
      });

      const remove = element('button', 'list-remove', '삭제');
      remove.addEventListener('click', () => {
        if (!window.confirm(`${player.name}의 기록과 코인을 모두 지울까요?`)) return;
        profiles.remove(player.id);
        this.render();
      });

      item.append(select, remove);
      this.list.append(item);
    }
    byId('players-empty').hidden = profiles.players.length > 0;
    byId('players-back').hidden = !profiles.current;
    this.#setError('');
  }

  #setError(message) {
    this.error.textContent = message;
    this.error.hidden = !message;
  }
}
