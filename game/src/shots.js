// Screenshot staging for ?shot=start|play|flip|end&seed=N. A scene always begins with a fresh run
// from the seed and then drives the real rules, so every screenshot is a state the game can reach:
// a worked patch of island, a perch on the underside of the sky island, or the win screen.
//
// The flip scene is the fiddly one. Standing under the mirrored island, the camera hangs only a
// block and a half below the turf, so a shot aimed at the horizon is mostly empty sky. The planner
// below searches the hanging ceiling for a vantage point that keeps a lodged sky-shard, a mirrored
// tree and a little freshly placed ledge inside one 74-degree frame at the same time: it projects
// all three into camera space with the same arithmetic the renderer uses and scores the result.
import { LEAVES, PHYSICS, SHARD, WOOD } from './config.js';

const TAU = Math.PI * 2;
const FOV = (74 * Math.PI) / 180;
const HALF_TAN = Math.tan(FOV / 2);
const CEILING_FLOOR = 42;

// ------------------------------------------------------------------ vectors

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const clamped = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function unit(v) {
  const length = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

// ------------------------------------------------------------------ camera space

/** The three axes the screen is measured along for an eye looking at a target, upright in the world. */
function aimFrame(eye, target) {
  const forward = unit(sub(target, eye));
  const right = unit(cross(forward, { x: 0, y: 1, z: 0 }));
  return { eye, forward, right, up: cross(right, forward) };
}

/**
 * A world point in normalised screen space: x and y run -1 to 1 across the frame, depth is how far
 * in front of the eye it sits, or null when it is behind the lens.
 */
function toScreen(frame, point, aspect) {
  const offset = sub(point, frame.eye);
  const depth = dot(offset, frame.forward);
  if (depth <= 0.06) return null;
  return {
    x: dot(offset, frame.right) / (depth * HALF_TAN * aspect),
    y: dot(offset, frame.up) / (depth * HALF_TAN),
    depth,
  };
}

/** The eight corners of a voxel cell. */
function cellCorners(x, y, z) {
  const corners = [];
  for (const dx of [-0.5, 0.5]) {
    for (const dy of [-0.5, 0.5]) {
      for (const dz of [-0.5, 0.5]) corners.push({ x: x + dx, y: y + dy, z: z + dz });
    }
  }
  return corners;
}

/** How a set of cells lands on screen: how much of it is framed, and the box it covers. */
function screenBox(frame, cells, aspect) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let inside = 0;
  let total = 0;
  for (const [x, y, z] of cells) {
    for (const corner of cellCorners(x + 0.5, y + 0.5, z + 0.5)) {
      const spot = toScreen(frame, corner, aspect);
      total += 1;
      if (!spot) continue;
      if (Math.abs(spot.x) <= 1 && Math.abs(spot.y) <= 1) inside += 1;
      minX = Math.min(minX, spot.x);
      maxX = Math.max(maxX, spot.x);
      minY = Math.min(minY, spot.y);
      maxY = Math.max(maxY, spot.y);
    }
  }
  const framed = (Math.min(1, maxX) - Math.max(-1, minX)) * (Math.min(1, maxY) - Math.max(-1, minY));
  return { minX, maxX, minY, maxY, inside, total, framed: Math.max(0, framed) };
}

// ------------------------------------------------------------------ the ceiling

/**
 * The lowest block of the mirrored island in a column, found by walking down its body from a few
 * blocks above `referenceY`. Null when that column has no ceiling there. Tree trunks that touch a
 * column make the walk run long, so callers compare the result with the reference height.
 */
function ceilingUnder(world, x, z, referenceY) {
  let y = referenceY + 3;
  if (!world.isSolid(x, y, z)) return null;
  while (y > CEILING_FLOOR && world.isSolid(x, y - 1, z)) y -= 1;
  return y;
}

/** True when a standing body fits under the ceiling at this column. */
function bodyRoom(world, x, z, ceilingY) {
  return !world.isSolid(x, ceilingY - 1, z) && !world.isSolid(x, ceilingY - 2, z);
}

/**
 * Every tree hanging from the sky island's underside: a run of at least three driftwood blocks whose
 * top is bedded in the ceiling, with a crown of isleleaf below it. Each entry names the trunk and the
 * leaf cells, so the planner can frame the whole tree rather than guess where it is.
 */
function hangingTrees(world) {
  const trees = [];
  for (let x = 6; x < world.sizeX - 6; x += 1) {
    for (let z = 6; z < world.sizeZ - 6; z += 1) {
      for (let y = CEILING_FLOOR + 2; y < 70; y += 1) {
        if (world.get(x, y, z) !== WOOD) continue;
        if (!world.isSolid(x, y + 1, z)) continue;
        let bottom = y;
        while (bottom > CEILING_FLOOR && world.get(x, bottom - 1, z) === WOOD) bottom -= 1;
        if (y - bottom + 1 < 3) continue;
        const leaves = [];
        for (let dy = 0; dy >= -5; dy -= 1) {
          for (let dx = -3; dx <= 3; dx += 1) {
            for (let dz = -3; dz <= 3; dz += 1) {
              if (world.get(x + dx, y + dy, z + dz) === LEAVES) leaves.push([x + dx, y + dy, z + dz]);
            }
          }
        }
        if (leaves.length < 6) continue;
        trees.push({ trunk: [x, y, z], top: y, bottom, leaves });
      }
    }
  }
  return trees;
}

/** Every trunk cell of a tree, top to bottom. */
function trunkCells(tree) {
  const cells = [];
  for (let y = tree.bottom; y <= tree.top; y += 1) cells.push([tree.trunk[0], y, tree.trunk[2]]);
  return cells;
}

/** The cells a tree occupies, trunk and crown, for framing checks. */
function treeCells(tree) {
  return tree.leaves.concat(trunkCells(tree));
}

/**
 * Search the hanging ceiling for a perch that frames one glowing shard, one hanging tree and the
 * ledge the staging will build. Candidates are scored on how much of the frame the tree covers and
 * how close the shard sits to the middle, and rejected unless all of the tree is inside the lens.
 */
function planCeilingShot(game) {
  const world = game.world;
  const aspect = window.innerWidth / window.innerHeight;
  const shards = world.shardBlocks.filter(
    ([x, y, z]) => y > CEILING_FLOOR && world.get(x, y, z) === SHARD && world.isSolid(x, y + 1, z),
  );
  const trees = hangingTrees(world);
  let best = null;

  for (const [sx, sy, sz] of shards) {
    const shardCentre = { x: sx + 0.5, y: sy + 0.62, z: sz + 0.5 };
    const nearby = trees
      .map((tree) => ({
        tree,
        gap: Math.hypot(tree.trunk[0] - sx, tree.trunk[2] - sz),
      }))
      .filter((entry) => entry.gap >= 3 && entry.gap <= 18)
      .sort((a, b) => a.gap - b.gap)
      .slice(0, 5);

    for (const { tree } of nearby) {
      const framedTree = treeCells(tree);
      for (let reach = 4; reach <= 9; reach += 1) {
        for (let step = 0; step < 24; step += 1) {
          const angle = (step / 24) * TAU;
          const x = Math.round(sx + Math.cos(angle) * reach);
          const z = Math.round(sz + Math.sin(angle) * reach);
          if (x < 4 || z < 4 || x > world.sizeX - 4 || z > world.sizeZ - 4) continue;
          const ceilingY = ceilingUnder(world, x, z, sy);
          if (ceilingY === null || Math.abs(ceilingY - sy) > 1) continue;
          if (!bodyRoom(world, x, z, ceilingY)) continue;

          const eye = { x: x + 0.5, y: ceilingY - 1.5, z: z + 0.5 };
          // Aim between the shard and the tree, biased to the shard so it stays near the middle.
          const target = {
            x: shardCentre.x + (tree.trunk[0] + 0.5 - shardCentre.x) * 0.22,
            y: shardCentre.y + (tree.top - sy) * 0.05,
            z: shardCentre.z + (tree.trunk[2] + 0.5 - shardCentre.z) * 0.22,
          };
          const frame = aimFrame(eye, target);
          const shardSpot = toScreen(frame, shardCentre, aspect);
          if (!shardSpot || shardSpot.depth < 2.6 || shardSpot.depth > 12) continue;
          if (Math.abs(shardSpot.x) > 0.5 || shardSpot.y > 0.55 || shardSpot.y < -0.42) continue;

          const treeBox = screenBox(frame, framedTree, aspect);
          if (treeBox.inside / treeBox.total < 0.82) continue;
          if (treeBox.minX < -0.99 || treeBox.maxX > 0.99) continue;
          if (treeBox.minY < -1.02 || treeBox.maxY > 1) continue;

          // The shard must sit against more ceiling, not against open sky: look just over its top
          // and require the island to be there within a short distance.
          const overShard = unit(sub({ x: shardCentre.x, y: shardCentre.y + 1.8, z: shardCentre.z }, eye));
          const backdrop = world.raycast(eye, overShard, 30);
          if (!backdrop || backdrop.distance > 26) continue;

          const score = treeBox.framed * 1.2 + (11 - shardSpot.depth) * 0.16
            - Math.abs(shardSpot.x) * 0.4 - Math.abs(shardSpot.y - 0.05) * 0.2;
          if (!best || score > best.score) {
            best = { score, shard: [sx, sy, sz], tree, framedTree, stand: { x, z, ceilingY }, eye, frame };
          }
        }
      }
    }
  }
  return best;
}

/**
 * Pick three cells for a hanging ledge: two blocks side by side against the ceiling and one under the
 * first, on whichever side of the view leaves them low in the frame and clear of the shard and tree.
 */
function planLedge(game, plan) {
  const world = game.world;
  const aspect = window.innerWidth / window.innerHeight;
  const shardSpot = toScreen(plan.frame, plan.shardCentre, aspect);
  const slots = [0, 1, 4]; // loam, palestone, sunstrand: three readable colours
  let best = null;

  // Walk a ring of ceiling columns around the player and keep the ledge that frames best: fully
  // inside the lens, low in the picture, small enough not to steal the shot, clear of the shard.
  for (let ring = 3; ring <= 6; ring += 1) {
    for (let step = 0; step < 32; step += 1) {
      const angle = (step / 32) * TAU;
      const bx = Math.round(plan.stand.x + Math.cos(angle) * ring);
      const bz = Math.round(plan.stand.z + Math.sin(angle) * ring);
      const ceilingY = ceilingUnder(world, bx, bz, plan.shard[1]);
      if (ceilingY === null) continue;
      const cells = [
        [bx, ceilingY - 1, bz],
        [bx + 1, ceilingY - 1, bz],
        [bx, ceilingY - 2, bz],
      ];
      let usable = true;
      for (const [cx, cy, cz] of cells) {
        if (!world.inside(cx, cy, cz) || world.get(cx, cy, cz) !== 0) usable = false;
        if (game.player.overlapsBlock(cx, cy, cz)) usable = false;
      }
      if (!usable) continue;
      if (!world.isSolid(cells[0][0], cells[0][1] + 1, cells[0][2])) continue;
      if (!world.isSolid(cells[1][0], cells[1][1] + 1, cells[1][2])) continue;

      const box = screenBox(plan.frame, cells, aspect);
      if (box.maxY > 0.32 || box.minY < -1.2) continue;
      const area = (box.maxX - box.minX) * (box.maxY - box.minY);
      if (area > 0.4) continue;
      const covered = box.inside / box.total;
      if (covered < 0.55) continue;
      const hidesShard = shardSpot && shardSpot.x > box.minX - 0.12 && shardSpot.x < box.maxX + 0.12
        && shardSpot.y > box.minY - 0.12 && shardSpot.y < box.maxY + 0.12;
      if (hidesShard) continue;
      const score = covered * 2 - Math.abs(area - 0.2) - Math.abs(box.minY + 0.6) * 0.15;
      if (!best || score > best.score) best = { score, cells, slots };
    }
  }
  return best ? { cells: best.cells, slots: best.slots } : null;
}

/** The scene the flip screenshot shows: a perch, a glowing shard, a hanging tree and a new ledge. */
function stageCeilingPerch(game) {
  game.start();
  const plan = planCeilingShot(game);
  if (!plan) return null;

  const player = game.player;
  player.pos = {
    x: plan.stand.x + 0.5,
    y: plan.stand.ceilingY - PHYSICS.height / 2 - 0.02,
    z: plan.stand.z + 0.5,
  };
  player.vel = { x: 0, y: 0, z: 0 };
  player.flipped = false;
  player.grounded = true;
  // The real rule flips gravity, chimes the HUD and shows the toast; the staging only keeps the
  // body from sliding back down before the frame is taken.
  game.flipGravity();
  player.grounded = true;
  player.vel.y = 0;

  const built = [];
  const ledge = planLedge(game, { ...plan, shardCentre: { x: plan.shard[0] + 0.5, y: plan.shard[1] + 0.62, z: plan.shard[2] + 0.5 } });
  if (ledge) {
    ledge.cells.forEach(([x, y, z], index) => {
      if (game.placeBlockAt(x, y, z, ledge.slots[index])) built.push([x, y, z]);
    });
  }

  const forward = plan.frame.forward;
  player.yaw = Math.atan2(-forward.x, -forward.z);
  player.pitch = Math.asin(clamped(forward.y, -0.99, 0.99));

  game.time = 96;
  settleChunks(game.view);
  game.view.clearParticles();
  game.hit = game.aim();
  game.hud.update(game.snapshot());
  game.hud.toast(
    'Upside-down footing',
    'Placed blocks hang from the turf — the shard is still in its socket',
  );

  window.__flipFrame = {
    shard: plan.shard,
    tree: { trunk: plan.tree.trunk, trunkCells: trunkCells(plan.tree), leaves: plan.tree.leaves },
    placed: built,
    stand: plan.stand,
    flipped: player.flipped,
    grounded: player.grounded,
    eye: player.eye(),
  };
  return plan;
}

// ------------------------------------------------------------------ ground scenes

/** A level patch of turf near a point: its centre column and the height of its surface. */
function pickGrassSite(world, nearX, nearZ) {
  for (let radius = 0; radius < 16; radius += 1) {
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const x = nearX + dx;
        const z = nearZ + dz;
        let low = Infinity;
        let high = -Infinity;
        let level = true;
        for (let ox = -2; ox <= 2 && level; ox += 1) {
          for (let oz = -2; oz <= 2 && level; oz += 1) {
            const y = world.groundBelow(x + ox, z + oz);
            if (y < 10 || world.get(x + ox, y, z + oz) !== 1) { level = false; break; }
            if (world.get(x + ox, y + 1, z + oz) !== 0 || world.get(x + ox, y + 2, z + oz) !== 0) {
              level = false;
              break;
            }
            low = Math.min(low, y);
            high = Math.max(high, y);
          }
        }
        if (!level || high - low > 1) continue;
        let open = true;
        for (let ox = -3; ox <= 3 && open; ox += 1) {
          for (let oz = -3; oz <= 3 && open; oz += 1) {
            for (let oy = 1; oy <= 4 && open; oy += 1) {
              const id = world.get(x + ox, high + oy, z + oz);
              if (id === WOOD || id === LEAVES) open = false;
            }
          }
        }
        if (open) return { x, z, y: high + 1 };
      }
    }
  }
  return { x: nearX, z: nearZ, y: world.groundBelow(nearX, nearZ) + 1 };
}

/** Stand a body on the ground at a point, with its feet on the surface. */
function standOnTurf(game, x, z, yaw) {
  const surface = game.world.groundBelow(Math.floor(x), Math.floor(z));
  const y = (surface > 0 ? surface + 1 : game.player.spawn.y) + PHYSICS.height / 2 + 0.02;
  game.player.placeAt(x, y, z, yaw);
  game.player.unstuck();
}

/** Stand-ins for the keyboard: what a player would hold, without a browser. */
class StageControls {
  constructor() {
    this.queue = new Set();
    this.look = { dx: 0, dy: 0 };
    this.forward = 0;
    this.strafe = 0;
    this.digHeld = false;
    this.placeHeld = false;
    this.jump = false;
  }

  press(code) { this.queue.add(code); }
  took(code) { return this.queue.delete(code); }
  takeLook() { const look = this.look; this.look = { dx: 0, dy: 0 }; return look; }
  move() { return { forward: this.forward, strafe: this.strafe }; }
}

/** Run the real rules for a stretch of seconds. */
function advance(game, seconds, controls = null) {
  const pad = controls ?? new StageControls();
  let elapsed = 0;
  while (elapsed < seconds && game.mode === 'play') {
    game.update(PHYSICS.fixedStep, pad);
    elapsed += PHYSICS.fixedStep;
  }
}

/** Rebuild every chunk a staged edit dirtied. */
function settleChunks(view) {
  let guard = 0;
  while (view.world.dirty.size > 0 && guard < 400) {
    view.refreshChunks(9999);
    guard += 1;
  }
}

/** Aim at a block and mine it, letting the burst of dust play out. */
function mineAimed(game, x, y, z) {
  game.lookAtBlock(x, y, z);
  game.tryMine();
  advance(game, 0.22);
}

/**
 * The play scene: a patch of turf with a two-deep trench cut into it and a small stone cairn
 * stacked from the spoil beside it, framed from a step back.
 */
function stageWorkSite(game) {
  game.start();
  const site = pickGrassSite(game.world, 40, 45);
  const ground = site.y - 1;
  standOnTurf(game, site.x + 0.5, site.z + 3.3, 0);
  advance(game, 0.35);

  for (let dx = -1; dx <= 1; dx += 1) {
    mineAimed(game, site.x + dx, ground, site.z);
    mineAimed(game, site.x + dx, ground - 1, site.z);
  }
  game.placeBlockAt(site.x + 2, ground + 1, site.z - 1, 1);
  game.placeBlockAt(site.x + 2, ground + 2, site.z - 1, 1);
  game.placeBlockAt(site.x + 2, ground + 3, site.z - 1, 2);
  game.placeBlockAt(site.x - 2, ground + 1, site.z - 1, 0);
  game.placeBlockAt(site.x - 2, ground + 2, site.z - 1, 3);

  game.time = 63;
  advance(game, 1.4);
  standOnTurf(game, site.x + 1.2, site.z + 4.6, 0.22);
  game.player.pitch = -0.28;
  game.hit = game.aim();
  settleChunks(game.view);
  game.view.clearParticles();
  game.hud.toast('Mind the drop', 'Every isle floats — the mist below takes a heart');
  game.hud.update(game.snapshot());
  return site;
}

/** The title scene: a fresh world seen from the wide orbit above the main island. */
function stageTitle(game, view) {
  game.newRun();
  view.buildAllChunks();
  game.hud.showScreen('title');
  game.titleAngle = 2.25;
}

/** The win scene: all eight shards gathered, with the score card up. */
function stageVictory(game) {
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
 * Stage the named scene. The world and the rules are real; only the controls are scripted, and the
 * scene is left in a state main.js can render as it stands.
 */
export function stageShot(name, game, view) {
  if (name === 'start') {
    stageTitle(game, view);
    return;
  }
  if (name === 'flip') {
    if (!stageCeilingPerch(game)) stageTitle(game, view);
    return;
  }
  if (name === 'end') {
    stageVictory(game);
    return;
  }
  stageWorkSite(game);
}
