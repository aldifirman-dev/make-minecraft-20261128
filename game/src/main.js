// Boot and the frame loop. Read the seed and the optional ?shot= scene from the URL, grow the
// world, build the view, HUD, sound and rules, wire the screens and buttons, then run a fixed-step
// simulation and draw the camera. A screenshot scene is staged once at boot and then held still
// while the loop re-renders it.
//
// Sound starts with the first gesture: the play callback opens the audio context and the ambient
// pad together, and the pad is faded out by the win/loss jingles or by the M mute key.

import { PHYSICS, WORLD } from './config.js';
import { World } from './world.js';
import { Player } from './player.js';
import { View } from './scene.js';
import { Hud } from './hud.js';
import { Sfx } from './audio.js';
import { Input } from './input.js';
import { Game } from './game.js';
import { stageShot } from './shots.js';

const query = new URLSearchParams(window.location.search);
const seedArg = Number.parseInt(query.get('seed') ?? '', 10);
const shotName = query.get('shot');
const seed = Number.isFinite(seedArg) && seedArg > 0 ? seedArg : WORLD.seed;

const canvas = document.getElementById('view');
const world = new World(seed);
const view = new View(canvas, world);
const player = new Player(world);
const hud = new Hud();
const sfx = new Sfx();
const controls = new Input(canvas);
const game = new Game({ world, player, view, hud, sfx, seed });

// ---------------------------------------------------------------- wiring

game.onEnterPlay = () => {
  sfx.ensure();
  sfx.startAmbientMusic();
  controls.requestLock();
};
game.onLeavePlay = () => controls.releaseLock();

sfx.onMuteChange = (muted) => {
  hud.toast(muted ? 'Sound off' : 'Sound on', 'M mutes the pad and the effects together');
};

controls.onLockChange = (locked) => {
  if (!shotName && !locked && game.mode === 'play') game.pause();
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
    if (!shotName) controls.requestLock();
  }
});

// ---------------------------------------------------------------- camera

function aimCamera(dt) {
  const camera = view.camera;
  const vista = game.mode === 'title' || game.mode === 'won' || game.mode === 'lost';
  if (!vista) {
    const eye = player.eye();
    const direction = player.forward();
    camera.up.set(0, 1, 0);
    camera.position.set(eye.x, eye.y, eye.z);
    camera.lookAt(eye.x + direction.x, eye.y + direction.y, eye.z + direction.z);
    return;
  }
  if (game.mode === 'title') game.titleAngle = (game.titleAngle ?? 2.25) + dt * 0.05;
  const angle = game.titleAngle ?? 2.25;
  camera.up.set(0, 1, 0);
  camera.position.set(40 + Math.cos(angle) * 70, 50, 40 + Math.sin(angle) * 70);
  camera.lookAt(40, 50, 40);
}

if (shotName) {
  game.onEnterPlay = null;
  game.onLeavePlay = null;
  sfx.silent = true;
  document.getElementById('flip-btn').classList.add('hidden');
  stageShot(shotName, game, view);
}

// ---------------------------------------------------------------- loop

let lastFrame = performance.now();
let carry = 0;
let staged = 0;

function publishDebug() {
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

function tick(now) {
  const dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;

  if (shotName) {
    view.showHighlight(game.mode === 'play' ? game.hit : null);
    aimCamera(1 / 60);
    view.render();
    publishDebug();
    staged += 1;
    if (staged >= 3) window.__shotReady = true;
    requestAnimationFrame(tick);
    return;
  }

  if (game.mode === 'play') {
    carry += dt;
    let steps = 0;
    while (carry >= PHYSICS.fixedStep && steps < 6) {
      game.update(PHYSICS.fixedStep, controls);
      carry -= PHYSICS.fixedStep;
      steps += 1;
      if (game.mode !== 'play') break;
    }
  } else {
    carry = 0;
  }
  controls.endFrame();

  view.refreshChunks(2);
  view.updateParticles(dt, player.flipped ? 1 : -1);
  view.showHighlight(game.mode === 'play' ? game.hit : null);
  aimCamera(dt);
  view.render();
  publishDebug();
  requestAnimationFrame(tick);
}

window.__game = game;
window.__sfx = sfx;
requestAnimationFrame(tick);
