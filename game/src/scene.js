// Everything the eye sees: the Three.js renderer and camera, the gradient sky, fog and lights, a
// mesh per chunk that is rebuilt when its blocks change, the block highlight, shard halos and the
// little cube bursts that fly off a mined block.
import * as THREE from '../vendor/three.module.min.js';
import { BLOCKS, COLORS, WORLD } from './config.js';
import { buildAtlas } from './textures.js';
import { buildChunk } from './mesher.js';
import { CHUNKS_X, CHUNKS_Y, CHUNKS_Z } from './world.js';

function skyTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, '#3f6b9e');
  gradient.addColorStop(0.42, '#8fb6d6');
  gradient.addColorStop(0.62, '#d7e6ea');
  gradient.addColorStop(1, '#f3e2cd');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 8, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(160,255,246,0.85)');
  gradient.addColorStop(0.6, 'rgba(110,220,255,0.25)');
  gradient.addColorStop(1, 'rgba(110,220,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class View {
  constructor(canvas, world) {
    this.world = world;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(COLORS.fog, 46, 150);
    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 500);
    this.camera.rotation.order = 'YXZ';

    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(320, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }),
    );
    this.scene.add(sky);

    const hemi = new THREE.HemisphereLight(0xeaf6ff, 0x93a3ad, 1.15);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.25);
    sun.position.set(60, 120, 40);
    this.scene.add(sun);
    // A softer light from below keeps the sky island's underside readable rather than black.
    const uplight = new THREE.DirectionalLight(0xdceaf5, 0.65);
    uplight.position.set(-30, -80, 20);
    this.scene.add(uplight);

    this.atlas = buildAtlas();
    this.terrainMaterial = new THREE.MeshLambertMaterial({ map: this.atlas, vertexColors: true });
    this.glowMaterial = new THREE.MeshBasicMaterial({ map: this.atlas, vertexColors: true });
    this.waterMaterial = new THREE.MeshLambertMaterial({
      map: this.atlas, vertexColors: true, transparent: true, opacity: 0.7,
      depthWrite: false, side: THREE.DoubleSide,
    });

    this.chunks = new Map();
    this.haloTexture = glowTexture();
    this.halos = new Map();
    for (const [x, y, z] of world.shardBlocks) this.addHalo(x, y, z);

    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.008, 1.008, 1.008));
    this.highlight = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({
      color: 0xf4ffff, transparent: true, opacity: 0.75, depthTest: true,
    }));
    this.highlight.visible = false;
    this.scene.add(this.highlight);

    this.particleGeometry = new THREE.BoxGeometry(0.13, 0.13, 0.13);
    this.particleMaterials = new Map();
    this.particles = [];
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  materialFor(color) {
    if (!this.particleMaterials.has(color)) {
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
      this.particleMaterials.set(color, material);
    }
    return this.particleMaterials.get(color);
  }

  addHalo(x, y, z) {
    const key = `${x},${y},${z}`;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.haloTexture, color: COLORS.shard, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.9,
    }));
    sprite.position.set(x + 0.5, y + 0.5, z + 0.5);
    sprite.scale.set(2.6, 2.6, 1);
    this.scene.add(sprite);
    this.halos.set(key, sprite);
  }

  removeHalo(x, y, z) {
    const key = `${x},${y},${z}`;
    const sprite = this.halos.get(key);
    if (!sprite) return;
    this.scene.remove(sprite);
    sprite.material.dispose();
    this.halos.delete(key);
  }

  /** Drop every chunk mesh (a new run regenerates the world under the same view). */
  clearChunks() {
    for (const entry of this.chunks.values()) {
      for (const mesh of entry.meshes) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
      }
    }
    this.chunks.clear();
    for (const sprite of this.halos.values()) {
      this.scene.remove(sprite);
      sprite.material.dispose();
    }
    this.halos.clear();
  }

  buildChunkAt(key) {
    const [cx, cy, cz] = key.split(',').map(Number);
    const previous = this.chunks.get(key);
    const result = buildChunk(this.world, cx, cy, cz);
    if (previous) {
      for (const mesh of previous.meshes) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
      }
      this.chunks.delete(key);
    }
    const meshes = [];
    if (result.terrain) {
      const mesh = new THREE.Mesh(result.terrain, this.terrainMaterial);
      mesh.name = `chunk ${key}`;
      this.scene.add(mesh);
      meshes.push(mesh);
    }
    if (result.glow) {
      const mesh = new THREE.Mesh(result.glow, this.glowMaterial);
      this.scene.add(mesh);
      meshes.push(mesh);
    }
    if (result.water) {
      const mesh = new THREE.Mesh(result.water, this.waterMaterial);
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      meshes.push(mesh);
    }
    if (meshes.length) this.chunks.set(key, { meshes });
  }

  /** Build every chunk the world dirtied, up to `budget` chunks this call. */
  refreshChunks(budget = 4) {
    let built = 0;
    for (const key of this.world.dirty) {
      this.world.dirty.delete(key);
      this.buildChunkAt(key);
      built += 1;
      if (built >= budget) break;
    }
    return built;
  }

  /** Build all non-empty chunks in one go (used before a screenshot is staged). */
  buildAllChunks() {
    this.world.dirty.clear();
    for (let cy = 0; cy < CHUNKS_Y; cy += 1) {
      for (let cz = 0; cz < CHUNKS_Z; cz += 1) {
        for (let cx = 0; cx < CHUNKS_X; cx += 1) {
          const key = `${cx},${cy},${cz}`;
          if (!this.chunks.has(key)) this.buildChunkAt(key);
        }
      }
    }
  }

  showHighlight(hit) {
    if (!hit) {
      this.highlight.visible = false;
      return;
    }
    this.highlight.visible = true;
    this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  }

  burst(x, y, z, blockId) {
    const def = BLOCKS[blockId];
    const color = new THREE.Color(def.swatch && def.swatch.startsWith('#') ? def.swatch : '#b9a27b');
    for (let i = 0; i < 7; i += 1) {
      const mesh = new THREE.Mesh(this.particleGeometry, this.materialFor(color).clone());
      mesh.position.set(x + 0.2 + Math.random() * 0.6, y + 0.2 + Math.random() * 0.6, z + 0.2 + Math.random() * 0.6);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 3.2,
        vy: 1.5 + Math.random() * 3.4,
        vz: (Math.random() - 0.5) * 3.2,
        life: 0.55 + Math.random() * 0.3,
        max: 0.85,
      });
    }
    while (this.particles.length > 70) {
      const gone = this.particles.shift();
      this.scene.remove(gone.mesh);
      gone.mesh.material.dispose();
    }
  }

  clearParticles() {
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      p.mesh.material.dispose();
    }
    this.particles.length = 0;
  }

  updateParticles(dt, gravitySign = -1) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 22 * dt * -gravitySign;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.material.opacity = Math.min(1, p.life / 0.35);
      p.mesh.rotation.x += dt * 4;
      p.mesh.rotation.y += dt * 3;
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  get size() {
    return { width: WORLD.sizeX, height: WORLD.sizeY };
  }
}
