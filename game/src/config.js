// Every number the isles are built from: the world's extent, the block kinds and their atlas
// tiles, the body that walks them, and the goal. One voxel is one unit; seconds are time.

export const WORLD = {
  sizeX: 80,
  sizeY: 128,
  sizeZ: 80,
  chunk: 16,
  seed: 7,
};

export const PHYSICS = {
  gravity: 27,
  jump: 8.6,
  walk: 5.4,
  airControl: 0.55,
  swim: 3.2,
  reach: 6,
  half: 0.31,
  height: 1.8,
  eye: 0.62,
  fixedStep: 1 / 60,
};

export const RULES = {
  shardsToWin: 8,
  hearts: 5,
  flipCooldown: 0.45,
  hurtCooldown: 1.1,
  voidLow: -8,
  voidHigh: 124,
  skyIslandTop: 96,
};

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const WOOD = 4;
export const LEAVES = 5;
export const SAND = 6;
export const CRYSTAL = 7;
export const SHARD = 8;
export const CLOUD = 9;
export const WATER = 10;

/**
 * One entry per block kind. `solid` blocks the body, `opaque` hides the face behind it,
 * `glow` is drawn unlit, `liquid` is drawn in the see-through pass. `tiles` names the atlas
 * tile for each face group; `swatch` colours the hotbar slot; `drop` is what mining it yields.
 */
export const BLOCKS = [
  { id: AIR, name: 'Air', solid: false, opaque: false, tiles: null, drop: 0, swatch: '#000' },
  // Its underside is turf too, so the mirrored island's ceiling reads as an upside-down lawn.
  { id: GRASS, name: 'Mossy turf', solid: true, opaque: true, tiles: { top: 0, side: 1, bottom: 0 }, drop: DIRT, swatch: 'linear-gradient(#6cbf74, #8a5b3d 62%)' },
  { id: DIRT, name: 'Loam', solid: true, opaque: true, tiles: { top: 2, side: 2, bottom: 2 }, drop: DIRT, swatch: '#8a5b3d' },
  { id: STONE, name: 'Palestone', solid: true, opaque: true, tiles: { top: 3, side: 3, bottom: 3 }, drop: STONE, swatch: '#8b8ea2' },
  { id: WOOD, name: 'Driftwood', solid: true, opaque: true, tiles: { top: 5, side: 4, bottom: 5 }, drop: WOOD, swatch: 'repeating-linear-gradient(90deg, #7c5736 0 5px, #67452a 5px 9px)' },
  { id: LEAVES, name: 'Isleleaf', solid: true, opaque: true, tiles: { top: 6, side: 6, bottom: 6 }, drop: LEAVES, swatch: '#35704a' },
  { id: SAND, name: 'Sunstrand', solid: true, opaque: true, tiles: { top: 7, side: 7, bottom: 7 }, drop: SAND, swatch: '#e2d09a' },
  { id: CRYSTAL, name: 'Deep crystal', solid: true, opaque: true, tiles: { top: 8, side: 8, bottom: 8 }, drop: STONE, swatch: '#4fbfc0' },
  { id: SHARD, name: 'Sky-shard', solid: true, opaque: true, glow: true, tiles: { top: 9, side: 9, bottom: 9 }, drop: 0, swatch: '#9dffff' },
  { id: CLOUD, name: 'Cloudstone', solid: true, opaque: true, tiles: { top: 10, side: 10, bottom: 10 }, drop: CLOUD, swatch: '#eef4fb' },
  { id: WATER, name: 'Pondwater', solid: false, opaque: false, liquid: true, tiles: { top: 11, side: 11, bottom: 11 }, drop: 0, swatch: '#4f9ade' },
];

/** Hotbar order, keys 1 to 6. */
export const HOTBAR = [DIRT, STONE, WOOD, LEAVES, SAND, CLOUD];

/** What the player sets off with. */
export const START_BLOCKS = { [DIRT]: 24, [STONE]: 16, [WOOD]: 10, [LEAVES]: 8, [SAND]: 6, [CLOUD]: 4 };

export const COLORS = {
  skyTop: 0x6f9fd0,
  skyHorizon: 0xcfe3ea,
  fog: 0xb9d6e2,
  shard: 0x8ffff0,
  shardDeep: 0x4fc8ff,
};
