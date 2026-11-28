// The rules of a run: mine and build, flip gravity, gather the eight sky-shards, lose hearts to the
// void, and end in a win or a loss. It owns the run snapshot the HUD shows and never draws anything.
import {
  AIR, BLOCKS, GRASS, HOTBAR, PHYSICS, RULES, SHARD, START_BLOCKS, WATER,
} from './config.js';
import { generateWorld } from './generator.js';

export class Game {
  constructor({ world, player, view, hud, sfx, seed }) {
    this.world = world;
    this.player = player;
    this.view = view;
    this.hud = hud;
    this.sfx = sfx;
    this.seed = seed;
    this.mode = 'title';
    this.time = 0;
    this.hearts = RULES.hearts;
    this.shards = 0;
    this.slot = 0;
    this.inventory = { ...START_BLOCKS };
    this.dug = 0;
    this.placed = 0;
    this.flipCooldown = 0;
    this.hurtCooldown = 0;
    this.mineTimer = 0;
    this.placeTimer = 0;
    this.hit = null;
    this.messages = 0;
    this.onEnterPlay = null;
    this.onLeavePlay = null;
    this.hud.onSelect = (index) => { this.slot = index; };
    this.newRun();
  }

  get flipped() {
    return this.player.flipped;
  }

  /** Grow the archipelago again from the seed and put the player on its turf. */
  newRun() {
    this.world.dirty.clear();
    this.view.clearChunks();
    const gen = generateWorld(this.world, this.seed);
    this.gen = gen;
    this.view.buildAllChunks();
    for (const [x, y, z] of this.world.shardBlocks) this.view.addHalo(x, y, z);

    this.time = 0;
    this.hearts = RULES.hearts;
    this.shards = 0;
    this.slot = 0;
    this.inventory = { ...START_BLOCKS };
    this.dug = 0;
    this.placed = 0;
    this.flipCooldown = 0;
    this.hurtCooldown = 0;
    this.mineTimer = 0;
    this.placeTimer = 0;
    this.hit = null;
    this.spawnPlayer();
    this.mode = 'title';
    this.hud.update(this.snapshot());
    this.hud.showScreen('title');
  }

  /** Put the player on the highest patch of turf near the island's middle. */
  spawnPlayer() {
    const cx = Math.floor(this.world.sizeX / 2);
    const cz = Math.floor(this.world.sizeZ / 2) + 6;
    let best = null;
    for (let radius = 0; radius < 14 && !best; radius += 1) {
      for (let dz = -radius; dz <= radius && !best; dz += 1) {
        for (let dx = -radius; dx <= radius && !best; dx += 1) {
          const x = cx + dx;
          const z = cz + dz;
          const y = this.world.groundBelow(x, z);
          if (y < 1) continue;
          if (this.world.get(x, y, z) !== GRASS) continue;
          if (this.world.get(x, y + 1, z) !== AIR || this.world.get(x, y + 2, z) !== AIR) continue;
          best = { x: x + 0.5, y: y + 1 + PHYSICS.height / 2 + 0.02, z: z + 0.5 };
        }
      }
    }
    if (!best) best = { x: cx + 0.5, y: 46, z: cz + 0.5 };
    this.player.placeAt(best.x, best.y, best.z, Math.PI * 0.12);
    this.player.setSpawn(best.x, best.y, best.z);
    this.player.unstuck();
  }

  snapshot() {
    return {
      shards: this.shards,
      goal: RULES.shardsToWin,
      hearts: this.hearts,
      maxHearts: RULES.hearts,
      time: this.time,
      flipped: this.player.flipped,
      slot: this.slot,
      inventory: this.inventory,
    };
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === 'play') {
      this.hud.showScreen('play');
      if (this.onEnterPlay) this.onEnterPlay();
    } else if (mode === 'title') {
      this.hud.showScreen('title');
      if (this.onLeavePlay) this.onLeavePlay();
    } else if (mode === 'paused') {
      this.hud.showScreen('pause');
      if (this.onLeavePlay) this.onLeavePlay();
    } else if (mode === 'won') {
      this.hud.showWin(this.finalStats());
      if (this.onLeavePlay) this.onLeavePlay();
    } else if (mode === 'lost') {
      this.hud.showLose(this.finalStats());
      if (this.onLeavePlay) this.onLeavePlay();
    }
  }

  start() {
    if (this.mode === 'play') return;
    if (this.mode === 'won' || this.mode === 'lost') this.newRun();
    this.setMode('play');
    this.hud.update(this.snapshot());
  }

  pause() {
    if (this.mode !== 'play') return;
    document.getElementById('pause-grav').textContent = this.player.flipped ? 'up' : 'down';
    document.getElementById('pause-shards').textContent = `${this.shards} of ${RULES.shardsToWin}`;
    this.setMode('paused');
  }

  restart() {
    this.newRun();
    this.start();
    this.sfx.ensure();
  }

  finalStats() {
    const score = this.shards * 150 + this.hearts * 100 + Math.max(0, 600 - Math.floor(this.time));
    return {
      score,
      time: this.time,
      hearts: this.hearts,
      shards: this.shards,
      dug: this.dug,
    };
  }

  /** Where the camera is looking, as a block hit inside reach. */
  aim() {
    return this.world.raycast(this.player.eye(), this.player.forward(), PHYSICS.reach);
  }

  /** Turn the body (and camera) toward a block's centre. Used by the screenshot staging. */
  lookAtBlock(x, y, z) {
    const eye = this.player.eye();
    const dx = x + 0.5 - eye.x;
    const dy = y + 0.5 - eye.y;
    const dz = z + 0.5 - eye.z;
    const flat = Math.hypot(dx, dz);
    this.player.yaw = Math.atan2(-dx, -dz);
    this.player.pitch = Math.atan2(dy, flat);
  }

  flipGravity() {
    if (this.mode !== 'play' || this.flipCooldown > 0) return;
    this.player.flipped = !this.player.flipped;
    this.player.vel.y = 0;
    this.player.grounded = false;
    this.flipCooldown = RULES.flipCooldown;
    this.sfx.flip(this.player.flipped);
    this.hud.update(this.snapshot());
    this.hud.toast(
      this.player.flipped ? 'Gravity flipped — fall up to the sky island' : 'Gravity restored — the isles pull you down',
      this.player.flipped ? 'Aim at its underside and mine the glowing shards' : '',
    );
  }

  addBlock(id, amount = 1) {
    this.inventory[id] = (this.inventory[id] ?? 0) + amount;
  }

  tryMine() {
    const hit = this.aim();
    if (!hit) return false;
    const id = this.world.get(hit.x, hit.y, hit.z);
    if (id === AIR) return false;
    const def = BLOCKS[id];
    this.world.set(hit.x, hit.y, hit.z, AIR);
    this.mineTimer = 0.19;
    this.dug += 1;
    this.view.burst(hit.x, hit.y, hit.z, id);
    if (id === SHARD) {
      this.shards += 1;
      this.view.removeHalo(hit.x, hit.y, hit.z);
      this.sfx.chime();
      this.hud.toast(`Sky-shard ${this.shards} of ${RULES.shardsToWin}`, this.shards === RULES.shardsToWin ? 'The isles are restored' : 'The mist thins a little');
      if (this.shards >= RULES.shardsToWin) {
        this.setMode('won');
        this.sfx.win();
      }
    } else {
      this.addBlock(def.drop);
      this.sfx.dig();
    }
    this.hud.update(this.snapshot());
    return true;
  }

  /** Place at an exact cell (the staging uses it to build a scene without mouse aim). */
  placeBlockAt(x, y, z, slot) {
    const id = HOTBAR[slot];
    if ((this.inventory[id] ?? 0) <= 0) return false;
    if (!this.world.inside(x, y, z)) return false;
    const target = this.world.get(x, y, z);
    if (target !== AIR && target !== WATER) return false;
    if (this.player.overlapsBlock(x, y, z)) return false;
    this.world.set(x, y, z, id);
    this.inventory[id] -= 1;
    this.placed += 1;
    this.sfx.place();
    return true;
  }

  tryPlace() {
    const hit = this.aim();
    if (!hit) return false;
    const id = HOTBAR[this.slot];
    if ((this.inventory[id] ?? 0) <= 0) {
      this.hud.toast('No blocks of that kind', 'Mine more of it first');
      return false;
    }
    const x = hit.x + hit.nx;
    const y = hit.y + hit.ny;
    const z = hit.z + hit.nz;
    if (!this.world.inside(x, y, z)) return false;
    const target = this.world.get(x, y, z);
    if (target !== AIR && target !== WATER) return false;
    if (this.player.overlapsBlock(x, y, z)) return false;
    this.world.set(x, y, z, id);
    this.inventory[id] -= 1;
    this.placed += 1;
    this.placeTimer = 0.18;
    this.sfx.place();
    this.hud.update(this.snapshot());
    return true;
  }

  takeDamage(reason) {
    if (this.hurtCooldown > 0 || this.mode !== 'play') return;
    this.hearts -= 1;
    this.hurtCooldown = RULES.hurtCooldown;
    this.sfx.hurt();
    this.hud.flashHurt();
    this.hud.update(this.snapshot());
    if (this.hearts <= 0) {
      this.setMode('lost');
      this.sfx.lose();
      return;
    }
    this.player.respawn();
    this.player.unstuck();
    this.hud.toast(reason, `A heart lost — ${this.hearts} left. Back at the spawn point.`);
  }

  /** One step of play. `controls` is the Input (or a stand-in during screenshot staging). */
  update(dt, controls) {
    if (this.mode !== 'play') return;
    const look = controls.takeLook();
    this.player.addLook(look.dx, look.dy);

    if (controls.took('KeyR')) {
      this.restart();
      return;
    }
    if (controls.took('Escape')) {
      this.pause();
      return;
    }
    if (controls.took('KeyG')) this.flipGravity();
    for (let i = 0; i < HOTBAR.length; i += 1) {
      if (controls.took(`Digit${i + 1}`)) this.slot = i;
    }

    this.player.step(dt, controls.move(), controls.jump);
    this.time += dt;
    this.flipCooldown = Math.max(0, this.flipCooldown - dt);
    this.hurtCooldown = Math.max(0, this.hurtCooldown - dt);
    this.mineTimer = Math.max(0, this.mineTimer - dt);
    this.placeTimer = Math.max(0, this.placeTimer - dt);

    if (controls.digHeld && this.mineTimer <= 0) this.tryMine();
    if (controls.placeHeld && this.placeTimer <= 0) this.tryPlace();

    this.hit = this.mode === 'play' ? this.aim() : null;
    if (this.player.outOfWorld()) this.takeDamage('The void mist caught you');
    this.hud.setVoidWarning(this.mode === 'play' && (this.player.pos.y < 8 || this.player.pos.y > 108));
    this.hud.update(this.snapshot());
  }

}
