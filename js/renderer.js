// Draws a run onto the canvas. Owns only visual state (hop motion, particles, camera, screen
// effects); game rules stay in Game. Call handle() with each game event so effects can react.
import { SHEETS, TILE, tileRect } from './assets.js';
import { Background } from './background.js';
import { THEMES, themeIndexAt } from './themes.js';
import { CRUMBLE_SECONDS, BOSS_SECONDS } from './game.js';

// World units are source-art pixels. Stair i's top edge is at y = -i * STEP_Y.
// STEP_X equals the stair width so straight runs never overlap the character, and
// STEP_Y leaves room for the 24px character under the stair two rows up after a turn.
const STAIR_WIDTH = SHEETS.tiles.tile * 2;
const STEP_X = STAIR_WIDTH;
const STEP_Y = 22;
const VIEW_HEIGHT = 330; // world units shown vertically, before integer scaling
const PLAYER_SCREEN_Y = 0.62; // player's vertical position as a fraction of the canvas height
const CAMERA_RATE = 10;

const HOP_SECONDS = 0.08;
const HOP_HEIGHT = 7;
const SQUASH_SECONDS = 0.12;

const FALL_GRAVITY = 900;
const FALL_HOP = -160;
const FALL_DRIFT = 50;
const FALL_SLOWMO_SECONDS = 0.6; // real seconds of slow motion right after a fall
const FALL_SLOWMO_RATE = 0.3;
const FALL_ZOOM = 1.35;
const ZOOM_RATE = 6;

const TRAIL_LENGTH = 5;
const TRAIL_INTERVAL = 0.025;
const FEVER_STREAKS = 14;

function approach(current, target, rate, dt) {
  return current + (target - current) * Math.min(1, rate * dt);
}

function stairPosition(game, index) {
  return { x: game.stairs[index].col * STEP_X, y: -index * STEP_Y };
}

export class Renderer {
  constructor(canvas, images, characterArt) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.images = images;
    this.characterArt = characterArt;
    this.background = new Background(images.backgrounds);
    this.time = 0;
    this.resize();
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.canvas.clientWidth * dpr);
    this.canvas.height = Math.round(this.canvas.clientHeight * dpr);
    this.scale = Math.max(2, Math.round(this.canvas.height / VIEW_HEIGHT));
  }

  // flags: [{ height, label, own }] — record markers drawn on those stairs.
  reset(game, flags) {
    const { x, y } = stairPosition(game, game.step);
    this.player = { x, baseY: y, arc: 0, fromX: x, fromY: y, hop: 1, squash: 0, vx: 0, vy: 0, falling: false };
    this.camera = { x, y };
    this.zoom = 1;
    this.slowmo = 0;
    this.shake = 0;
    this.flash = null;
    this.feverLevel = 0;
    this.particles = [];
    this.texts = [];
    this.trail = [];
    this.trailTimer = 0;
    this.beams = [];
    this.flags = flags;
    this.background.reset();
  }

  handle(event, game) {
    const player = this.player;
    const feet = { x: player.x, y: player.baseY };
    switch (event.type) {
      case 'step': {
        player.fromX = player.x;
        player.fromY = player.baseY;
        player.hop = 0;
        const target = stairPosition(game, game.step);
        if (event.item === 'coin' || event.item === 'gem') {
          const color = event.item === 'gem' ? '#4cc9f0' : '#ffd23f';
          this.#burst(target.x, target.y - 12, color, event.item === 'gem' ? 12 : 6, 60);
          this.#text(target.x, target.y - 26, `+${event.coinsGained}`, color);
        } else if (event.item === 'heart') {
          this.#burst(target.x, target.y - 12, '#ef476f', 10, 50);
          this.#text(target.x, target.y - 26, '하트!', '#ef476f');
        }
        if (game.inFever) this.#burst(feet.x, feet.y - 8, '#ffe066', 3, 30);
        if (event.feverStarted) {
          this.flash = { color: '255, 255, 255', life: 0.25, max: 0.25 };
          this.shake = Math.max(this.shake, 3);
          this.#burst(target.x, target.y - 12, '#ffd23f', 18, 110);
        }
        break;
      }
      case 'itemMagnet':
        this.#burst(feet.x, feet.y - 14, '#e63946', 12, 70);
        this.#text(feet.x, feet.y - 30, '자석!', '#e63946');
        break;
      case 'magnetPickup': {
        const at = stairPosition(game, event.index);
        const color = event.item === 'gem' ? '#4cc9f0' : '#ffd23f';
        this.beams.push({ fromX: at.x, fromY: at.y - 12, color, life: 0.25, max: 0.25 });
        this.#burst(at.x, at.y - 12, color, 5, 40);
        this.#text(at.x, at.y - 26, `+${event.coinsGained}`, color);
        break;
      }
      case 'itemClock':
        this.#burst(feet.x, feet.y - 14, '#06d6a0', 10, 60);
        this.#text(feet.x, feet.y - 30, event.coinsGained > 0 ? `+${event.coinsGained}` : '시간 +', '#06d6a0');
        break;
      case 'itemRocket':
        this.flash = { color: '255, 159, 28', life: 0.2, max: 0.2 };
        this.shake = Math.max(this.shake, 3);
        this.#burst(feet.x, feet.y - 8, '#ff9f1c', 16, 90);
        this.#text(feet.x, feet.y - 30, '로켓! 콤보 +5', '#ff9f1c');
        break;
      case 'rocketStep': {
        player.fromX = player.x;
        player.fromY = player.baseY;
        player.hop = 0;
        const target = stairPosition(game, game.step);
        this.#burst(feet.x, feet.y, '#ff9f1c', 4, 40);
        if (event.item === 'coin' || event.item === 'gem') {
          const color = event.item === 'gem' ? '#4cc9f0' : '#ffd23f';
          this.#burst(target.x, target.y - 12, color, 6, 60);
          this.#text(target.x, target.y - 26, `+${event.coinsGained}`, color);
        } else if (event.item === 'heart') {
          this.#text(target.x, target.y - 26, '하트!', '#ef476f');
        }
        break;
      }
      case 'nearMiss':
        this.flash = { color: '255, 210, 63', life: 0.25, max: 0.25 };
        this.#burst(feet.x, feet.y - 14, '#ffd23f', 14, 80);
        this.#text(feet.x, feet.y - 34, `아슬아슬! +${event.coinsGained}`, '#ffd23f');
        break;
      case 'goldStair': {
        const at = stairPosition(game, event.index);
        this.#burst(at.x, at.y - 4, '#ffd23f', 14, 70);
        this.#text(at.x, at.y - 36, event.coinsGained > 0 ? `황금 ×3 +${event.coinsGained}` : '황금 계단', '#ffd23f');
        break;
      }
      case 'crumbleStart': {
        const at = stairPosition(game, event.index);
        this.#burst(at.x, at.y + 4, '#8d6e63', 6, 30);
        this.#text(at.x, at.y - 36, '부서진다!', '#ff9f1c');
        break;
      }
      case 'crumbleSaved':
        this.shake = Math.max(this.shake, 4);
        this.flash = { color: '239, 71, 111', life: 0.3, max: 0.3 };
        this.#burst(feet.x, feet.y + 2, '#8d6e63', 12, 60);
        this.#text(feet.x, feet.y - 30, '하트 사용! 계단 복구', '#ef476f');
        break;
      case 'bossStart':
        this.flash = { color: '230, 57, 70', life: 0.35, max: 0.35 };
        this.shake = Math.max(this.shake, 5);
        this.#burst(feet.x, feet.y - 12, '#e63946', 20, 100);
        this.#text(feet.x, feet.y - 36, `보스 층 ${event.floor}!`, '#e63946');
        break;
      case 'bossClear':
        this.flash = { color: '255, 210, 63', life: 0.3, max: 0.3 };
        this.#burst(feet.x, feet.y - 12, '#ffd23f', 20, 100);
        this.#text(feet.x, feet.y - 36, `보스 클리어! +${event.coinsGained}`, '#ffd23f');
        break;
      case 'blocked':
        this.shake = Math.max(this.shake, 4);
        this.flash = { color: '239, 71, 111', life: 0.3, max: 0.3 };
        this.#burst(feet.x, feet.y - 14, '#ef476f', 12, 70);
        this.#text(feet.x, feet.y - 30, '하트 사용!', '#ef476f');
        break;
      case 'revive': {
        const at = stairPosition(game, game.step);
        Object.assign(player, { x: at.x, baseY: at.y, fromX: at.x, fromY: at.y, arc: 0, hop: 1, vx: 0, vy: 0, falling: false });
        this.slowmo = 0;
        this.flash = { color: '255, 210, 63', life: 0.3, max: 0.3 };
        this.#burst(at.x, at.y - 12, '#ffd23f', 14, 80);
        break;
      }
      case 'ghostPass':
        this.#text(feet.x, feet.y - 30, '추월!', '#ff8fab');
        break;
      case 'fall':
      case 'timeout':
        player.falling = true;
        player.vx = game.facing * FALL_DRIFT;
        player.vy = FALL_HOP;
        player.arc = 0;
        this.slowmo = FALL_SLOWMO_SECONDS;
        this.shake = Math.max(this.shake, 6);
        break;
      default:
        break;
    }
  }

  update(dt, game) {
    this.time += dt;
    let worldDt = dt;
    if (this.slowmo > 0) {
      this.slowmo = Math.max(0, this.slowmo - dt);
      worldDt = dt * FALL_SLOWMO_RATE;
    }
    this.background.update(dt, game.step);

    const player = this.player;
    if (player.falling) {
      player.vy += FALL_GRAVITY * worldDt;
      player.x += player.vx * worldDt;
      player.baseY += player.vy * worldDt;
    } else {
      const target = stairPosition(game, game.step);
      if (player.hop < 1) {
        player.hop = Math.min(1, player.hop + worldDt / HOP_SECONDS);
        player.x = player.fromX + (target.x - player.fromX) * player.hop;
        player.baseY = player.fromY + (target.y - player.fromY) * player.hop;
        player.arc = Math.sin(Math.PI * player.hop) * HOP_HEIGHT;
        if (player.hop === 1) {
          player.squash = SQUASH_SECONDS;
          this.#dust(target.x, target.y);
        }
      } else {
        player.x = target.x;
        player.baseY = target.y;
        player.arc = 0;
      }
      this.camera.x = approach(this.camera.x, player.x, CAMERA_RATE, dt);
      this.camera.y = approach(this.camera.y, player.baseY, CAMERA_RATE, dt);
    }
    player.squash = Math.max(0, player.squash - worldDt);

    this.trailTimer -= dt;
    if (!game.inFever) {
      this.trail = [];
    } else if (this.trailTimer <= 0) {
      this.trailTimer = TRAIL_INTERVAL;
      this.trail.unshift({ x: player.x, y: player.baseY - player.arc });
      this.trail.length = Math.min(this.trail.length, TRAIL_LENGTH);
    }

    this.zoom = approach(this.zoom, player.falling ? FALL_ZOOM : 1, ZOOM_RATE, dt);
    this.feverLevel = approach(this.feverLevel, game.inFever ? 1 : 0, 6, dt);
    this.shake = Math.max(0, this.shake - dt * 20);
    if (this.flash) {
      this.flash.life -= dt;
      if (this.flash.life <= 0) this.flash = null;
    }

    for (const p of this.particles) {
      p.life -= worldDt;
      p.vy += p.gravity * worldDt;
      p.x += p.vx * worldDt;
      p.y += p.vy * worldDt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const t of this.texts) {
      t.life -= worldDt;
      t.y -= 22 * worldDt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
    for (const b of this.beams) b.life -= dt;
    this.beams = this.beams.filter((b) => b.life > 0);
  }

  draw(game, characterId) {
    const { ctx, canvas, camera } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    this.background.draw(ctx, canvas, this.scale, camera.x);
    if (this.feverLevel > 0.01) this.#drawFeverSky();

    const s = this.scale * this.zoom;
    const shakeX = this.shake > 0 ? (Math.random() * 2 - 1) * this.shake * s : 0;
    const shakeY = this.shake > 0 ? (Math.random() * 2 - 1) * this.shake * s : 0;
    // Snap the camera to whole device pixels so pixel art does not shimmer.
    const originX = Math.round(canvas.width / 2 - camera.x * s + shakeX);
    const originY = Math.round(canvas.height * PLAYER_SCREEN_Y - camera.y * s + shakeY);
    ctx.setTransform(s, 0, 0, s, originX, originY);

    const topWorldY = -originY / s;
    const bottomWorldY = (canvas.height - originY) / s;
    const first = Math.max(0, Math.floor(-bottomWorldY / STEP_Y) - 1);
    const last = Math.min(game.stairs.length - 1, Math.ceil(-topWorldY / STEP_Y) + 2);
    for (let i = first; i <= last; i++) this.#drawStair(game, i);
    for (const flag of this.flags) {
      if (flag.height >= first && flag.height <= last) this.#drawFlag(game, flag);
    }
    this.#drawGhost(game, characterId);
    this.#drawPlayer(game, characterId);
    this.#drawItemAuras(game);
    this.#drawParticles();
    if (game.inBoss) this.#drawBoss(game);

    if (this.flash) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = `rgba(${this.flash.color}, ${0.55 * (this.flash.life / this.flash.max)})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  #drawTile(index, x, y, size = SHEETS.tiles.tile) {
    const { sx, sy, size: source } = tileRect(SHEETS.tiles, index);
    this.ctx.drawImage(this.images.tiles, sx, sy, source, source, x, y, size, size);
  }

  #drawStair(game, index) {
    const { x, y } = stairPosition(game, index);
    const { stairs } = THEMES[themeIndexAt(index)];
    const half = STAIR_WIDTH / 2;
    this.#drawTile(stairs.left, x - half, y);
    this.#drawTile(stairs.right, x, y);
    const special = game.stairs[index].special;
    if (special) this.#drawSpecial(game, special, index, x, y);
    const extra = game.stairs[index].extra;
    if (extra) this.#drawExtra(extra, x, y - 20 + Math.round(Math.sin(this.time * 5 + index) * 1.5));
    const item = game.stairs[index].item;
    if (!item) return;
    const bob = Math.round(Math.sin(this.time * 5 + index) * 1.5);
    const tile = item === 'coin'
      ? TILE.coinFrames[Math.floor(this.time * 4) % TILE.coinFrames.length]
      : item === 'gem' ? TILE.gem : TILE.heart;
    this.#drawTile(tile, x - SHEETS.tiles.tile / 2, y - 20 + bob);
  }

  // Special stairs, drawn over the stair tiles: gold glows, crumbling stairs show cracks
  // (and shake while the player stands on them).
  #drawSpecial(game, special, index, x, y) {
    const ctx = this.ctx;
    const left = x - STAIR_WIDTH / 2;
    const h = SHEETS.tiles.tile / 2;
    ctx.save();
    if (special === 'gold') {
      ctx.globalAlpha = 0.55 + 0.2 * Math.sin(this.time * 6 + index);
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(left, y, STAIR_WIDTH, h);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff8d6';
      const shine = ((this.time * 30 + index * 7) % (STAIR_WIDTH + 8)) - 4;
      ctx.fillRect(left + shine, y + 1, 2, h - 2);
      ctx.strokeStyle = '#b8860b';
      ctx.lineWidth = 1;
      ctx.strokeRect(left + 0.5, y + 0.5, STAIR_WIDTH - 1, h - 1);
    } else if (special === 'crumble') {
      const active = game.crumbleLeft > 0 && game.step === index;
      const dx = active ? Math.round((Math.random() * 2 - 1) * 1.5) : 0;
      ctx.globalAlpha = active ? 0.5 + 0.4 * (1 - game.crumbleLeft / CRUMBLE_SECONDS) : 0.35;
      ctx.fillStyle = '#5d4037';
      ctx.fillRect(left + dx, y, STAIR_WIDTH, h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#2b2d42';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(left + 6 + dx, y);
      ctx.lineTo(left + 10 + dx, y + h / 2);
      ctx.lineTo(left + 7 + dx, y + h);
      ctx.moveTo(left + STAIR_WIDTH - 9 + dx, y);
      ctx.lineTo(left + STAIR_WIDTH - 13 + dx, y + h / 2);
      ctx.lineTo(left + STAIR_WIDTH - 10 + dx, y + h);
      ctx.moveTo(left + STAIR_WIDTH / 2 + dx, y + 1);
      ctx.lineTo(left + STAIR_WIDTH / 2 + 3 + dx, y + h - 1);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Bottom of the DOM HUD's coin/heart row and combo, in canvas pixels.
  #hudBottom() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = this.canvas.height / (rect.height || 1);
    let bottom = 0;
    for (const id of ['hud-coins', 'hud-shield', 'hud-combo']) {
      const el = document.getElementById(id);
      if (!el || el.hidden) continue;
      const box = (el.closest('.hud-row') ?? el).getBoundingClientRect();
      if (box.height > 0) bottom = Math.max(bottom, box.bottom - rect.top);
    }
    return (bottom || rect.height * 0.16) * dpr;
  }

  // Boss floor: pulsing red edges and a countdown bar at the top of the screen.
  #drawBoss(game) {
    const { ctx, canvas } = this;
    const unit = this.scale;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const pulse = 0.25 + 0.15 * Math.sin(this.time * 8);
    const edge = 10 * unit;
    ctx.fillStyle = `rgba(230, 57, 70, ${pulse})`;
    ctx.fillRect(0, 0, edge, canvas.height);
    ctx.fillRect(canvas.width - edge, 0, edge, canvas.height);
    const barW = canvas.width * 0.6;
    const barX = (canvas.width - barW) / 2;
    const barH = 4 * unit;
    // Below the HUD's coin/heart row (and combo), leaving room for the BOSS label above the bar.
    const barY = this.#hudBottom() + 14 * unit;
    ctx.fillStyle = 'rgba(43, 45, 66, 0.8)';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = '#e63946';
    ctx.fillRect(barX, barY, barW * (game.bossLeft / BOSS_SECONDS), barH);
    ctx.setTransform(unit, 0, 0, unit, 0, 0);
    this.#label(`BOSS ${game.bossLeft.toFixed(1)}`, canvas.width / 2 / unit, barY / unit - 1, '#e63946', 9);
    ctx.restore();
  }

  // New items drawn with Canvas shapes, inside an 18x18 box whose top-left is (x - 9, top).
  #drawExtra(extra, x, top) {
    const ctx = this.ctx;
    const cy = top + 9;
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#2b2d42';
    if (extra === 'magnet') {
      ctx.lineWidth = 4;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = '#e63946';
      ctx.beginPath();
      ctx.arc(x, cy, 5, Math.PI, 0, false);
      ctx.moveTo(x - 5, cy);
      ctx.lineTo(x - 5, cy + 5);
      ctx.moveTo(x + 5, cy);
      ctx.lineTo(x + 5, cy + 5);
      ctx.stroke();
      ctx.fillStyle = '#e9ecef';
      ctx.fillRect(x - 7, cy + 4, 4, 3);
      ctx.fillRect(x + 3, cy + 4, 4, 3);
    } else if (extra === 'clock') {
      ctx.fillStyle = '#06d6a0';
      ctx.beginPath();
      ctx.arc(x, cy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, cy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2b2d42';
      ctx.beginPath();
      ctx.moveTo(x, cy);
      ctx.lineTo(x, cy - 4);
      const a = this.time * 4;
      ctx.moveTo(x, cy);
      ctx.lineTo(x + Math.cos(a) * 3, cy + Math.sin(a) * 3);
      ctx.stroke();
    } else if (extra === 'rocket') {
      ctx.fillStyle = '#ff9f1c';
      ctx.beginPath();
      ctx.moveTo(x, cy + 6);
      ctx.lineTo(x - 2, cy + 9 + Math.sin(this.time * 30) * 1.5);
      ctx.lineTo(x + 2, cy + 9);
      ctx.fill();
      ctx.fillStyle = '#e63946';
      ctx.fillRect(x - 5, cy + 2, 3, 4);
      ctx.fillRect(x + 2, cy + 2, 3, 4);
      ctx.fillStyle = '#e9ecef';
      ctx.beginPath();
      ctx.moveTo(x, cy - 8);
      ctx.quadraticCurveTo(x + 4, cy - 3, x + 3, cy + 6);
      ctx.lineTo(x - 3, cy + 6);
      ctx.quadraticCurveTo(x - 4, cy - 3, x, cy - 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#4cc9f0';
      ctx.fillRect(x - 1, cy - 3, 2, 2);
    }
    ctx.restore();
  }

  #drawFlag(game, flag) {
    const { x, y } = stairPosition(game, flag.height);
    const size = SHEETS.tiles.tile;
    const poleX = x + STAIR_WIDTH / 2 - size + 2;
    this.#drawTile(TILE.flagPole, poleX, y - size);
    this.#drawTile(TILE.flagFrames[Math.floor(this.time * 3) % TILE.flagFrames.length], poleX, y - size * 2);
    this.#label(flag.label, poleX + size / 2, y - size * 2 - 2, flag.own ? '#ffd23f' : '#ffffff', 7);
  }

  // Ghost of the saved best run: the same character, half transparent, on the floor it reached by now.
  #drawGhost(game, characterId) {
    if (!game.ghost || game.state === 'ready') return;
    const floor = game.ghostFloor;
    if (floor === game.step || floor + 1 >= game.stairs.length) return;
    const { ctx } = this;
    const art = this.characterArt.get(characterId);
    const size = art.size;
    const { x, y } = stairPosition(game, floor);
    const facing = game.stairs[floor + 1].col - game.stairs[floor].col;
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(facing > 0 ? -1 : 1, 1);
    ctx.drawImage(art.canvas, (floor % art.frameCount) * size, 0, size, size, -size / 2, -size, size, size);
    ctx.restore();
  }

  #drawPlayer(game, characterId) {
    const { ctx, player } = this;
    const art = this.characterArt.get(characterId);
    const size = art.size;
    const frame = game.step % art.frameCount;
    // The source sprites face left.
    const flip = game.facing > 0 ? -1 : 1;
    const drawAt = (x, y, alpha, scaleX = 1, scaleY = 1) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(Math.round(x), Math.round(y));
      ctx.scale(flip * scaleX, scaleY);
      ctx.drawImage(art.canvas, frame * size, 0, size, size, -size / 2, -size, size, size);
      ctx.restore();
    };

    this.trail.forEach((ghost, i) => drawAt(ghost.x, ghost.y, 0.35 * (1 - i / TRAIL_LENGTH)));

    let scaleX = 1;
    let scaleY = 1;
    if (player.squash > 0) {
      const k = player.squash / SQUASH_SECONDS;
      scaleX = 1 + 0.25 * k;
      scaleY = 1 - 0.25 * k;
    } else if (player.hop < 1) {
      scaleX = 0.9;
      scaleY = 1.1;
    }
    const y = player.baseY - player.arc;
    drawAt(player.x, y, 1, scaleX, scaleY);

    if (game.shield && !player.falling) {
      const heart = 9;
      const bob = Math.sin(this.time * 6) * 1.5;
      this.#drawTile(TILE.heart, Math.round(player.x - heart / 2), Math.round(y - size - heart + bob), heart);
    }
  }

  // Magnet ring and pull beams, and the rocket's flame, around the player.
  #drawItemAuras(game) {
    const { ctx, player } = this;
    if (player.falling) return;
    const y = player.baseY - player.arc;
    if (game.magnetLeft > 0) {
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(this.time * 10);
      ctx.strokeStyle = '#e63946';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(player.x, y - 12, 16 + Math.sin(this.time * 6) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    for (const b of this.beams) {
      ctx.save();
      ctx.globalAlpha = b.life / b.max;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(b.fromX, b.fromY);
      ctx.lineTo(player.x, y - 12);
      ctx.stroke();
      ctx.restore();
    }
    if (game.inRocket) {
      ctx.save();
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i === 0 ? '#ffd23f' : '#ff9f1c';
        ctx.globalAlpha = 0.8 - i * 0.2;
        const w = 6 - i * 1.5;
        const h = 8 + i * 4 + Math.random() * 3;
        ctx.fillRect(Math.round(player.x - w / 2), Math.round(player.baseY), w, h);
      }
      ctx.restore();
    }
  }

  #drawParticles() {
    const ctx = this.ctx;
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    for (const t of this.texts) {
      ctx.globalAlpha = Math.min(1, (t.life / t.max) * 2);
      this.#label(t.text, t.x, t.y, t.color, 8);
    }
    ctx.globalAlpha = 1;
  }

  #label(text, x, y, color, size) {
    const ctx = this.ctx;
    ctx.font = `900 ${size}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#2b2d42';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  // Rainbow tint and falling light streaks behind the stairs while a fever lasts.
  #drawFeverSky() {
    const { ctx, canvas } = this;
    const level = this.feverLevel;
    ctx.fillStyle = `hsla(${(this.time * 160) % 360}, 90%, 60%, ${0.22 * level})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = `rgba(255, 255, 255, ${0.45 * level})`;
    const width = Math.max(2, Math.round(this.scale / 2));
    const length = canvas.height * 0.12;
    for (let i = 0; i < FEVER_STREAKS; i++) {
      const x = ((i * 0.618) % 1) * canvas.width;
      const y = ((this.time * 1.6 + i * 0.37) % 1) * (canvas.height + length) - length;
      ctx.fillRect(Math.round(x), Math.round(y), width, length);
    }
  }

  #dust(x, y) {
    for (let i = 0; i < 4; i++) {
      const side = i < 2 ? -1 : 1;
      this.particles.push({
        x: x + side * 6, y: y - 1, vx: side * (15 + Math.random() * 20), vy: -10 - Math.random() * 20,
        gravity: 60, life: 0.3, max: 0.3, size: 2, color: '#f4f1de',
      });
    }
  }

  #burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const v = speed * (0.6 + Math.random() * 0.4);
      this.particles.push({
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 20,
        gravity: 120, life: 0.45, max: 0.45, size: 2, color,
      });
    }
  }

  #text(x, y, text, color) {
    this.texts.push({ x, y, text, color, life: 0.7, max: 0.7 });
  }
}
