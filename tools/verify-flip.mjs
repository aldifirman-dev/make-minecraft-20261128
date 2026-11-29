// Development check for the flip screenshot: open ?shot=flip in headless Chrome, then look at what
// the staged camera can actually see. The script projects the framed sky-shard, the hanging tree and
// the freshly placed blocks through the live camera's own matrix, measures how much of the frame
// they cover, and raycasts a grid of view directions through the voxel world to measure the share of
// open sky. It passes only when the shard, the tree and the ledge are all framed, the player is
// grounded upside down, and the frame is not mostly empty.
//
//   node tools/verify-flip.mjs [url]
//
// With no argument it opens game/index.html from this repository (file://, so the page needs no
// server); pass a URL to check a served copy instead. Two flags open the page's own modules from
// disk on this VM's locked-down Chromium build, which refuses plain local HTTP navigations.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

const CHROME = process.env.CHROME_BIN || '/opt/meta-chromium/chrome';
const POLICY = process.env.HATCH_WEBGL_POLICY
  || '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
const policyFlags = existsSync(POLICY)
  ? [`--hatch-webgl-allowed-domains-file=${POLICY}`,
    `--hatch-webgl-allowed-domains-sha256=${createHash('sha256').update(readFileSync(POLICY)).digest('hex')}`]
  : [];
const localPage = new URL('../game/index.html', import.meta.url);
const url = process.argv[2] || `${localPage.href}?shot=flip&seed=7`;
const port = 9900 + Math.floor(Math.random() * 80);
const profile = `/tmp/flipstone-verify-${process.pid}`;

const chrome = spawn(CHROME, [
  '--headless=new',
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--hide-scrollbars',
  '--mute-audio',
  '--enable-unsafe-swiftshader',
  '--use-angle=swiftshader',
  '--window-size=1280,720',
  '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests',
  '--allow-file-access-from-files',
  '--disable-web-security',
  ...policyFlags,
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  'about:blank',
], { stdio: 'ignore' });

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function debuggingPort() {
  for (let i = 0; i < 90; i += 1) {
    try {
      const reply = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (reply.ok) return reply.json();
    } catch {
      // Chrome is still starting.
    }
    await wait(150);
  }
  throw new Error('headless Chrome never opened its debugging port');
}

class Session {
  constructor(socket) {
    this.socket = socket;
    this.calls = 0;
    this.waiting = new Map();
    this.events = new Set();
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id === undefined) {
        for (const listener of this.events) listener(message);
        return;
      }
      const call = this.waiting.get(message.id);
      if (!call) return;
      this.waiting.delete(message.id);
      if (message.error) call.reject(new Error(`${message.error.message} (${call.method})`));
      else call.resolve(message.result);
    });
  }

  send(method, params = {}, sessionId = undefined) {
    const id = this.calls++;
    const body = { id, method, params };
    if (sessionId) body.sessionId = sessionId;
    this.socket.send(JSON.stringify(body));
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject, method });
      setTimeout(() => {
        if (this.waiting.delete(id)) reject(new Error(`timed out: ${method}`));
      }, 25000);
    });
  }

  on(listener) { this.events.add(listener); }
}

const PROBE = `(() => {
  const game = window.__game;
  const staged = window.__flipFrame;
  if (!game || !staged) return { error: 'the flip scene did not publish __flipFrame' };
  const camera = game.view.camera;
  camera.updateMatrixWorld(true);
  const m = camera.matrixWorld.elements;
  const right = { x: m[0], y: m[1], z: m[2] };
  const up = { x: m[4], y: m[5], z: m[6] };
  const forward = { x: -m[8], y: -m[9], z: -m[10] };
  const eye = { x: m[12], y: m[13], z: m[14] };
  const aspect = 1280 / 720;
  const halfTan = Math.tan((74 * Math.PI) / 360);
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

  const project = (x, y, z) => {
    const vx = x - eye.x;
    const vy = y - eye.y;
    const vz = z - eye.z;
    const depth = vx * forward.x + vy * forward.y + vz * forward.z;
    if (depth <= 0.06) return null;
    return {
      x: (vx * right.x + vy * right.y + vz * right.z) / (depth * halfTan * aspect),
      y: (vx * up.x + vy * up.y + vz * up.z) / (depth * halfTan),
      depth,
    };
  };

  const boxOf = (cells) => {
    let minX = 9, maxX = -9, minY = 9, maxY = -9, inside = 0, total = 0, centre = null;
    for (const [cx, cy, cz] of cells) {
      for (const ox of [-0.5, 0.5]) {
        for (const oy of [-0.5, 0.5]) {
          for (const oz of [-0.5, 0.5]) {
            const spot = project(cx + 0.5 + ox, cy + 0.5 + oy, cz + 0.5 + oz);
            total += 1;
            if (!spot) continue;
            if (Math.abs(spot.x) <= 1 && Math.abs(spot.y) <= 1) inside += 1;
            minX = Math.min(minX, spot.x); maxX = Math.max(maxX, spot.x);
            minY = Math.min(minY, spot.y); maxY = Math.max(maxY, spot.y);
          }
        }
      }
      centre = project(cx + 0.5, cy + 0.5, cz + 0.5);
    }
    const framed = (Math.min(1, maxX) - Math.max(-1, minX)) * (Math.min(1, maxY) - Math.max(-1, minY));
    return { inside, total, fractional: total ? inside / total : 0, minX, maxX, minY, maxY, framed: Math.max(0, framed), centre };
  };

  const shard = staged.shard;
  const treeCells = staged.tree.leaves.concat(staged.tree.trunkCells);
  const treeWood = staged.tree.trunkCells.filter(([x, y, z]) => game.world.get(x, y, z) === 4).length;
  const treeLeaves = staged.tree.leaves.filter(([x, y, z]) => game.world.get(x, y, z) === 5).length;
  const placed = staged.placed.filter(([x, y, z]) => game.world.get(x, y, z) !== 0);

  const shardBox = boxOf([shard]);
  const treeBox = boxOf(treeCells);
  const placedBox = boxOf(staged.placed);

  const unionMinX = Math.min(shardBox.minX, treeBox.minX, placedBox.minX);
  const unionMaxX = Math.max(shardBox.maxX, treeBox.maxX, placedBox.maxX);
  const unionMinY = Math.min(shardBox.minY, treeBox.minY, placedBox.minY);
  const unionMaxY = Math.max(shardBox.maxY, treeBox.maxY, placedBox.maxY);
  const coverage = (Math.min(1, unionMaxX) - Math.max(-1, unionMinX)) * (Math.min(1, unionMaxY) - Math.max(-1, unionMinY));

  let openSky = 0;
  let samples = 0;
  for (let row = 0; row < 9; row += 1) {
    for (let col = 0; col < 16; col += 1) {
      const nx = ((col + 0.5) / 16) * 2 - 1;
      const ny = ((row + 0.5) / 9) * 2 - 1;
      const dx = forward.x + right.x * nx * halfTan * aspect + up.x * ny * halfTan;
      const dy = forward.y + right.y * nx * halfTan * aspect + up.y * ny * halfTan;
      const dz = forward.z + right.z * nx * halfTan * aspect + up.z * ny * halfTan;
      const len = Math.hypot(dx, dy, dz);
      samples += 1;
      if (!game.world.raycast(eye, { x: dx / len, y: dy / len, z: dz / len }, 240)) openSky += 1;
    }
  }

  return {
    flipped: game.player.flipped,
    grounded: game.player.grounded,
    shardId: game.world.get(shard[0], shard[1], shard[2]),
    placedCount: placed.length,
    treeWood,
    treeLeaves,
    shardBox,
    treeBox,
    placedBox,
    coverage,
    openSky: openSky / samples,
    mode: game.mode,
  };
})()`;

function rounded(report) {
  const trim = (box) => ({
    inside: box.inside,
    total: box.total,
    fractional: Number(box.fractional.toFixed(3)),
    framed: Number(box.framed.toFixed(3)),
    x: [Number(box.minX.toFixed(2)), Number(box.maxX.toFixed(2))],
    y: [Number(box.minY.toFixed(2)), Number(box.maxY.toFixed(2))],
  });
  return {
    ...report,
    shardBox: trim(report.shardBox),
    treeBox: trim(report.treeBox),
    placedBox: trim(report.placedBox),
    coverage: Number(report.coverage.toFixed(3)),
    openSky: Number(report.openSky.toFixed(3)),
  };
}

(async () => {
  const info = await debuggingPort();
  const socket = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  const page = new Session(socket);
  const { targetId } = await page.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await page.send('Target.attachToTarget', { targetId, flatten: true });
  await page.send('Page.enable', {}, sessionId);
  await page.send('Runtime.enable', {}, sessionId);
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 720, deviceScaleFactor: 1, mobile: false,
  }, sessionId);

  await page.send('Page.navigate', { url }, sessionId);
  let ready = false;
  for (let i = 0; i < 120 && !ready; i += 1) {
    await wait(200);
    try {
      const check = await page.send('Runtime.evaluate', {
        expression: 'window.__shotReady === true',
        returnByValue: true,
      }, sessionId);
      ready = check.result?.value === true;
    } catch {
      // The page is still navigating.
    }
  }
  await wait(250);
  const probe = await page.send('Runtime.evaluate', {
    expression: PROBE,
    returnByValue: true,
    awaitPromise: false,
  }, sessionId);
  const report = probe.result?.value;

  socket.close();
  chrome.kill('SIGKILL');

  if (!ready) {
    console.error('FAIL  the scene never reported ready');
    process.exit(1);
  }
  if (!report || report.error) {
    console.error(`FAIL  ${report?.error ?? 'no report from the page'}`);
    process.exit(1);
  }

  const shown = rounded(report);
  console.log(JSON.stringify(shown, null, 2));

  const checks = [
    ['player is upside down', report.flipped === true],
    ['player is grounded on the ceiling', report.grounded === true],
    ['the framed shard is still lodged (id 8)', report.shardId === 8],
    ['the shard is entirely in frame', report.shardBox.fractional === 1],
    ['the hanging tree has a trunk and leaves', report.treeWood >= 3 && report.treeLeaves >= 6],
    ['the tree is at least 85% in frame', report.treeBox.fractional >= 0.85],
    ['two or more blocks were placed on the ceiling', report.placedCount >= 2],
    ['the placed ledge is entirely in frame', report.placedBox.fractional === 1],
    ['the subjects cover at least 12% of the frame', report.coverage >= 0.12],
    ['the frame is not mostly open sky', report.openSky <= 0.5],
  ];
  let failed = 0;
  for (const [label, ok] of checks) {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
    if (!ok) failed += 1;
  }
  console.log(failed === 0 ? 'flip frame: OK' : `flip frame: ${failed} check(s) failed`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((error) => {
  console.error('verify failed:', error.message);
  chrome.kill('SIGKILL');
  process.exit(1);
});
