import { todayKey, weekKey, weekNumber } from '../calendar.js';
import { WEEKLY_RULES } from '../game.js';
import { dailyBestOf, weeklyBestOf } from '../profiles.js';
import { byId, characterSprite } from './dom.js';

export class TitleScreen {
  constructor(app) {
    this.app = app;
    this.root = byId('screen-title');
    const on = (id, handler) => byId(id).addEventListener('click', handler);
    on('btn-start', () => app.onStart('free'));
    on('btn-daily', () => app.onStart('daily'));
    on('btn-weekly', () => app.onStart('weekly'));
    on('btn-open-players', () => app.show('players'));
    on('btn-open-characters', () => app.show('characters'));
    on('btn-open-missions', () => app.show('missions'));
    on('btn-open-ranking', () => app.show('ranking'));
  }

  render() {
    const { profiles, art } = this.app;
    const player = profiles.current;
    const today = todayKey();
    byId('title-avatar').replaceChildren(characterSprite(art, player.selected, 3));
    byId('title-name').textContent = player.name;
    byId('title-best').textContent = player.best;
    byId('title-coins').textContent = player.coins;
    const dailyBest = dailyBestOf(player, today);
    byId('title-daily-best').textContent = dailyBest > 0 ? `오늘 내 최고 ${dailyBest}층` : '오늘 아직 안 했어요';
    const week = weekKey();
    const weeklyBest = weeklyBestOf(player, week);
    byId('title-weekly-rule').textContent = `이번 주 규칙: ${WEEKLY_RULES[weekNumber(week) % 3].title}`;
    byId('title-weekly-best').textContent = weeklyBest > 0 ? `이번 주 내 최고 ${weeklyBest}층` : '이번 주 아직 안 했어요';
    const missions = profiles.todayMissions(today);
    byId('title-missions').textContent = `${missions.filter((m) => m.done).length}/${missions.length}`;
  }
}
