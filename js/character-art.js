// Builds one sprite strip per character (its frames side by side, tint applied) at load time.
// Both the canvas renderer (strip.canvas) and DOM sprites (strip.url) draw from these strips.
import { SHEETS, tileRect } from './assets.js';
import { CHARACTERS } from './characters.js';

// Pixels that are nearly gray or very light (the helmet glass and its highlights) keep their color,
// so a tint only changes the character's body.
const MIN_TINT_SATURATION = 0.2;
const MAX_TINT_LIGHTNESS = 0.82;

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

function applyTint(imageData, { hueShift = 0, hue = null, saturationScale = 1, lightnessScale = 1 }) {
  const px = imageData.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    const [h, s, l] = rgbToHsl(px[i], px[i + 1], px[i + 2]);
    if (s < MIN_TINT_SATURATION || l > MAX_TINT_LIGHTNESS) continue;
    const newHue = (((hue ?? h + hueShift) % 360) + 360) % 360;
    const [r, g, b] = hslToRgb(newHue, Math.min(1, s * saturationScale), Math.min(1, l * lightnessScale));
    px[i] = r;
    px[i + 1] = g;
    px[i + 2] = b;
  }
}

export function buildCharacterArt(sheetImage) {
  const sheet = SHEETS.characters;
  const size = sheet.tile;
  const art = new Map();
  for (const character of CHARACTERS) {
    const canvas = document.createElement('canvas');
    canvas.width = size * character.frames.length;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    character.frames.forEach((frame, i) => {
      const { sx, sy } = tileRect(sheet, frame);
      ctx.drawImage(sheetImage, sx, sy, size, size, i * size, 0, size, size);
    });
    if (character.tint) {
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      applyTint(imageData, character.tint);
      ctx.putImageData(imageData, 0, 0);
    }
    art.set(character.id, { canvas, url: canvas.toDataURL(), frameCount: character.frames.length, size });
  }
  return art;
}
