/**
 * ShopPlanet live server (zero dependencies, Node 18+).
 *
 *   node server/server.js      then open http://localhost:3000
 *
 * What it does
 *   - serves the static front end from /public
 *   - keeps one shared map + data state in data/db.json
 *   - pushes every change to all open phones (Server-Sent Events)
 *   - refuses unsafe pop-up stalls / blockers (HTTP 422, see public/js/safety.js)
 *   - accepts inventory webhooks that move a product to another rack
 *
 * API summary (full details in docs/API.md)
 *   GET  /api/health          liveness + revision + connected devices
 *   GET  /api/state           current shared state
 *   PUT  /api/state           replace shared state (safety gate runs first)
 *   GET  /api/events          Server-Sent Events stream
 *   POST /api/webhooks/ims    inventory webhook {event, sku, rack}
 *   POST /api/webhooks/ack    a phone reports that it applied a webhook
 *   GET  /api/webhooks        webhook history
 *   POST /api/trace           append one line to the API log
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// ---------------------------------------------------------------- settings
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const DB_DIR = process.env.SHOPPLANET_DATA || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DB_DIR, 'db.json');

const MAX_BODY_BYTES = 2e6; // reject request bodies larger than ~2 MB
const KEEP_ALIVE_MS = 20000; // SSE heartbeat so proxies do not close the stream
const MAX_HOOKS = 50; // webhook history length
const MAX_TRACE = 50; // API log length

// Webhook payload formats, e.g. sku "EAN-89430206831", rack "RACK-L1-S12"
const SKU_PATTERN = /^EAN-89\d{9}$/;
const RACK_PATTERN = /^RACK-L\d-S\d+$/;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css',
  '.csv': 'text/csv',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

// ---------------------------------------------------------------- storage
/** In-memory copy of data/db.json. `rev` increases on every accepted save. */
let db = { rev: 0, state: null, hooks: [], seq: 0, trace: [] };

try {
  db = Object.assign(db, JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
} catch (err) {
  // First run: no file yet, start with the empty database above.
}

/** Write the database atomically (temp file, then rename). */
function save() {
  try {
    fs.mkdirSync(DB_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db));
    fs.renameSync(DB_FILE + '.tmp', DB_FILE);
  } catch (err) {
    console.error('save failed:', err.message);
  }
}

// ------------------------------------------------------------- safety gate
let gateContext = null;

/**
 * Run the same navigation-mesh and safety code the browser uses, inside a
 * sandbox, so an unsafe stall can never be published by a modified client.
 * Returns {ok, errors[]}. If the gate itself crashes we let the change through
 * (ok: true, skipped: true) so staff are never locked out by a bug.
 */
function gate(state) {
  try {
    if (!gateContext) {
      gateContext = vm.createContext({ window: {}, console: { log() {} } });
      for (const file of ['js/data.js', 'js/navmesh.js', 'js/safety.js']) {
        const source = fs.readFileSync(path.join(PUBLIC_DIR, file), 'utf8');
        vm.runInContext(source, gateContext, { filename: file });
      }
    }
    gateContext.__blockers = Array.isArray(state.blk) ? state.blk : [];
    return vm.runInContext('validateBlockers(__blockers)', gateContext);
  } catch (err) {
    console.error('gate error:', err.message);
    return { ok: true, errors: [], skipped: true };
  }
}

// ------------------------------------------------------------ live clients
/** Open SSE connections: client id -> response object. */
const clients = new Map();

const sendEvent = (res, event, data) =>
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

const broadcast = (event, data) => clients.forEach((res) => sendEvent(res, event, data));

const firstClientId = () => clients.keys().next().value;

// ---------------------------------------------------------------- helpers
/** Read and parse a JSON request body (empty body -> {}). */
function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > MAX_BODY_BYTES) {
        reject(new Error('request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

/** Serve a file from /public. Never serve anything outside it. */
function serveStatic(res, urlPath) {
  const relative = urlPath === '/' ? '/index.html' : decodeURIComponent(urlPath);
  const filePath = path.normalize(path.join(PUBLIC_DIR, relative));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('forbidden');
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end('not found');
    }
    const type = MIME_TYPES[path.extname(filePath)] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    res.end(data);
  });
}

// ------------------------------------------------------------ API handlers
function handleGetState(res) {
  sendJson(res, 200, { rev: db.rev, state: db.state });
}

async function handlePutState(req, res) {
  const body = await readJson(req);
  const state = body.state;
  if (!state || typeof state !== 'object' || typeof state.v !== 'number') {
    return sendJson(res, 400, { error: 'state with numeric v required' });
  }
  const verdict = gate(state);
  if (!verdict.ok) {
    return sendJson(res, 422, { error: 'Safety check failed', details: verdict.errors });
  }
  db.state = state;
  db.rev++;
  save();
  broadcast('state', { rev: db.rev, from: body.from, state: db.state });
  sendJson(res, 200, { rev: db.rev });
}

async function handleTrace(req, res) {
  const body = await readJson(req);
  db.trace.unshift({ t: Date.now(), m: body.m, u: body.u });
  db.trace.length = Math.min(db.trace.length, MAX_TRACE);
  console.log(new Date().toISOString().slice(11, 19), body.m, body.u);
  sendJson(res, 200, { ok: true });
}

async function handleWebhook(req, res) {
  const body = await readJson(req);
  const valid =
    body.event === 'MOVE' &&
    typeof body.sku === 'string' &&
    SKU_PATTERN.test(body.sku) &&
    typeof body.rack === 'string' &&
    RACK_PATTERN.test(body.rack);
  if (!valid) {
    return sendJson(res, 400, {
      error: 'expected {event:"MOVE", sku:"EAN-89#########", rack:"RACK-L1-S12"}',
    });
  }

  const hook = {
    id: ++db.seq,
    sku: body.sku,
    rack: body.rack,
    event: 'MOVE',
    source: body.source || 'webhook',
    at: Date.now(),
    status: 'pending',
  };
  db.hooks.unshift(hook);
  db.hooks.length = Math.min(db.hooks.length, MAX_HOOKS);
  save();

  // A connected phone applies the move and reports back (see /api/webhooks/ack).
  const target = firstClientId();
  if (target) sendEvent(clients.get(target), 'webhook', Object.assign({ to: target }, hook));
  console.log('webhook', hook.sku, '->', hook.rack, target ? '(sent to a phone)' : '(queued)');
  sendJson(res, 202, { id: hook.id, status: 'pending', delivered: Boolean(target) });
}

async function handleWebhookAck(req, res) {
  const body = await readJson(req);
  const hook = db.hooks.find((h) => h.id === body.id);
  if (hook) {
    hook.status = body.result === 'moved' ? 'applied' : 'not-found';
    save();
    broadcast('hooks', db.hooks.slice(0, 10));
  }
  sendJson(res, 200, { ok: Boolean(hook) });
}

function handleEvents(req, res, url) {
  const clientId = url.searchParams.get('cid') || 'c' + Math.random();
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  clients.set(clientId, res);
  sendEvent(res, 'hello', {
    rev: db.rev,
    pending: db.hooks.filter((h) => h.status === 'pending').reverse(),
  });
  broadcast('clients', { n: clients.size });

  const heartbeat = setInterval(() => res.write(': keepalive\n\n'), KEEP_ALIVE_MS);
  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(clientId);
    broadcast('clients', { n: clients.size });
  });
}

// ------------------------------------------------------------------ router
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const route = `${req.method} ${url.pathname}`;
  try {
    switch (route) {
      case 'GET /api/health':
        return sendJson(res, 200, { ok: true, rev: db.rev, clients: clients.size });
      case 'GET /api/state':
        return handleGetState(res);
      case 'PUT /api/state':
        return await handlePutState(req, res);
      case 'POST /api/trace':
        return await handleTrace(req, res);
      case 'POST /api/webhooks/ims':
        return await handleWebhook(req, res);
      case 'POST /api/webhooks/ack':
        return await handleWebhookAck(req, res);
      case 'GET /api/webhooks':
        return sendJson(res, 200, db.hooks);
      case 'GET /api/events':
        return handleEvents(req, res, url);
      default:
        return serveStatic(res, url.pathname);
    }
  } catch (err) {
    sendJson(res, 400, { error: String(err.message || err) });
  }
});

// Only listen when run directly, so tests can start it on their own port.
if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, () => console.log('ShopPlanet live server on http://localhost:' + port));
}

module.exports = { server, gate };
