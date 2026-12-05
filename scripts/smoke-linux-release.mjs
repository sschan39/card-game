import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const release = path.resolve(process.argv[2] ?? '.');
const manifest = JSON.parse(await readFile(path.join(release, 'release.json'), 'utf8'));
if (manifest.format !== 1 || manifest.node !== process.versions.node
  || manifest.platform !== process.platform || manifest.architecture !== process.arch) {
  throw new Error('The release requires the Linux architecture and Node version in release.json.');
}

const portFinder = createServer();
portFinder.listen(0, '127.0.0.1');
await once(portFinder, 'listening');
const { port } = portFinder.address();
await new Promise((resolve, reject) => portFinder.close(error => error ? reject(error) : resolve()));

const scratch = await mkdtemp(path.join(tmpdir(), 'card-game-release-smoke-'));
const origin = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath, ['apps/server/dist/index.js'], {
  cwd: release,
  // Supply only disposable smoke settings, independent of the operator's environment.
  env: {
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: String(port),
    ALLOWED_ORIGINS: origin,
    DATABASE_PATH: path.join(scratch, 'game.sqlite'),
    DELTA_LOG_PATH: path.join(scratch, 'deltas.jsonl'),
    ADMIN_AUDIT_PATH: path.join(scratch, 'audit.jsonl'),
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const finished = new Promise(resolve => {
  server.once('exit', resolve);
  server.once('error', error => { console.error(error.message); resolve(); });
});
let log = '';
for (const stream of [server.stdout, server.stderr]) {
  stream.on('data', chunk => { log = (log + chunk.toString()).slice(-8_000); });
}

async function get(url) {
  const response = await fetch(url, { headers: { Origin: origin }, signal: AbortSignal.timeout(3_000) });
  if (!response.ok) throw new Error(url + ' returned HTTP ' + response.status);
  return response;
}

try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (server.exitCode !== null) throw new Error('Release server exited during startup.');
    ready = await get(origin + '/readyz').then(response => response.json())
      .then(body => body.status === 'ready', () => false);
    if (ready) break;
    await delay(250);
  }
  if (!ready) throw new Error('Release server did not become ready.');

  const catalog = await get(origin + '/api/cards?limit=1').then(response => response.json());
  if (catalog.cards?.length !== 1) throw new Error('The release did not load the card catalog.');
  for (const page of ['/home', '/play', '/deck-builder/']) {
    const url = new URL(page, origin);
    const html = await get(url).then(response => response.text());
    const assets = [...html.matchAll(/(?:src|href)=["']([^"']+\.(js|css))["']/g)];
    for (const [extension, type] of [['js', /javascript/i], ['css', /text\/css/i]]) {
      const asset = assets.find(match => match[2] === extension)?.[1];
      if (!asset) throw new Error(page + ' does not reference its ' + extension + ' bundle.');
      const assetUrl = new URL(asset, url);
      if (assetUrl.origin !== origin) throw new Error(page + ' references an external bundle.');
      const response = await get(assetUrl);
      if (!type.test(response.headers.get('content-type') ?? '')) {
        throw new Error(assetUrl + ' has an unexpected content type.');
      }
      await response.arrayBuffer();
    }
  }

  const registered = await fetch(origin + '/api/browser/register', {
    method: 'POST',
    headers: {
      Origin: origin, 'Content-Type': 'application/json', 'X-Card-Game-Client': 'browser-v1',
    },
    body: JSON.stringify({ protocolVersion: 1, username: 'release-smoke', password: randomBytes(24).toString('hex') }),
    signal: AbortSignal.timeout(5_000),
  });
  if (registered.status !== 201) throw new Error('Browser registration returned HTTP ' + registered.status);
  const cookie = registered.headers.getSetCookie()[0]?.split(';', 1)[0];
  if (!cookie) throw new Error('Registration did not issue a browser session cookie.');
  const deckResponse = await fetch(origin + '/api/decks', {
    headers: { Origin: origin, Cookie: cookie },
    signal: AbortSignal.timeout(3_000),
  });
  if (!deckResponse.ok || (await deckResponse.json()).decks?.length !== 2) {
    throw new Error('The signed-in release player did not receive both starter decks.');
  }

  const socket = new WebSocket(origin.replace('http:', 'ws:') + '/socket.io/?EIO=4&transport=websocket');
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WebSocket upgrade timed out.')), 5_000);
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('WebSocket upgrade failed.'));
      }, { once: true });
      socket.addEventListener('message', ({ data }) => {
        clearTimeout(timer);
        if (typeof data === 'string' && data.startsWith('0{')) resolve();
        else reject(new Error('Socket.IO did not send its opening frame.'));
      }, { once: true });
    });
  } finally {
    socket.close();
  }
  console.log('Release smoke passed for readiness, catalog, HTML assets, starter-deck access and WebSocket.');
} catch (error) {
  if (log) console.error(log);
  throw error;
} finally {
  server.kill('SIGTERM');
  const timeout = setTimeout(() => server.kill('SIGKILL'), 3_000);
  await finished;
  clearTimeout(timeout);
  await rm(scratch, { recursive: true, force: true });
}
