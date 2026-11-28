// Screenshot staging for ?shot=start|play|flip|end&seed=N. Each scene starts a fresh world from the
// seed and drives the real rules forward with a stand-in for the keyboard, so a screenshot shows a
// run the game can actually produce: a worked patch of island, a gravity flip onto the sky island,
// or the win screen.
import { PHYSICS, SHARD } from './config.js';

/** Slide along the ceiling to a point `blocks` closer to the island's rim, still flipped. */
function stepOutToRim(game, target, blocks) {
  const dx = target.x - 40;
  const dz = target.z - 40;
  const len = Math.hypot(dx, dz) || 1;
  const px = Math.round(target.x + (dx / len) * blocks);
  const pz = Math.round(target.z + (dz / len) * blocks);
  let ceiling = -1;
  for (let y = 45; y < 76; y += 1) {
    if (game.world.isSolid(px, y, pz)) { ceiling = y; break; }
  }
  if (ceiling < 0) return false;
  const player = game.player;
  player.pos = { x: px + 0.5, y: ceiling - PHYSICS.height / 2 - 0.03, z: pz + 0.5 };
  player.vel = { x: 0, y: 0, z: 0 };
  player.flipped = true;
  player.grounded = true;
  player.yaw = Math.atan2(-dx, -dz);
  player.pitch = -0.2;
  return true;
}

/** The nearest sky-shard still in the ceiling, other than the one just mined. */
function nextShardAhead(game, target) {
  let best = null;
  let bestDistance = Infinity;
  for (const [x, y, z] of game.world.shardBlocks) {
    if (x === target.x && y === target.y && z === target.z) continue;
    if (game.world.get(x, y, z) !== SHARD) continue;
    const distance = Math.hypot(x - target.x, z - target.z);
    if (distance < 5 || distance > 26) continue;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = [x, y, z];
    }
  }
  return best;
}

/** The closest block of isleleaf hanging under the sky island, to aim the flip shot at. */
function nearestMirroredLeaves(game, x, z) {
  const world = game.world;
  let best = null;
  let bestDistance = Infinity;
  for (let bx = x - 26; bx <= x + 26; bx += 1) {
    for (let bz = z - 26; bz <= z + 26; bz += 1) {
      for (let by = 45; by <= 60; by += 1) {
        if (world.get(bx, by, bz) !== 5) continue;
        const distance = Math.hypot(bx - x, bz - z);
        if (distance < 6.5) continue;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = [bx, by, bz];
        }
      }
    }
  }
  return best;
}

/** Stands in for Input: records queued keys and held movement, with no browser involved. */
class StageControls {
  constructor() {
    this.queue = new Set();
    this.held = new Set();
    this.digHeld = false;
    this.placeHeld = false;
    this.lookDX = 0;
    this.lookDY = 0;
    this.jump = false;
    this.forward = 0;
    this.strafe = 0;
  }

  press(code) { this.queue.add(code); }
  took(code) { return this.queue.delete(code); }
  takeLook() { const look = { dx: this.lookDX, dy: this.lookDY }; this.lookDX = 0; this.lookDY = 0; return look; }
  move() { return { forward: this.forward, strafe: this.strafe }; }
}

function simulate(game, controls, seconds) {
  const step = PHYSICS.fixedStep;
  let t = 0;
  while (t < seconds && game.mode === 'play') {
    game.update(step, controls);
    t += step;
  }
}

function flushChunks(view) {
  while (view.world.dirty.size > 0) view.refreshChunks(9999);
}

/** A level patch of grassy ground near (nearX, nearZ): centre, surface height and its size. */
function findFlatPatch(world, nearX, nearZ) {
  for (let radius = 0; radius < 16; radius += 1) {
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const x = nearX + dx;
        const z = nearZ + dz;
        let low = Infinity;
        let high = -Infinity;
        let ok = true;
        for (let ox = -2; ox <= 2 && ok; ox += 1) {
          for (let oz = -2; oz <= 2 && ok; oz += 1) {
            const y = world.groundBelow(x + ox, z + oz);
            if (y < 10) { ok = false; break; }
            if (world.get(x + ox, y, z + oz) !== 1) { ok = false; break; }
            if (world.get(x + ox, y + 1, z + oz) !== 0) { ok = false; break; }
            if (world.get(x + ox, y + 2, z + oz) !== 0) { ok = false; break; }
            low = Math.min(low, y);
            high = Math.max(high, y);
          }
        }
        if (!ok || high - low > 1) continue;
        // Keep the site out of a tree's shade so the shot is not a wall of trunk.
        let clear = true;
        for (let ox = -3; ox <= 3 && clear; ox += 1) {
          for (let oz = -3; oz <= 3 && clear; oz += 1) {
            for (let oy = 1; oy <= 4 && clear; oy += 1) {
              const id = world.get(x + ox, high + oy, z + oz);
              if (id === 4 || id === 5) clear = false;
            }
          }
        }
        if (clear) return { x, z, y: high + 1 };
      }
    }
  }
  return { x: nearX, z: nearZ, y: world.groundBelow(nearX, nearZ) + 1 };
}

function standAt(game, x, z, yaw, groundY = null) {
  const surface = groundY ?? game.world.groundBelow(Math.floor(x), Math.floor(z));
  const y = (surface > 0 ? surface + 1 : game.player.spawn.y) + PHYSICS.height / 2 + 0.02;
  game.player.placeAt(x, y, z, yaw);
  game.player.unstuck();
}

function mineBlock(game, x, y, z, wait = 0.24) {
  game.lookAtBlock(x, y, z);
  game.tryMine();
  if (wait > 0) simulate(game, new StageControls(), wait);
}

function placeCell(game, x, y, z, slot) {
  const placed = game.placeBlockAt(x, y, z, slot);
  if (placed) game.time += 0;
  return placed;
}

/** The sky shard nearest the island's rim that hangs over walkable turf. */
function shardOverTurf(game) {
  const world = game.world;
  let best = null;
  let bestDistance = -1;
  for (const [x, y, z] of world.shardBlocks) {
    if (y < 40) continue;
    const below = world.groundBelow(x, z);
    if (below < 25 || world.get(x, below, z) !== 1) continue;
    const distance = Math.hypot(x - 40, z - 40);
    if (distance > bestDistance) {
      bestDistance = distance;
      best = { x, y, z, below };
    }
  }
  if (best) return best;
  const first = world.shardBlocks[0];
  return { x: first[0], y: first[1], z: first[2], below: world.groundBelow(first[0], first[2]) };
}

/** Mine a little patch and raise a small stone cairn with a turf cap on it. */
function buildWorkSite(game) {
  const patch = findFlatPatch(game.world, 40, 45);
  const ground = patch.y - 1;
  standAt(game, patch.x + 0.5, patch.z + 3.3, 0);
  simulate(game, new StageControls(), 0.35);

  // Dig a three-wide trench two blocks deep, then stack the spoil into a cairn beside it.
  for (let dx = -1; dx <= 1; dx += 1) {
    mineBlock(game, patch.x + dx, ground, patch.z, 0.2);
    mineBlock(game, patch.x + dx, ground - 1, patch.z, 0.2);
  }
  placeCell(game, patch.x + 2, ground + 1, patch.z - 1, 1);
  placeCell(game, patch.x + 2, ground + 2, patch.z - 1, 1);
  placeCell(game, patch.x + 2, ground + 3, patch.z - 1, 2);
  placeCell(game, patch.x - 2, ground + 1, patch.z - 1, 0);
  placeCell(game, patch.x - 2, ground + 2, patch.z - 1, 3);

  game.time = 63;
  // Let the mining dust settle, then frame the trench and the cairn from a step back.
  simulate(game, new StageControls(), 1.4);
  standAt(game, patch.x + 1.2, patch.z + 4.6, 0.22);
  game.player.pitch = -0.28;
  game.hit = game.aim();
  flushChunks(game.view);
  game.view.clearParticles();
  game.hud.toast('Mind the drop', 'Every isle floats — the mist below takes a heart');
  game.hud.update(game.snapshot());
  return patch;
}

function stagePlay(game) {
  game.start();
  const patch = buildWorkSite(game);
  game.hud.update(game.snapshot());
  return patch;
}

function stageFlip(game) {
  game.start();
  const target = shardOverTurf(game);
  standAt(game, target.x + 0.5, target.z + 0.5, 0, target.below);
  simulate(game, new StageControls(), 0.5);
  window.__stage = { target, start: { ...game.player.pos } };
  game.flipGravity();
  const controls = new StageControls();
  let t = 0;
  const trace = [];
  while (!game.player.grounded && t < 6) {
    game.update(PHYSICS.fixedStep, controls);
    if (trace.length < 40) trace.push(Number(game.player.pos.y.toFixed(1)));
    t += PHYSICS.fixedStep;
  }
  window.__stage.trace = trace;
  window.__stage.end = { t: Number(t.toFixed(2)), pos: { ...game.player.pos }, grounded: game.player.grounded };
  mineBlock(game, target.x, target.y, target.z, 0.3);

  // Hang a little build off the ceiling to show that placing works upside down too.
  for (let dz = -1; dz <= 1; dz += 1) placeCell(game, target.x + 1, target.y - 1, target.z + dz, 0);
  placeCell(game, target.x + 1, target.y - 2, target.z, 1);

  // Face in under the mirrored island: its turf ceiling above, the hanging forest further in,
  // the rim and the open sky ahead.
  game.time = 84;
  const dx = target.x - 40;
  const dz = target.z - 40;
  game.player.yaw = Math.atan2(-dx, -dz) + 0.3;
  game.player.pitch = 0.12;
  game.hit = game.aim();
  simulate(game, new StageControls(), 0.12);
  flushChunks(game.view);
  game.view.clearParticles();
  game.hud.update(game.snapshot());
  game.hud.toast('On the underside of the sky island', 'Dig the glowing sky-shards out of the ceiling');
  return target;
}

function stageEnd(game) {
  game.start();
  game.shards = 8;
  game.hearts = 4;
  game.dug = 37;
  game.time = 164;
  game.titleAngle = 0.55;
  game.setMode('won');
  game.hud.update(game.snapshot());
}

/**
 * Stage the named scene. The world and rules are real; only the controls are scripted, and the
 * scene is left in a state main.js can render as-is.
 */
export function stageShot(name, game, view) {
  if (name === 'start') {
    game.newRun();
    view.buildAllChunks();
    game.hud.showScreen('title');
    game.titleAngle = 2.25;
    return;
  }
  if (name === 'flip') {
    stageFlip(game);
    return;
  }
  if (name === 'end') {
    stageEnd(game);
    return;
  }
  stagePlay(game);
}

export { SHARD };
