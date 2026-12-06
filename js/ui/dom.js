// Small DOM helpers shared by the screens.
import { SHEETS, tileRect } from '../assets.js';

export function byId(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`#${id} 요소가 없습니다.`);
  return element;
}

export function element(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

function sprite(url, sheetWidth, sheetHeight, sx, sy, size, scale) {
  const node = element('span', 'sprite');
  Object.assign(node.style, {
    width: `${size * scale}px`,
    height: `${size * scale}px`,
    backgroundImage: `url(${url})`,
    backgroundSize: `${sheetWidth * scale}px ${sheetHeight * scale}px`,
    backgroundPosition: `-${sx * scale}px -${sy * scale}px`,
  });
  return node;
}

export function tileSprite(index, scale) {
  const sheet = SHEETS.tiles;
  const { sx, sy, size } = tileRect(sheet, index);
  return sprite(sheet.url, sheet.cols * size, sheet.rows * size, sx, sy, size, scale);
}

// First frame of a character's sprite strip (see character-art.js).
export function characterSprite(art, characterId, scale) {
  const strip = art.get(characterId);
  return sprite(strip.url, strip.size * strip.frameCount, strip.size, 0, 0, strip.size, scale);
}
