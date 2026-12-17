'use strict';
/** API tests: start the server on a random port with a throw-away data folder. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.SHOPPLANET_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'shopplanet-'));
const { server } = require('../server/server.js');

let base;
test.before(async () => {
  await new Promise((resolve) => server.listen(0, resolve));
  base = 'http://127.0.0.1:' + server.address().port;
});
test.after(() => server.close());

const call = (method, url, body) =>
  fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

test('health endpoint answers', async () => {
  const res = await call('GET', '/api/health');
  assert.strictEqual(res.status, 200);
  assert.strictEqual((await res.json()).ok, true);
});

test('PUT /api/state rejects a body without a numeric version', async () => {
  const res = await call('PUT', '/api/state', { state: { v: 'x' } });
  assert.strictEqual(res.status, 400);
});

test('PUT /api/state saves a valid state and GET returns it', async () => {
  const state = { v: 2, ovr: {}, blk: [], log: [] };
  assert.strictEqual((await call('PUT', '/api/state', { from: 't', state })).status, 200);
  const got = await (await call('GET', '/api/state')).json();
  assert.strictEqual(got.state.v, 2);
});

test('PUT /api/state refuses an unsafe stall with 422', async () => {
  const blk = [[300, 180, 520, 300, 0, '', '', 'Too big']];
  const res = await call('PUT', '/api/state', { state: { v: 3, ovr: {}, blk, log: [] } });
  assert.strictEqual(res.status, 422);
  assert.ok((await res.json()).details.length > 0);
});

test('webhook rejects a bad payload and accepts a good one', async () => {
  assert.strictEqual((await call('POST', '/api/webhooks/ims', { event: 'MOVE' })).status, 400);
  const good = { event: 'MOVE', sku: 'EAN-89430206831', rack: 'RACK-L1-S1' };
  assert.strictEqual((await call('POST', '/api/webhooks/ims', good)).status, 202);
});

test('static files are served and path traversal is blocked', async () => {
  assert.strictEqual((await call('GET', '/')).status, 200);
  assert.strictEqual((await call('GET', '/nope.html')).status, 404);
  const raw = await new Promise((resolve) => {
    require('http').get(base + '/..%2fserver%2fserver.js', (r) => resolve(r.statusCode));
  });
  assert.ok(raw === 403 || raw === 404);
});
