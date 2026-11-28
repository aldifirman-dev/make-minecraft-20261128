// Grows the Flipstone archipelago from a seed: the main island, its mirrored twin hanging above,
// a scatter of smaller floating islets, trees mirrored between the two, ponds, crystal veins in the
// stone, cloud shelves, and the eight glowing sky-shards the run is about.
import { AIR, CLOUD, CRYSTAL, DIRT, GRASS, LEAVES, SAND, SHARD, STONE, WATER, WOOD, WORLD } from './config.js';
import { fbm2, makeRng, range } from './random.js';

const MIRROR = 96; // the plane the sky island is flipped around

function columnNoise(x, z, seed) {
  return fbm2(x * 0.045, z * 0.045, seed + 11, 4) - 0.5;
}

/** The main island's column profile: surface height and island bottom, or null over open sky. */
function mainRelief(seed) {
  const cx = WORLD.sizeX / 2;
  const cz = WORLD.sizeZ / 2;
  const relief = new Map();
  for (let x = 0; x < WORLD.sizeX; x += 1) {
    for (let z = 0; z < WORLD.sizeZ; z += 1) {
      const dx = (x - cx) / 1.0;
      const dz = (z - cz) / 1.0;
      const dist = Math.sqrt(dx * dx + dz * dz);
      const wobble = 1 + 0.3 * fbm2(x * 0.03, z * 0.03, seed + 3, 3);
      const radius = 25.5 * wobble;
      const t = dist / radius;
      if (t > 1.02) continue;
      const rise = fbm2(x * 0.055, z * 0.055, seed + 21, 4);
      const hilly = fbm2(x * 0.11, z * 0.11, seed + 41, 3);
      let surface = 37 + (rise - 0.5) * 12 + (hilly - 0.5) * 3 - t * t * 5;
      if (t > 0.9) surface -= (t - 0.9) * 24;
      surface = Math.round(surface);
      const thickness = Math.round(9 + (1 - t) * 11 + (rise - 0.5) * 5);
      relief.set(`${x},${z}`, { surface, bottom: surface - Math.max(5, thickness), t });
    }
  }
  return relief;
}

function paintIsland(world, relief, seed, mirror) {
  for (const [key, col] of relief) {
    const [x, z] = key.split(',').map(Number);
    const top = mirror ? MIRROR - col.surface : col.surface;
    const base = mirror ? MIRROR - col.bottom : col.bottom;
    const low = Math.min(top, base);
    const high = Math.max(top, base);
    for (let y = low; y <= high; y += 1) {
      const fromSurface = mirror ? y - top : top - y;
      let id = STONE;
      if (fromSurface === 0) id = GRASS;
      else if (fromSurface <= 2) id = DIRT;
      else if (fromSurface === 3 && fbm2(x * 0.3, z * 0.3, seed + 77, 2) > 0.55) id = DIRT;
      world.set(x, y, z, id);
    }
  }
}

/** A rounded floating islet: grass on top, loam, pale stone, ragged underside. */
function buildIslet(world, islet, seed) {
  const { x: ix, y: iy, z: iz, rx, ry, rz } = islet;
  for (let x = Math.floor(ix - rx); x <= Math.ceil(ix + rx); x += 1) {
    for (let z = Math.floor(iz - rz); z <= Math.ceil(iz + rz); z += 1) {
      const nx = (x - ix) / rx;
      const nz = (z - iz) / rz;
      if (nx * nx + nz * nz > 1) continue;
      const edge = 1 - (nx * nx + nz * nz);
      const depth = ry * (0.4 + edge * 1.1) * (0.82 + 0.35 * fbm2(x * 0.2, z * 0.2, seed + 61, 3));
      const top = Math.round(iy + ry * 0.35 * edge);
      const bottom = Math.round(iy - depth);
      for (let y = bottom; y <= top; y += 1) {
        const fromTop = top - y;
        let id = STONE;
        if (fromTop === 0) id = fbm2(x * 0.4, z * 0.4, seed + 13, 2) > 0.35 ? GRASS : SAND;
        else if (fromTop <= 2) id = DIRT;
        world.set(x, y, z, id);
      }
    }
  }
}

/** A little crown of isleleaf, laid symmetrically around a trunk top. */
function treeCrown(world, x, y, z, rng, blocks) {
  for (let dy = -1; dy <= 2; dy += 1) {
    const r = dy === 2 ? 1 : dy === 1 ? 2 : 2;
    for (let dx = -r; dx <= r; dx += 1) {
      for (let dz = -r; dz <= r; dz += 1) {
        if (Math.abs(dx) === r && Math.abs(dz) === r && rng() < 0.7) continue;
        if (dx === 0 && dz === 0 && dy < 2) continue;
        const wx = x + dx;
        const wy = y + dy;
        const wz = z + dz;
        if (world.get(wx, wy, wz) !== AIR) continue;
        if (world.set(wx, wy, wz, LEAVES)) blocks.push([wx, wy, wz, LEAVES]);
      }
    }
  }
}

/** Plant a tree standing on `y` (the top solid block's y) and record its blocks for mirroring. */
function plantTree(world, x, y, z, rng, mirroredBlocks) {
  const height = 4 + Math.floor(rng() * 3);
  for (let i = 1; i <= height; i += 1) {
    if (world.set(x, y + i, z, WOOD)) mirroredBlocks.push([x, y + i, z, WOOD]);
  }
  treeCrown(world, x, y + height, z, rng, mirroredBlocks);
}

/** Pick well-spaced tree spots on the main island's turf, without planting anything yet. */
function chooseTreeSpots(world, rng, relief) {
  const spots = [...relief.entries()].filter(([, col]) => col.t < 0.72 && col.surface > 30);
  const trees = [];
  for (let i = 0; i < 60 && trees.length < 13; i += 1) {
    const [key] = spots[Math.floor(rng() * spots.length)];
    const [x, z] = key.split(',').map(Number);
    const y = world.groundBelow(x, z);
    if (y < 1 || world.get(x, y, z) !== GRASS) continue;
    if (trees.some((t) => Math.abs(t[0] - x) < 5 && Math.abs(t[1] - z) < 5)) continue;
    trees.push([x, z]);
  }
  return trees;
}

function carvePond(world, rng, cx, cz, radius) {
  const surface = world.surfaceY(cx, cz);
  if (surface < 1) return;
  for (let x = cx - radius; x <= cx + radius; x += 1) {
    for (let z = cz - radius; z <= cz + radius; z += 1) {
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz > radius * radius + 0.4) continue;
      for (let y = surface + 1; y >= surface - 1; y -= 1) {
        if (world.get(x, y, z) !== AIR) world.set(x, y, z, WATER);
      }
      world.set(x, surface - 2, z, SAND);
    }
  }
}

function seedCrystal(world, rng, relief) {
  const columns = [...relief.entries()].filter(([, col]) => col.t < 0.85);
  for (let vein = 0; vein < 26; vein += 1) {
    const [key, col] = columns[Math.floor(rng() * columns.length)];
    const [x, z] = key.split(',').map(Number);
    const y = col.bottom + 3 + Math.floor(rng() * Math.max(1, col.surface - col.bottom - 7));
    const size = 3 + Math.floor(rng() * 5);
    let bx = x;
    let by = y;
    let bz = z;
    for (let i = 0; i < size; i += 1) {
      if (world.get(bx, by, bz) === STONE) world.set(bx, by, bz, CRYSTAL);
      bx += Math.floor(rng() * 3) - 1;
      by += Math.floor(rng() * 3) - 1;
      bz += Math.floor(rng() * 3) - 1;
    }
  }
}

function seedClouds(world, rng) {
  for (let i = 0; i < 9; i += 1) {
    const cx = 10 + Math.floor(rng() * (WORLD.sizeX - 20));
    const cz = 10 + Math.floor(rng() * (WORLD.sizeZ - 20));
    const cy = 44 + Math.floor(rng() * 22);
    const rx = 2 + Math.floor(rng() * 3);
    const rz = 2 + Math.floor(rng() * 3);
    for (let x = cx - rx; x <= cx + rx; x += 1) {
      for (let z = cz - rz; z <= cz + rz; z += 1) {
        const dx = (x - cx) / rx;
        const dz = (z - cz) / rz;
        if (dx * dx + dz * dz > 1) continue;
        if (world.get(x, cy, z) === AIR) world.set(x, cy, z, CLOUD);
        if (dx * dx + dz * dz < 0.5 && world.get(x, cy + 1, z) === AIR) world.set(x, cy + 1, z, CLOUD);
      }
    }
  }
}

/**
 * Fill `world` with an island archipelago for `seed`. Shards land on the mirrored island's
 * underside and on two of the islets, so the ceiling and the islets both have to be visited.
 */
export function generateWorld(world, seed) {
  world.clear();
  const rng = makeRng(seed);
  const relief = mainRelief(seed);

  paintIsland(world, relief, seed, false);
  paintIsland(world, relief, seed, true);

  // Smaller islets scattered in the sky gap, plus a couple above the main island.
  const islets = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = range(rng, 0, Math.PI * 2);
    const dist = range(rng, 12, 32);
    islets.push({
      x: Math.round(WORLD.sizeX / 2 + Math.cos(angle) * dist),
      y: Math.round(range(rng, 45, 54)),
      z: Math.round(WORLD.sizeZ / 2 + Math.sin(angle) * dist),
      rx: range(rng, 3.5, 7),
      ry: range(rng, 2, 3.6),
      rz: range(rng, 3.5, 7),
    });
  }
  for (const islet of islets) buildIslet(world, islet, seed);

  // Trees on the main island, mirrored above so the sky island's underside has its own forest.
  const trees = chooseTreeSpots(world, rng, relief);
  const treeBlocks = [];
  for (const [x, z] of trees) {
    const y = world.groundBelow(x, z);
    if (y > 0) plantTree(world, x, y, z, rng, treeBlocks);
  }
  for (const [x, y, z, id] of treeBlocks) {
    const my = MIRROR - y;
    if (world.get(x, my, z) === AIR) world.set(x, my, z, id);
  }

  for (let i = 0; i < 4; i += 1) {
    const angle = range(rng, 0, Math.PI * 2);
    const dist = range(rng, 5, 16);
    carvePond(world, rng, Math.round(40 + Math.cos(angle) * dist), Math.round(40 + Math.sin(angle) * dist), 2 + Math.floor(rng() * 2));
  }

  seedCrystal(world, rng, relief);
  seedClouds(world, rng);

  // Six sky-shards on the mirrored island's lowest blocks, where they glow down at the player.
  const shardColumns = [...relief.entries()]
    .filter(([, col]) => col.t < 0.8 && col.surface > 33)
    .sort(() => rng() - 0.5)
    .slice(0, 6);
  for (const [key, col] of shardColumns) {
    const [x, z] = key.split(',').map(Number);
    // The mirrored island's lowest block for this column: its underside.
    const y = MIRROR - col.surface;
    if (world.set(x, y, z, SHARD)) world.shardBlocks.push([x, y, z]);
  }

  // Two more shards bedded on the tops of islets out in the sky gap.
  const isletPicks = [islets[1], islets[4]];
  for (const islet of isletPicks) {
    const x = Math.round(islet.x);
    const z = Math.round(islet.z);
    const y = world.surfaceY(x, z);
    if (y > 0 && world.set(x, y, z, SHARD)) world.shardBlocks.push([x, y, z]);
  }

  return { relief, islets, trees };
}
