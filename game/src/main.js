// Boot and the frame loop: read the seed and ?shot= scene from the URL, build the world, view, HUD,
// sound and rules, wire the buttons, then run a fixed-step simulation and render the camera each
// frame. In a screenshot scene the simulation is scripted once, then the frame is held still.
import { PHYSICS, WORLD } from './config.js';
import { World } from './world.js';
import { Player } from './player.js';
import { View } from './scene.js';
import { Hud } from './hud.js';
import { Sfx } from './audio.js';
import { Input } from './input.js';
import { Game } from './game.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') ?? '', 10);
const shot = params.get('shot');
const useSeed = Number.isFinite(seed) && seed > 0 ? seed : WORLD.seed;

const canvas = document.getElementById('view');
const world = new World(useSeed);
const view = new View(canvas, world);
const player = new Player(world);
const hud = new Hud();
const sfx = new Sfx();
const input = new Input(canvas);
const game = new Game({ world, player, view, hud, sfx, seed: useSeed });

game.onEnterPlay = () => {
  sfx.ensure();
  input.requestLock();
};
game.onLeavePlay = () => input.releaseLock();

input.onLockChange = (locked) => {
  if (!shot && !locked && game.mode === 'play') game.pause();
};

document.getElementById('title-screen').addEventListener('click', () => {
  if (game.mode === 'title') game.start();
});
document.getElementById('resume-btn').addEventListener('click', () => game.start());
document.getElementById('pause-restart').addEventListener('click', () => game.restart());
document.getElementById('win-restart').addEventListener('click', () => game.restart());
document.getElementById('lose-restart').addEventListener('click', () => game.restart());
document.getElementById('flip-btn').addEventListener('click', () => {
  if (game.mode === 'paused') game.start();
  if (game.mode === 'play') {
    game.flipGravity();
    if (!shot) input.requestLock();
  }
});

function updateCamera(dt) {
  const camera = view.camera;
  const vista = game.mode === 'title' || game.mode === 'won' || game.mode === 'lost';
  if (vista) {
    if (game.mode === 'title') game.titleAngle = (game.titleAngle ?? 2.25) + dt * 0.05;
    const angle = game.titleAngle ?? 2.25;
    camera.up.set(0, 1, 0);
    camera.position.set(40 + Math.cos(angle) * 70, 50, 40 + Math.sin(angle) * 70);
    camera.lookAt(40, 50, 40);
  } else {
    const eye = player.eye();
    const direction = player.forward();
    camera.up.set(0, 1, 0);
    camera.position.set(eye.x, eye.y, eye.z);
    camera.lookAt(eye.x + direction.x, eye.y + direction.y, eye.z + direction.z);
  }
}

if (shot) {
  game.onEnterPlay = null;
  game.onLeavePlay = null;
  document.getElementById('flip-btn').classList.add('hidden');
  stageShot(shot, game, view);
}

let last = performance.now();
let accumulator = 0;
let frames = 0;

function debugSnapshot() {
  window.__debug = {
    mode: game.mode,
    x: Number(player.pos.x.toFixed(2)),
    y: Number(player.pos.y.toFixed(2)),
    z: Number(player.pos.z.toFixed(2)),
    yaw: Number(player.yaw.toFixed(2)),
    pitch: Number(player.pitch.toFixed(2)),
    flipped: player.flipped,
    grounded: player.grounded,
    shards: game.shards,
    time: Number(game.time.toFixed(1)),
    dirty: world.dirty.size,
    chunks: view.chunks.size,
  };
}

function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;

  if (shot) {
    view.showHighlight(game.mode === 'play' ? game.hit : null);
    updateCamera(1 / 60);
    view.render();
    debugSnapshot();
    frames += 1;
    if (frames >= 3) window.__shotReady = true;
    requestAnimationFrame(frame);
    return;
  }

  if (game.mode === 'play') {
    accumulator += dt;
    let steps = 0;
    while (accumulator >= PHYSICS.fixedStep && steps < 6) {
      game.update(PHYSICS.fixedStep, input);
      accumulator -= PHYSICS.fixedStep;
      steps += 1;
      if (game.mode !== 'play') break;
    }
  } else {
    accumulator = 0;
  }
  input.endFrame();

  view.refreshChunks(2);
  view.updateParticles(dt, player.flipped ? 1 : -1);
  view.showHighlight(game.mode === 'play' ? game.hit : null);
  updateCamera(dt);
  view.render();
  debugSnapshot();
  requestAnimationFrame(frame);
}

window.__game = game;
requestAnimationFrame(frame);
