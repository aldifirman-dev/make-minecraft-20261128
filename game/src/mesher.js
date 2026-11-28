// Turns the voxel grid into draw-ready triangles: only faces that touch air (or water) become
// quads, with baked corner occlusion so the blocks read as solid shapes. One geometry per chunk
// for the lit terrain, one for the glowing sky-shards, one for see-through water.
import * as THREE from '../vendor/three.module.min.js';
import { AIR, BLOCKS, WATER } from './config.js';
import { tileUV } from './textures.js';
import { CS } from './world.js';

// Corner order is counter-clockwise seen from outside, so the winding faces outward.
const FACES = [
  { dir: [1, 0, 0], group: 'side', shade: 0.86, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { dir: [-1, 0, 0], group: 'side', shade: 0.78, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { dir: [0, 1, 0], group: 'top', shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { dir: [0, -1, 0], group: 'bottom', shade: 0.72, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { dir: [0, 0, 1], group: 'side', shade: 0.74, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { dir: [0, 0, -1], group: 'side', shade: 0.74, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

const AO_LEVELS = [0.55, 0.72, 0.87, 1.0];

class QuadBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.colors = [];
    this.indices = [];
    this.vertices = 0;
  }

  quad(corners, normal, tile, shade, occlusions) {
    const { u0, u1, v0, v1 } = tileUV(tile);
    const us = [u0, u1, u1, u0];
    const vs = [v0, v0, v1, v1];
    for (let i = 0; i < 4; i += 1) {
      this.positions.push(corners[i][0], corners[i][1], corners[i][2]);
      this.normals.push(normal[0], normal[1], normal[2]);
      this.uvs.push(us[i], vs[i]);
      const b = shade * AO_LEVELS[occlusions ? occlusions[i] : 3];
      this.colors.push(b, b, b);
    }
    const base = this.vertices;
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.vertices += 4;
  }

  build() {
    if (this.vertices === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

function occlusionAt(world, x, y, z) {
  return world.isOpaque(x, y, z) ? 1 : 0;
}

/**
 * Ambient occlusion for one quad corner: sample the two neighbours beside it and the one
 * diagonal to it, in the plane one block out from the face.
 */
function cornerOcclusion(world, bx, by, bz, face, corner) {
  const base = [bx + face.dir[0], by + face.dir[1], bz + face.dir[2]];
  const tangents = [];
  for (let axis = 0; axis < 3; axis += 1) if (face.dir[axis] === 0) tangents.push(axis);
  if (tangents.length < 2) return 3;
  const offset = (axis) => (corner[axis] === 1 ? 1 : -1);
  const t1 = tangents[0];
  const t2 = tangents[1];
  const sample = (a, b) => {
    const p = base.slice();
    if (a !== null) p[a] += offset(a);
    if (b !== null) p[b] += offset(b);
    return occlusionAt(world, p[0], p[1], p[2]);
  };
  const s1 = sample(t1, null);
  const s2 = sample(t2, null);
  const cornerSample = sample(t1, t2);
  if (s1 && s2) return 0;
  return 3 - (s1 + s2 + cornerSample);
}

/**
 * Mesh one chunk. Returns three geometries: `terrain` (lit opaque blocks), `glow` (unlit
 * sky-shards) and `water` (see-through pondwater), any of which may be null when empty.
 */
export function buildChunk(world, cx, cy, cz) {
  const terrain = new QuadBuilder();
  const glow = new QuadBuilder();
  const water = new QuadBuilder();
  const x0 = cx * CS;
  const y0 = cy * CS;
  const z0 = cz * CS;

  for (let ly = 0; ly < CS; ly += 1) {
    const y = y0 + ly;
    if (y >= world.sizeY) break;
    for (let lz = 0; lz < CS; lz += 1) {
      const z = z0 + lz;
      if (z >= world.sizeZ) break;
      for (let lx = 0; lx < CS; lx += 1) {
        const x = x0 + lx;
        if (x >= world.sizeX) break;
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const def = BLOCKS[id];
        const builder = def.glow ? glow : def.liquid ? water : terrain;
        for (const face of FACES) {
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];
          const neighbour = world.get(nx, ny, nz);
          if (BLOCKS[neighbour].opaque) continue;
          if (id === WATER && neighbour === WATER) continue;
          if (def.glow && neighbour === id) continue;
          const corners = face.corners.map((c) => [x + c[0], y + c[1], z + c[2]]);
          let occlusions = null;
          if (!def.glow && !def.liquid) occlusions = face.corners.map((c) => cornerOcclusion(world, x, y, z, face, c));
          builder.quad(corners, face.dir, def.tiles[face.group], face.shade, occlusions);
        }
      }
    }
  }

  return { terrain: terrain.build(), glow: glow.build(), water: water.build() };
}
