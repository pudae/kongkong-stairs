// frames: tile indexes in the characters sheet, cycled one frame per step.
export const CHARACTERS = [
  { id: 'green', name: '초록이', frames: [0, 1], cost: 0 },
  { id: 'blue', name: '파랑이', frames: [2, 3], cost: 20 },
  { id: 'pink', name: '분홍이', frames: [4, 5], cost: 40 },
  { id: 'yellow', name: '노랑이', frames: [6, 7], cost: 70 },
  { id: 'beige', name: '베이지', frames: [9, 10], cost: 100 },
  { id: 'box', name: '네모', frames: [11, 12], cost: 150 },
  { id: 'chick', name: '삐약이', frames: [13, 14], cost: 250 },
  { id: 'bat', name: '박쥐', frames: [24, 25, 26], cost: 400 },
];

export const DEFAULT_CHARACTER_ID = 'green';

export function findCharacter(id) {
  return CHARACTERS.find((character) => character.id === id) ?? null;
}
