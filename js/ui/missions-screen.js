import { todayKey } from '../calendar.js';
import { charactersUnlockedBy } from '../characters.js';
import { ACHIEVEMENTS } from '../missions.js';
import { byId, element } from './dom.js';

function progressBar(ratio) {
  const bar = element('div', 'progress');
  const fill = element('div', 'progress-fill');
  fill.style.transform = `scaleX(${Math.min(1, ratio)})`;
  bar.append(fill);
  return bar;
}

export class MissionsScreen {
  constructor(app) {
    this.app = app;
    this.root = byId('screen-missions');
    this.missionList = byId('mission-list');
    this.achievementList = byId('achievement-list');
  }

  render() {
    const player = this.app.profiles.current;

    this.missionList.replaceChildren();
    for (const mission of this.app.profiles.todayMissions(todayKey())) {
      const item = element('li', 'mission');
      item.classList.toggle('done', mission.done);
      const head = element('div', 'mission-head');
      head.append(
        element('span', 'mission-title', mission.title),
        element('span', 'mission-reward', mission.done ? '완료' : `+${mission.reward}`),
      );
      item.append(head, progressBar(mission.progress / mission.target));
      item.append(element('span', 'mission-count', `${mission.progress} / ${mission.target}`));
      this.missionList.append(item);
    }

    this.achievementList.replaceChildren();
    for (const achievement of ACHIEVEMENTS) {
      const done = player.achievements.includes(achievement.id);
      const item = element('li', 'mission');
      item.classList.toggle('done', done);
      const characters = charactersUnlockedBy(achievement.id).map((c) => c.name);
      const reward = [`+${achievement.reward}`, ...characters].join(' · ');
      const head = element('div', 'mission-head');
      head.append(
        element('span', 'mission-title', achievement.title),
        element('span', 'mission-reward', done ? '완료' : reward),
      );
      item.append(head);
      this.achievementList.append(item);
    }
  }
}
