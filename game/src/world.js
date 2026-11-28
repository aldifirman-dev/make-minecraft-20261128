// The voxel world: one flat byte grid of block ids, the reads and writes the rest of the game
// uses, the list of chunks an edit dirtied, and a block raycast for the player's mining aim.
import { AIR, BLOCKS, WORLD } from './config.js';

const CS = WORLD.chunk;
const CHUNKS_X = Math.ceil(WORLD.sizeX / CS);
const CHUNKS_Y = Math.ceil(WORLD.sizeY / CS);
const CHUNKS_Z = Math.ceil(WORLD.sizeZ / CS);

export class World {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.sizeX = WORLD.sizeX;
    this.sizeY = WORLD.sizeY;
    this.sizeZ = WORLD.sizeZ;
    this.data = new Uint8Array(this.sizeX * this.sizeY * this.sizeZ);
    this.dirty = new Set();
    this.shardBlocks = [];
  }

  index(x, y, z) {
    return (y * this.sizeZ + z) * this.sizeX + x;
  }

  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sizeX && y < this.sizeY && z < this.sizeZ;
  }

  get(x, y, z) {
    if (!this.inside(x, y, z)) return AIR;
    return this.data[this.index(x, y, z)];
  }

  isSolid(x, y, z) {
    return BLOCKS[this.get(x, y, z)].solid;
  }

  isOpaque(x, y, z) {
    return BLOCKS[this.get(x, y, z)].opaque;
  }

  /** Write a block and mark every chunk whose mesh it touches. */
  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return false;
    const at = this.index(x, y, z);
    if (this.data[at] === id) return false;
    this.data[at] = id;
    const cx = Math.floor(x / CS);
    const cy = Math.floor(y / CS);
    const cz = Math.floor(z / CS);
    const lx = x % CS;
    const ly = y % CS;
    const lz = z % CS;
    const mark = (nx, ny, nz) => {
      if (nx < 0 || ny < 0 || nz < 0 || nx >= CHUNKS_X || ny >= CHUNKS_Y || nz >= CHUNKS_Z) return;
      this.dirty.add(`${nx},${ny},${nz}`);
    };
    mark(cx, cy, cz);
    if (lx === 0) mark(cx - 1, cy, cz);
    if (lx === CS - 1) mark(cx + 1, cy, cz);
    if (ly === 0) mark(cx, cy - 1, cz);
    if (ly === CS - 1) mark(cx, cy + 1, cz);
    if (lz === 0) mark(cx, cy, cz - 1);
    if (lz === CS - 1) mark(cx, cy, cz + 1);
    return true;
  }

  clear() {
    this.data.fill(AIR);
    this.dirty.clear();
    this.shardBlocks = [];
  }

  /** The highest solid block in a column, or -1 for a column of air. */
  surfaceY(x, z) {
    for (let y = this.sizeY - 1; y >= 0; y -= 1) if (BLOCKS[this.get(x, y, z)].solid) return y;
    return -1;
  }

  /**
   * The highest solid block at or below `maxY`: the walkable ground of the lower isles, without
   * the mirrored island hanging overhead.
   */
  groundBelow(x, z, maxY = 50) {
    for (let y = Math.min(maxY, this.sizeY - 1); y >= 0; y -= 1) {
      if (BLOCKS[this.get(x, y, z)].solid) return y;
    }
    return -1;
  }

  /**
   * Walk the voxel grid along a ray (Amanatides-Woo traversal) and return the first solid block
   * inside `reach`, with the face normal it was entered through. Water is not a target.
   */
  raycast(origin, direction, reach) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = Math.sign(direction.x);
    const stepY = Math.sign(direction.y);
    const stepZ = Math.sign(direction.z);
    const invX = direction.x === 0 ? Infinity : Math.abs(1 / direction.x);
    const invY = direction.y === 0 ? Infinity : Math.abs(1 / direction.y);
    const invZ = direction.z === 0 ? Infinity : Math.abs(1 / direction.z);
    let tMaxX = stepX === 0 ? Infinity : ((stepX > 0 ? x + 1 - origin.x : origin.x - x) * invX);
    let tMaxY = stepY === 0 ? Infinity : ((stepY > 0 ? y + 1 - origin.y : origin.y - y) * invY);
    let tMaxZ = stepZ === 0 ? Infinity : ((stepZ > 0 ? z + 1 - origin.z : origin.z - z) * invZ);
    let normal = { x: 0, y: 0, z: 0 };
    let distance = 0;
    for (let guard = 0; guard < 256 && distance <= reach; guard += 1) {
      const id = this.get(x, y, z);
      if (id !== AIR && !BLOCKS[id].liquid) {
        return { x, y, z, id, nx: normal.x, ny: normal.y, nz: normal.z, distance };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        distance = tMaxX;
        tMaxX += invX;
        normal = { x: -stepX, y: 0, z: 0 };
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        distance = tMaxY;
        tMaxY += invY;
        normal = { x: 0, y: -stepY, z: 0 };
      } else {
        z += stepZ;
        distance = tMaxZ;
        tMaxZ += invZ;
        normal = { x: 0, y: 0, z: -stepZ };
      }
    }
    return null;
  }
}

export { CS, CHUNKS_X, CHUNKS_Y, CHUNKS_Z };
