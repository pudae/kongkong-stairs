// Test helpers: load browser ES modules from ../js without changing them.
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const jsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../js');
export const jsUrl = (name) => pathToFileURL(path.join(jsDir, name)).href;

// Loads a module with extra `export { ... }` appended, so unexported internals
// (e.g. normalizePlayer, STAT_KEYS) can be tested. Relative imports are rewritten to file URLs.
export async function importWithInternals(name, names) {
  let src = readFileSync(path.join(jsDir, name), 'utf8');
  src = src.replace(/from\s+'\.\/([^']+)'/g, (_, f) => `from '${jsUrl(f)}'`);
  src += `\nexport { ${names.join(', ')} };\n`;
  return import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
}

// Plays a perfect run for `steps` steps; returns the full stairs (cols + items as generated).
export function perfectRun(game, steps) {
  const items = game.stairs.map((s) => s.item);
  for (let i = 0; i < steps; i++) {
    const diff = game.stairs[game.step + 1].col - game.stairs[game.step].col;
    const r = diff === game.facing ? game.climb() : game.turn();
    if (r.type !== 'step') throw new Error(`unexpected ${r.type} at ${i}`);
    for (let k = items.length; k < game.stairs.length; k++) items.push(game.stairs[k].item);
    items[game.step] = r.item;
  }
  return { cols: game.stairs.map((s) => s.col), items };
}

export class MemoryStorage {
  constructor(init = {}) { this.map = new Map(Object.entries(init)); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}
