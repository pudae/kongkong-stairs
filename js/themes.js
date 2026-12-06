// Scenery changes every 100 floors. Stair tiles are indexes in the tiles sheet; background
// columns are indexes in the backgrounds sheet (sky row, horizon row, ground row).
const BACKGROUNDS = {
  blue: { sky: [0, 1, 2, 3], horizon: [8, 9, 10, 11], ground: [16, 17, 18, 19] },
  orange: { sky: [4, 5], horizon: [12, 13], ground: [20, 21] },
  green: { sky: [6, 7], horizon: [14, 15], ground: [22, 23] },
};

const STAIRS = {
  grass: { left: 1, right: 3 },
  sand: { left: 41, right: 43 },
  snow: { left: 81, right: 83 },
};

export const THEME_FLOORS = 100;

// night: how dark the background gets (0 = daytime); starry skies appear at night.
export const THEMES = [
  { name: '풀밭', stairs: STAIRS.grass, background: BACKGROUNDS.blue, night: 0 },
  { name: '사막', stairs: STAIRS.sand, background: BACKGROUNDS.orange, night: 0 },
  { name: '숲', stairs: STAIRS.grass, background: BACKGROUNDS.green, night: 0 },
  { name: '눈 덮인 산', stairs: STAIRS.snow, background: BACKGROUNDS.blue, night: 0.25 },
  { name: '밤하늘', stairs: STAIRS.snow, background: BACKGROUNDS.blue, night: 0.75 },
];

export function themeIndexAt(floor) {
  return Math.min(THEMES.length - 1, Math.floor(floor / THEME_FLOORS));
}
