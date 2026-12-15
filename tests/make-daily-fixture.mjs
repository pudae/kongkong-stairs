// Regenerates fixtures/daily-stairs.json from the CURRENT code. Run only when an intended change
// to daily stairs is accepted:  node tests/make-daily-fixture.mjs
import { writeFileSync } from 'node:fs';
import { Game } from '../js/game.js';
import { createSeededRandom } from '../js/random.js';
import { perfectRun } from './helpers.mjs';
export const DATES = ['2026-01-01', '2026-06-15', '2026-12-15'];
export const STEPS = 300;
export function snapshot(date) {
  const game = new Game(createSeededRandom(`daily:${date}`));
  const facing = game.facing;
  const { cols, items } = perfectRun(game, STEPS);
  const itemAt = {};
  items.forEach((it, i) => { if (it) itemAt[i] = it; });
  return { date, firstFacing: facing, cols: cols.join(','), items: itemAt };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const out = { steps: STEPS, seedFormat: 'daily:YYYY-MM-DD', days: DATES.map(snapshot) };
  writeFileSync(new URL('./fixtures/daily-stairs.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
  console.log('written');
}
