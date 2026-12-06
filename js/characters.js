// frames: tile indexes in the characters sheet, cycled one frame per step.
// tint: optional color change applied to the source frames (see character-art.js).
// Characters are unlocked either with coins (cost) or by finishing an achievement (achievement id).
export const CHARACTERS = [
  { id: 'green', name: '초록이', frames: [0, 1], cost: 0 },
  { id: 'blue', name: '파랑이', frames: [2, 3], cost: 20 },
  { id: 'pink', name: '분홍이', frames: [4, 5], cost: 40 },
  { id: 'yellow', name: '노랑이', frames: [6, 7], cost: 60 },
  { id: 'beige', name: '베이지', frames: [9, 10], cost: 80 },
  { id: 'purple', name: '보라', frames: [0, 1], cost: 100, tint: { hueShift: 150 } },
  { id: 'box', name: '네모', frames: [11, 12], cost: 130 },
  { id: 'mint', name: '민트', frames: [2, 3], cost: 160, tint: { hueShift: -45 } },
  { id: 'red', name: '빨강이', frames: [6, 7], cost: 200, tint: { hueShift: -45 } },
  { id: 'chick', name: '삐약이', frames: [13, 14], cost: 250 },
  { id: 'blue-box', name: '파란 네모', frames: [11, 12], cost: 300, tint: { hueShift: 180 } },
  { id: 'bat', name: '박쥐', frames: [24, 25, 26], cost: 400 },
  { id: 'red-bat', name: '붉은 박쥐', frames: [24, 25, 26], cost: 500, tint: { hueShift: -30, saturationScale: 1.6 } },
  { id: 'shadow', name: '그림자', frames: [0, 1], achievement: 'combo-100', tint: { saturationScale: 0, lightnessScale: 0.55 } },
  { id: 'gold', name: '황금 외눈이', frames: [4, 5], achievement: 'best-300', tint: { hue: 45, saturationScale: 1.8 } },
  { id: 'gold-bat', name: '황금 박쥐', frames: [24, 25, 26], achievement: 'best-500', tint: { hue: 45, saturationScale: 1.8 } },
];

export const DEFAULT_CHARACTER_ID = 'green';

export function findCharacter(id) {
  return CHARACTERS.find((character) => character.id === id) ?? null;
}

export function charactersUnlockedBy(achievementId) {
  return CHARACTERS.filter((character) => character.achievement === achievementId);
}
