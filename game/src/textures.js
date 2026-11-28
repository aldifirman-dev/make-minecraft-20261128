// All of the game's art is painted here, pixel by pixel, into one canvas atlas: grass, loam,
// palestone, driftwood, isleleaf, sunstrand, deep crystal, the glowing sky-shard and pondwater.
// The atlas is a 4 by 4 grid of 16 by 16 tiles, sampled with nearest-neighbour filtering.
import * as THREE from '../vendor/three.module.min.js';
import { makeRng } from './random.js';

export const TILE = 16;
export const COLS = 4;
export const ROWS = 4;
export const ATLAS = TILE * COLS;

function mix(hex, other, t) {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(other.slice(1), 16);
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r},${g},${bl})`;
}

function fill(ctx, color) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, TILE, TILE);
}

/** Sprinkles `count` 1px flecks of the given colours, deterministically. */
function flecks(ctx, rng, colors, count, size = 1) {
  for (let i = 0; i < count; i += 1) {
    ctx.fillStyle = colors[Math.floor(rng() * colors.length)];
    const s = size === 1 ? 1 : 1 + Math.floor(rng() * size);
    ctx.fillRect(Math.floor(rng() * TILE), Math.floor(rng() * TILE), s, s);
  }
}

function tileGrassTop(ctx, rng) {
  fill(ctx, '#5cab68');
  flecks(ctx, rng, ['#4f9a5b', '#6fbf7a', '#4a9156', '#82cc88'], 54);
  flecks(ctx, rng, ['#3f8350'], 8, 2);
}

function tileGrassSide(ctx, rng) {
  fill(ctx, '#8a5b3d');
  flecks(ctx, rng, ['#7a4c31', '#986947', '#74472d'], 34);
  // Turf hanging over the edge, with short drips.
  const drip = [];
  for (let x = 0; x < TILE; x += 1) drip.push(3 + Math.floor(rng() * 4));
  ctx.fillStyle = '#5cab68';
  ctx.fillRect(0, 0, TILE, 4);
  for (let x = 0; x < TILE; x += 1) ctx.fillRect(x, 4, 1, drip[x] - 4 > 0 ? drip[x] - 4 : 0);
  ctx.fillStyle = '#6fbf7a';
  for (let x = 0; x < TILE; x += 2) ctx.fillRect(x, 3, 1, 1);
  ctx.fillStyle = '#4a9156';
  for (let x = 0; x < TILE; x += 3) ctx.fillRect(x, 5 + (x % 3), 1, 1);
}

function tileDirt(ctx, rng) {
  fill(ctx, '#8a5b3d');
  flecks(ctx, rng, ['#7a4c31', '#986947', '#74472d', '#956540'], 48);
  flecks(ctx, rng, ['#6b4028'], 6, 2);
}

function tileStone(ctx, rng) {
  fill(ctx, '#8b8ea2');
  flecks(ctx, rng, ['#7d8095', '#999cb0', '#74778c', '#a3a6b8'], 56);
  // A couple of thin cracks.
  for (let c = 0; c < 3; c += 1) {
    ctx.fillStyle = '#6c6f83';
    let x = Math.floor(rng() * TILE);
    let y = Math.floor(rng() * TILE);
    for (let i = 0; i < 5; i += 1) {
      ctx.fillRect(x, y, 1, 1);
      x += rng() < 0.5 ? 1 : 0;
      y += rng() < 0.7 ? 1 : 0;
    }
  }
}

function tileWoodSide(ctx, rng) {
  fill(ctx, '#7a5434');
  for (let x = 0; x < TILE; x += 1) {
    const c = x % 4 === 0 ? '#68452a' : x % 4 === 2 ? '#8a6140' : '#7a5434';
    ctx.fillStyle = c;
    ctx.fillRect(x, 0, 1, TILE);
  }
  flecks(ctx, rng, ['#5e3d24', '#936b47'], 22);
}

function tileWoodTop(ctx, rng) {
  fill(ctx, '#8a6140');
  ctx.strokeStyle = '#68452a';
  for (let r = 2; r < 9; r += 3) ctx.strokeRect(8 - r, 8 - r, r * 2, r * 2);
  flecks(ctx, rng, ['#a5774f', '#5e3d24'], 16);
  ctx.fillStyle = '#4f331d';
  ctx.fillRect(7, 7, 2, 2);
}

function tileLeaves(ctx, rng) {
  fill(ctx, '#35704a');
  flecks(ctx, rng, ['#2b5e3d', '#428756', '#295737', '#4c9760'], 70);
  flecks(ctx, rng, ['#1f4a30'], 10, 2);
}

function tileSand(ctx, rng) {
  fill(ctx, '#e2d09a');
  flecks(ctx, rng, ['#d6c186', '#eddfb0', '#cbb57a', '#f2e6bd'], 58);
}

function tileCrystal(ctx, rng) {
  fill(ctx, '#8b8ea2');
  flecks(ctx, rng, ['#7d8095', '#999cb0'], 34);
  // Gem clusters bedded in the pale stone.
  for (let c = 0; c < 4; c += 1) {
    const cx = 2 + Math.floor(rng() * 11);
    const cy = 2 + Math.floor(rng() * 11);
    ctx.fillStyle = '#2f9ea6';
    ctx.fillRect(cx, cy, 3, 3);
    ctx.fillStyle = '#66e6e0';
    ctx.fillRect(cx + 1, cy, 2, 2);
    ctx.fillStyle = '#c8fffb';
    ctx.fillRect(cx + 1, cy + 1, 1, 1);
  }
}

function tileShard(ctx, rng) {
  fill(ctx, '#1d5d70');
  // Faceted crystal shards with bright edges and warm cores.
  const shards = [
    [4, 2, 3, 11], [8, 4, 2, 9], [11, 1, 3, 8], [2, 8, 2, 6],
  ];
  for (const [x, y, w, h] of shards) {
    ctx.fillStyle = '#7ef7ef';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#bcfffb';
    ctx.fillRect(x + 1, y + 1, 1, h - 2);
    ctx.fillStyle = '#38c8d8';
    ctx.fillRect(x + w - 1, y + 2, 1, h - 3);
  }
  ctx.fillStyle = '#ff9ee0';
  ctx.fillRect(6, 7, 2, 3);
  ctx.fillRect(10, 10, 2, 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(5, 3, 1, 2);
  ctx.fillRect(12, 2, 1, 2);
  flecks(ctx, rng, ['#63e6e2', '#a8ffff'], 10);
}

function tileCloud(ctx, rng) {
  fill(ctx, '#eef4fb');
  flecks(ctx, rng, ['#dde9f6', '#ffffff', '#d3e2f2'], 46);
  flecks(ctx, rng, ['#c6d9ec'], 8, 2);
}

function tileWater(ctx, rng) {
  fill(ctx, '#4f9ade');
  for (let y = 2; y < TILE; y += 4) {
    ctx.fillStyle = '#6fb5ee';
    ctx.fillRect(0, y, TILE, 1);
  }
  flecks(ctx, rng, ['#3f86c9', '#7cbcF0', '#5aa4e6'], 30);
}

const PAINTERS = [
  tileGrassTop, tileGrassSide, tileDirt, tileStone, tileWoodSide,
  tileWoodTop, tileLeaves, tileSand, tileCrystal, tileShard, tileCloud, tileWater,
];

/** Paint the atlas on a canvas and wrap it as a crisp Three.js texture. */
export function buildAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS;
  canvas.height = ATLAS;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const rng = makeRng(0x51504b);
  PAINTERS.forEach((paint, index) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect((index % COLS) * TILE, Math.floor(index / COLS) * TILE, TILE, TILE);
    ctx.clip();
    ctx.translate((index % COLS) * TILE, Math.floor(index / COLS) * TILE);
    paint(ctx, rng);
    ctx.restore();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/** The texture-space rectangle of one atlas tile, inset by half a texel. */
export function tileUV(tile) {
  const col = tile % COLS;
  const row = Math.floor(tile / COLS);
  const u0 = (col * TILE + 0.5) / ATLAS;
  const u1 = ((col + 1) * TILE - 0.5) / ATLAS;
  const v1 = 1 - (row * TILE + 0.5) / ATLAS;
  const v0 = 1 - ((row + 1) * TILE - 0.5) / ATLAS;
  return { u0, u1, v0, v1 };
}
