import { CHARACTERS } from '../characters.js';
import { byId, element } from './dom.js';

const INPUT_LOCK_MS = 500; // keeps a player who is still tapping from pressing "다시 하기" by accident

// The cheapest coin character the player does not own yet.
function nextCharacterGoal(player) {
  const next = CHARACTERS
    .filter((c) => !c.achievement && !player.owned.includes(c.id))
    .sort((a, b) => a.cost - b.cost)[0];
  if (!next) return null;
  return player.coins >= next.cost
    ? `코인이 모였어요! 캐릭터 화면에서 ${next.name}을(를) 열 수 있어요.`
    : `${next.name}까지 코인 ${next.cost - player.coins}개 남았어요.`;
}

export class GameOverScreen {
  constructor(app) {
    this.app = app;
    this.root = byId('screen-gameover');
    this.locked = false;
    byId('btn-retry').addEventListener('click', () => app.onStart(this.mode));
    byId('btn-home').addEventListener('click', () => app.onHome());
  }

  // summary: see finishRun in main.js.
  render(summary) {
    this.mode = summary.mode;
    byId('over-title').textContent = summary.reason === 'timeout' ? '시간이 다 됐어요!' : '헛디뎠어요!';
    byId('over-mode').hidden = summary.mode !== 'daily' && summary.mode !== 'weekly';
    byId('over-mode').textContent = summary.mode === 'weekly' ? `주간 챌린지 · ${summary.ruleTitle}` : '오늘의 계단';
    byId('over-score').textContent = summary.score;

    const record = byId('over-record');
    record.hidden = !summary.newBest && !summary.newDailyBest && !summary.newWeeklyBest;
    record.textContent = summary.newBest ? '새 기록!' : summary.newWeeklyBest ? '이번 주 최고 기록!' : '오늘의 계단 최고 기록!';

    const stats = [`최고 기록 ${summary.best}층`, `얻은 코인 ${summary.coinsEarned}개`];
    if (summary.bonusCoins > 0) stats.push(`+${summary.bonusCoins} 보너스`);
    if (summary.mode === 'daily') stats.splice(1, 0, `오늘 최고 ${summary.dailyBest}층`);
    if (summary.mode === 'weekly') stats.splice(1, 0, `이번 주 최고 ${summary.weeklyBest}층`);
    // Each item stays on one line; the list wraps only between items.
    byId('over-stats').replaceChildren(...stats.map((text) => element('span', 'stat', text)));

    const notes = [];
    if (!summary.newBest) notes.push(`최고 기록까지 ${summary.best - summary.score + 1}층 남았어요.`);
    if (summary.overtaken.length > 0) notes.push(`${summary.overtaken.join(', ')}의 기록을 넘었어요!`);
    const goal = nextCharacterGoal(this.app.profiles.current);
    if (goal) notes.push(goal);
    byId('over-notes').replaceChildren(...notes.map((text) => element('li', '', text)));

    const rewards = [
      ...summary.missionsDone.map((m) => `미션 완료 · ${m.title} +${m.reward}`),
      ...summary.achievementsDone.map((a) => `업적 달성 · ${a.title} +${a.reward}`),
      ...summary.unlockedCharacters.map((c) => `새 캐릭터 · ${c.name}을(를) 얻었어요!`),
    ];
    const rewardList = byId('over-rewards');
    rewardList.replaceChildren(...rewards.map((text) => element('li', '', text)));
    rewardList.hidden = rewards.length === 0;

    this.locked = true;
    this.root.classList.add('locked');
    setTimeout(() => {
      this.locked = false;
      this.root.classList.remove('locked');
    }, INPUT_LOCK_MS);
  }

  retry() {
    if (!this.locked) this.app.onStart(this.mode);
  }
}
