// Development tool: opens a URL in headless Chrome through the DevTools protocol at 1280x720,
// collects console output and page errors, waits for window.__shotReady, and saves a JPEG.
// Usage: node tools/shot.mjs <url> <out.jpg> [timeoutSeconds]
// Not part of the game; the game folder never references this file.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const CHROME = process.env.CHROME_BIN || '/opt/meta-chromium/chrome';
// This VM's Chromium build refuses to start without a WebGL domain policy contract: the file and
// the SHA-256 of its bytes, both passed on the command line. Override the path if the payload moves.
const POLICY = process.env.HATCH_WEBGL_POLICY
  || '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
const policyFlags = existsSync(POLICY)
  ? [`--hatch-webgl-allowed-domains-file=${POLICY}`,
    `--hatch-webgl-allowed-domains-sha256=${createHash('sha256').update(readFileSync(POLICY)).digest('hex')}`]
  : [];
// Set CHROME_BIN to a Chrome/Chromium build that can start on this machine.
const [url, out, timeoutArg] = process.argv.slice(2);
if (!url || !out) {
  console.error('usage: node tools/shot.mjs <url> <out.jpg> [timeoutSeconds]');
  process.exit(2);
}
const timeout = Number(timeoutArg || 25) * 1000;
const port = 9400 + Math.floor(Math.random() * 500);
const profile = `/tmp/flipstone-chrome-${process.pid}`;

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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function version() {
  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return res.json();
    } catch { /* not up yet */ }
    await sleep(150);
  }
  throw new Error('chrome did not expose its debugging port');
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.next = 0;
    this.pending = new Map();
    this.listeners = new Set();
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id !== undefined) {
        const job = this.pending.get(message.id);
        if (!job) return;
        this.pending.delete(message.id);
        if (message.error) job.reject(new Error(`${message.error.message} (${job.method})`));
        else job.resolve(message.result);
      } else {
        for (const listener of this.listeners) listener(message);
      }
    });
  }

  send(method, params = {}, sessionId = undefined) {
    const id = this.next++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`timeout: ${method}`));
      }, 20000);
    });
  }
  on(listener) { this.listeners.add(listener); }
}

function textOf(remoteObject) {
  if (!remoteObject) return '';
  if (remoteObject.value !== undefined) return String(remoteObject.value);
  if (remoteObject.description) return remoteObject.description;
  return remoteObject.type || '';
}

(async () => {
  const info = await version();
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  const cdp = new Cdp(ws);
  const logs = [];
  cdp.on((message) => {
    if (message.method === 'Runtime.consoleAPICalled') {
      const args = message.params.args.map(textOf).join(' ');
      logs.push(`[${message.params.type}] ${args}`);
    } else if (message.method === 'Runtime.exceptionThrown') {
      const detail = message.params.exceptionDetails;
      logs.push(`[error] ${detail.text} ${detail.exception?.description ?? ''}`);
    } else if (message.method === 'Log.entryAdded') {
      logs.push(`[log:${message.params.entry.level}] ${message.params.entry.text}`);
    }
  });

  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Log.enable', {}, sessionId);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 720, deviceScaleFactor: 1, mobile: false,
  }, sessionId);

  const loaded = new Promise((resolve) => {
    const listener = (message) => {
      if (message.sessionId === sessionId && message.method === 'Page.loadEventFired') {
        cdp.listeners.delete(listener);
        resolve();
      }
    };
    cdp.on(listener);
  });
  await cdp.send('Page.navigate', { url }, sessionId);
  await Promise.race([loaded, sleep(15000)]);

  let ready = false;
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      const result = await cdp.send('Runtime.evaluate', {
        expression: 'window.__shotReady === true',
        returnByValue: true,
      }, sessionId);
      if (result.result?.value === true) { ready = true; break; }
    } catch { /* page may be navigating */ }
    await sleep(200);
  }
  await sleep(350);

  const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 }, sessionId);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.from(shot.data, 'base64'));

  const state = await cdp.send('Runtime.evaluate', {
    expression: 'JSON.stringify({ debug: window.__debug ?? null, stage: window.__stage ?? null })',
    returnByValue: true,
  }, sessionId).catch(() => ({ result: { value: 'null' } }));

  console.log(`ready=${ready} bytes=${Buffer.from(shot.data, 'base64').length} state=${state.result?.value}`);
  if (logs.length) console.log(logs.slice(-40).join('\n'));
  ws.close();
  chrome.kill('SIGKILL');
  process.exit(ready ? 0 : 1);
})().catch((error) => {
  console.error('shot failed:', error.message);
  chrome.kill('SIGKILL');
  process.exit(1);
});
