// Draws the game state onto the canvas. Owns only visual state (smoothed positions, fall motion);
// game rules stay in Game.
import { SHEETS, TILE, tileRect } from './assets.js';

// World units are source-art pixels. Stair i's top edge is at y = -i * STEP_Y.
// STEP_X equals the stair width so straight runs never overlap the character, and
// STEP_Y leaves room for the 24px character under the stair two rows up after a turn.
const STAIR_WIDTH = SHEETS.tiles.tile * 2;
const STEP_X = STAIR_WIDTH;
const STEP_Y = 22;
const VIEW_HEIGHT = 330; // world units shown vertically, before integer scaling
const PLAYER_SCREEN_Y = 0.62; // player's vertical position as a fraction of the canvas height
const FOLLOW_RATE = 28;
const CAMERA_RATE = 10;
const BACKGROUND_PARALLAX = 0.3;
const FALL_GRAVITY = 900;
const FALL_HOP = -160;
const FALL_DRIFT = 50;

function approach(current, target, rate, dt) {
  return current + (target - current) * Math.min(1, rate * dt);
}

function mod(n, m) {
  return ((n % m) + m) % m;
}

export class Renderer {
  constructor(canvas, images) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.images = images;
    this.time = 0;
    this.resize();
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.canvas.clientWidth * dpr);
    this.canvas.height = Math.round(this.canvas.clientHeight * dpr);
    this.scale = Math.max(2, Math.round(this.canvas.height / VIEW_HEIGHT));
  }

  reset(game) {
    const { x, y } = this.#stairPosition(game, game.step);
    this.player = { x, y, vx: 0, vy: 0, falling: false };
    this.camera = { x, y };
  }

  update(dt, game) {
    this.time += dt;
    const player = this.player;
    if (game.state === 'over') {
      if (!player.falling) {
        player.falling = true;
        player.vx = game.facing * FALL_DRIFT;
        player.vy = FALL_HOP;
      }
      player.vy += FALL_GRAVITY * dt;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      return;
    }
    const target = this.#stairPosition(game, game.step);
    player.x = approach(player.x, target.x, FOLLOW_RATE, dt);
    player.y = approach(player.y, target.y, FOLLOW_RATE, dt);
    this.camera.x = approach(this.camera.x, player.x, CAMERA_RATE, dt);
    this.camera.y = approach(this.camera.y, player.y, CAMERA_RATE, dt);
  }

  draw(game, character) {
    const { ctx, canvas, scale, camera } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    this.#drawBackground();

    // Snap the camera to whole device pixels so pixel art does not shimmer.
    const originX = Math.round(canvas.width / 2 - camera.x * scale);
    const originY = Math.round(canvas.height * PLAYER_SCREEN_Y - camera.y * scale);
    ctx.setTransform(scale, 0, 0, scale, originX, originY);

    const topWorldY = -originY / scale;
    const bottomWorldY = (canvas.height - originY) / scale;
    const first = Math.max(0, Math.floor(-bottomWorldY / STEP_Y) - 1);
    const last = Math.min(game.stairs.length - 1, Math.ceil(-topWorldY / STEP_Y) + 1);
    for (let i = first; i <= last; i++) this.#drawStair(game, i);
    this.#drawPlayer(game, character);
  }

  #stairPosition(game, index) {
    return { x: game.stairs[index].col * STEP_X, y: -index * STEP_Y };
  }

  #drawTile(sheetName, index, x, y, flip = false) {
    const sheet = SHEETS[sheetName];
    const { sx, sy, size } = tileRect(sheet, index);
    const ctx = this.ctx;
    if (!flip) {
      ctx.drawImage(this.images[sheetName], sx, sy, size, size, x, y, size, size);
      return;
    }
    ctx.save();
    ctx.translate(x + size, y);
    ctx.scale(-1, 1);
    ctx.drawImage(this.images[sheetName], sx, sy, size, size, 0, 0, size, size);
    ctx.restore();
  }

  #drawStair(game, index) {
    const { x, y } = this.#stairPosition(game, index);
    const half = STAIR_WIDTH / 2;
    this.#drawTile('tiles', TILE.stairLeft, x - half, y);
    this.#drawTile('tiles', TILE.stairRight, x, y);
    if (game.stairs[index].coin) {
      const frame = TILE.coinFrames[Math.floor(this.time * 4) % TILE.coinFrames.length];
      const bob = Math.round(Math.sin(this.time * 5 + index) * 1.5);
      this.#drawTile('tiles', frame, x - SHEETS.tiles.tile / 2, y - 20 + bob);
    }
  }

  #drawPlayer(game, character) {
    const size = SHEETS.characters.tile;
    const frame = character.frames[game.step % character.frames.length];
    // The source sprites face right.
    this.#drawTile('characters', frame, Math.round(this.player.x - size / 2), Math.round(this.player.y - size), game.facing < 0);
  }

  // Sky above, a horizon strip, and ground below, scrolled slower than the stairs.
  #drawBackground() {
    const { ctx, canvas, scale, camera } = this;
    const sheet = SHEETS.backgrounds;
    const tileSize = sheet.tile * scale;
    const horizonY = Math.round(canvas.height * PLAYER_SCREEN_Y - camera.y * scale * BACKGROUND_PARALLAX);
    const offsetX = Math.round(-camera.x * scale * BACKGROUND_PARALLAX);
    const firstColumn = Math.floor(-offsetX / tileSize);
    const lastColumn = Math.ceil((canvas.width - offsetX) / tileSize);
    // Row k sits at horizonY + (k - 1) * tileSize: k < 0 sky, k = 0 horizon strip, k > 0 ground.
    const firstRow = Math.floor(-horizonY / tileSize);
    const lastRow = Math.ceil((canvas.height - horizonY) / tileSize) + 1;

    for (let k = firstRow; k <= lastRow; k++) {
      const tiles = k < 0 ? TILE.skyColumns : k === 0 ? TILE.horizonColumns : TILE.groundColumns;
      const y = horizonY + (k - 1) * tileSize;
      for (let c = firstColumn; c <= lastColumn; c++) {
        const { sx, sy, size } = tileRect(sheet, tiles[mod(c, tiles.length)]);
        ctx.drawImage(this.images.backgrounds, sx, sy, size, size, offsetX + c * tileSize, y, tileSize, tileSize);
      }
    }
  }
}
