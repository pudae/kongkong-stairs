// Regression: daily stairs depend on the exact order of random() calls in game.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { snapshot } from './make-daily-fixture.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/daily-stairs.json', import.meta.url), 'utf8'));

for (const day of fixture.days) {
  test(`daily stairs ${day.date} match snapshot (${fixture.steps} steps)`, () => {
    assert.deepEqual(snapshot(day.date), day);
  });
}

test('different dates differ', () => {
  const cols = new Set(fixture.days.map((d) => d.cols));
  assert.equal(cols.size, fixture.days.length);
});
