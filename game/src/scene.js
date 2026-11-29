// Everything the eye sees: the Three.js renderer and camera, the painted sky, fog and lights, a mesh
// per chunk rebuilt when its blocks change, the block highlight, the sky-shards' halos and their
// glow, and the little cube bursts that fly off a mined block.
//
// Each sky-shard carries two lights of its own: a tight point light just under it that makes the
// ceiling turf around the crystal bloom, and the halo sprite that marks it from far away. A broader,
// very soft light under the sky island lifts the whole ceiling out of black without flattening it.
import * as THREE from '../vendor/three.module.min.js';
import { BLOCKS, COLORS, WORLD } from './config.js';
import { buildAtlas } from './textures.js';
import { buildChunk } from './mesher.js';
import { CHUNKS_X, CHUNKS_Y, CHUNKS_Z } from './world.js';

/** A vertical gradient painted into a thin canvas, wrapped round the sky sphere. */
function paintSky() {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 256;
  const paint = canvas.getContext('2d');
  const wash = paint.createLinearGradient(0, 0, 0, 256);
  wash.addColorStop(0, '#3f6b9e');
  wash.addColorStop(0.42, '#8fb6d6');
  wash.addColorStop(0.62, '#d7e6ea');
  wash.addColorStop(1, '#f3e2cd');
  paint.fillStyle = wash;
  paint.fillRect(0, 0, 8, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A soft radial sprite: white core, mint body, nothing at the rim. */
function paintHalo() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const paint = canvas.getContext('2d');
  const glow = paint.createRadialGradient(32, 32, 1, 32, 32, 31);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.22, 'rgba(170,255,248,0.9)');
  glow.addColorStop(0.55, 'rgba(105,220,255,0.32)');
  glow.addColorStop(1, 'rgba(105,220,255,0)');
  paint.fillStyle = glow;
  paint.fillRect(0, 0, 64, 64);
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

    this.scene.add(new THREE.Mesh(
      new THREE.SphereGeometry(320, 24, 16),
      new THREE.MeshBasicMaterial({ map: paintSky(), side: THREE.BackSide, fog: false, depthWrite: false }),
    ));

    this.scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x93a3ad, 1.12));
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.22);
    sun.position.set(60, 120, 40);
    this.scene.add(sun);
    // The underside of a floating island gets no sun at all, so a pale uplight stands in for the
    // light a sky would bounce off the clouds.
    const bounce = new THREE.DirectionalLight(0xdceaf5, 0.68);
    bounce.position.set(-30, -80, 20);
    this.scene.add(bounce);
    // A wide, faint mint wash under the mirrored island: the ceiling reads as a lit place rather
    // than a silhouette, and the shard lights below sit on top of it.
    this.ceilingWash = new THREE.PointLight(0xa9f4ff, 7, 52, 2);
    this.ceilingWash.position.set(WORLD.sizeX / 2, 56, WORLD.sizeZ / 2);
    this.scene.add(this.ceilingWash);

    this.atlas = buildAtlas();
    this.terrainMaterial = new THREE.MeshLambertMaterial({ map: this.atlas, vertexColors: true });
    this.glowMaterial = new THREE.MeshBasicMaterial({ map: this.atlas, vertexColors: true });
    this.waterMaterial = new THREE.MeshLambertMaterial({
      map: this.atlas, vertexColors: true, transparent: true, opacity: 0.7,
      depthWrite: false, side: THREE.DoubleSide,
    });

    this.chunks = new Map();
    this.haloTexture = paintHalo();
    this.halos = new Map();
    this.haloLights = new Map();
    this.glowPulse = 0;
    for (const [x, y, z] of world.shardBlocks) this.addHalo(x, y, z);

    const frame = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.008, 1.008, 1.008));
    this.highlight = new THREE.LineSegments(frame, new THREE.LineBasicMaterial({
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
      this.particleMaterials.set(color, new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 1,
      }));
    }
    return this.particleMaterials.get(color);
  }

  /**
   * Hang a shard's halo and its glow light: the sprite says "look here" from across the isles, the
   * point light spills cool white onto the turf ceiling and the player standing under it.
   */
  addHalo(x, y, z) {
    const key = `${x},${y},${z}`;
    if (this.halos.has(key)) return;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.haloTexture, color: COLORS.shard, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.86,
    }));
    sprite.position.set(x + 0.5, y + 0.5, z + 0.5);
    sprite.scale.set(3.1, 3.1, 1);
    this.scene.add(sprite);
    this.halos.set(key, sprite);

    const lamp = new THREE.PointLight(COLORS.shard, 11, 13, 2);
    lamp.position.set(x + 0.5, y - 0.35, z + 0.5);
    this.scene.add(lamp);
    this.haloLights.set(key, lamp);
  }

  removeHalo(x, y, z) {
    const key = `${x},${y},${z}`;
    const sprite = this.halos.get(key);
    if (sprite) {
      this.scene.remove(sprite);
      sprite.material.dispose();
      this.halos.delete(key);
    }
    const lamp = this.haloLights.get(key);
    if (lamp) {
      this.scene.remove(lamp);
      this.haloLights.delete(key);
    }
  }

  /** Drop every chunk mesh and every shard glow (a new run regenerates the world under this view). */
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
    for (const lamp of this.haloLights.values()) this.scene.remove(lamp);
    this.haloLights.clear();
  }

  buildChunkAt(key) {
    const [cx, cy, cz] = key.split(',').map(Number);
    const previous = this.chunks.get(key);
    const built = buildChunk(this.world, cx, cy, cz);
    if (previous) {
      for (const mesh of previous.meshes) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
      }
      this.chunks.delete(key);
    }
    const meshes = [];
    if (built.terrain) {
      const mesh = new THREE.Mesh(built.terrain, this.terrainMaterial);
      mesh.name = `chunk ${key}`;
      this.scene.add(mesh);
      meshes.push(mesh);
    }
    if (built.glow) {
      const mesh = new THREE.Mesh(built.glow, this.glowMaterial);
      mesh.name = `shards ${key}`;
      this.scene.add(mesh);
      meshes.push(mesh);
    }
    if (built.water) {
      const mesh = new THREE.Mesh(built.water, this.waterMaterial);
      mesh.renderOrder = 2;
      this.scene.add(mesh);
      meshes.push(mesh);
    }
    if (meshes.length) this.chunks.set(key, { meshes });
  }

  /** Rebuild up to `budget` of the chunks the last edits dirtied. */
  refreshChunks(budget = 4) {
    let done = 0;
    for (const key of this.world.dirty) {
      this.world.dirty.delete(key);
      this.buildChunkAt(key);
      done += 1;
      if (done >= budget) break;
    }
    return done;
  }

  /** Build every non-empty chunk at once (before a screenshot is framed). */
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
      });
    }
    while (this.particles.length > 70) {
      const gone = this.particles.shift();
      this.scene.remove(gone.mesh);
      gone.mesh.material.dispose();
    }
  }

  clearParticles() {
    for (const particle of this.particles) {
      this.scene.remove(particle.mesh);
      particle.mesh.material.dispose();
    }
    this.particles.length = 0;
  }

  updateParticles(dt, gravitySign = -1) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const particle = this.particles[i];
      particle.life -= dt;
      if (particle.life <= 0) {
        this.scene.remove(particle.mesh);
        particle.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      particle.vy -= 22 * dt * -gravitySign;
      particle.mesh.position.x += particle.vx * dt;
      particle.mesh.position.y += particle.vy * dt;
      particle.mesh.position.z += particle.vz * dt;
      particle.mesh.material.opacity = Math.min(1, particle.life / 0.35);
      particle.mesh.rotation.x += dt * 4;
      particle.mesh.rotation.y += dt * 3;
    }
  }

  render() {
    // The halos breathe a little, so a lodged shard flickers like something alive.
    this.glowPulse += 1 / 60;
    const breath = 0.8 + Math.sin(this.glowPulse * 1.9) * 0.12;
    for (const sprite of this.halos.values()) sprite.material.opacity = breath;
    this.renderer.render(this.scene, this.camera);
  }

  get size() {
    return { width: WORLD.sizeX, height: WORLD.sizeY };
  }
}
