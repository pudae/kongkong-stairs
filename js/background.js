// Scenery behind the stairs: sky, a horizon strip, and ground for the current height theme,
// cross-fading when the theme changes. Night themes darken it and add twinkling stars.
import { SHEETS, tileRect } from './assets.js';
import { THEMES, themeIndexAt } from './themes.js';

const HORIZON_SCREEN_Y = 0.8; // the horizon stays at this fraction of the canvas height
const PARALLAX_X = 0.3;
const FADE_SECONDS = 1.2;
const STAR_COUNT = 70;
const NIGHT_COLOR = '12, 16, 48';
const STARS_FROM_NIGHT = 0.5; // stars appear when a theme is at least this dark

function mod(n, m) {
  return ((n % m) + m) % m;
}

export class Background {
  constructor(image) {
    this.image = image;
    this.time = 0;
    // Star positions are fractions of the sky area, so they fit any canvas size.
    this.stars = Array.from({ length: STAR_COUNT }, () => ({
      x: Math.random(),
      y: Math.random(),
      phase: Math.random() * Math.PI * 2,
      speed: 1 + Math.random() * 2,
      size: Math.random() < 0.2 ? 2 : 1,
    }));
    this.reset();
  }

  reset() {
    this.themeIndex = 0;
    this.previousThemeIndex = 0;
    this.fade = 1;
  }

  update(dt, floor) {
    this.time += dt;
    const index = themeIndexAt(floor);
    if (index !== this.themeIndex) {
      this.previousThemeIndex = this.themeIndex;
      this.themeIndex = index;
      this.fade = 0;
    }
    this.fade = Math.min(1, this.fade + dt / FADE_SECONDS);
  }

  draw(ctx, canvas, scale, cameraX) {
    if (this.fade < 1) this.#drawTheme(ctx, canvas, scale, cameraX, THEMES[this.previousThemeIndex]);
    ctx.globalAlpha = this.fade;
    this.#drawTheme(ctx, canvas, scale, cameraX, THEMES[this.themeIndex]);
    ctx.globalAlpha = 1;
  }

  #drawTheme(ctx, canvas, scale, cameraX, theme) {
    const sheet = SHEETS.backgrounds;
    const tileSize = sheet.tile * scale;
    const horizonY = Math.round(canvas.height * HORIZON_SCREEN_Y);
    const offsetX = Math.round(-cameraX * scale * PARALLAX_X);
    const firstColumn = Math.floor(-offsetX / tileSize);
    const lastColumn = Math.ceil((canvas.width - offsetX) / tileSize);
    // Row k sits at horizonY + (k - 1) * tileSize: k < 0 sky, k = 0 horizon strip, k > 0 ground.
    const firstRow = Math.floor(-horizonY / tileSize);
    const lastRow = Math.ceil((canvas.height - horizonY) / tileSize) + 1;
    const { sky, horizon, ground } = theme.background;

    for (let k = firstRow; k <= lastRow; k++) {
      const tiles = k < 0 ? sky : k === 0 ? horizon : ground;
      const y = horizonY + (k - 1) * tileSize;
      for (let c = firstColumn; c <= lastColumn; c++) {
        const { sx, sy, size } = tileRect(sheet, tiles[mod(c, tiles.length)]);
        ctx.drawImage(this.image, sx, sy, size, size, offsetX + c * tileSize, y, tileSize, tileSize);
      }
    }

    if (theme.night <= 0) return;
    const alpha = ctx.globalAlpha;
    ctx.fillStyle = `rgba(${NIGHT_COLOR}, ${theme.night})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (theme.night >= STARS_FROM_NIGHT) {
      const pixel = Math.max(1, Math.round(scale / 2));
      ctx.fillStyle = '#fffbe6';
      for (const star of this.stars) {
        ctx.globalAlpha = alpha * (0.45 + 0.55 * Math.abs(Math.sin(this.time * star.speed + star.phase)));
        const size = star.size * pixel;
        ctx.fillRect(Math.round(star.x * canvas.width), Math.round(star.y * (horizonY - tileSize)), size, size);
      }
      ctx.globalAlpha = alpha;
    }
  }
}
