'use strict';
/**
 * Tests for the pop-up safety gate (public/js/safety.js).
 * The browser scripts are plain globals, so we load them into a vm sandbox
 * exactly the way server/server.js does.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PUBLIC = path.join(__dirname, '..', 'public');
const ctx = vm.createContext({ window: {}, console: { log() {} } });
for (const file of ['js/data.js', 'js/navmesh.js', 'js/safety.js']) {
  vm.runInContext(fs.readFileSync(path.join(PUBLIC, file), 'utf8'), ctx, { filename: file });
}
const validate = (blockers) => {
  ctx.__blk = blockers;
  return vm.runInContext('validateBlockers(__blk)', ctx);
};

// A pop-up entry is [x1, y1, x2, y2, level, startDate, endDate, name]
const stall = (x1, y1, x2, y2) => [x1, y1, x2, y2, 0, '', '', 'Test stall'];

test('no blockers is valid', () => {
  assert.strictEqual(validate([]).ok, true);
});

test('a small stall in the main hall is accepted', () => {
  const result = validate([stall(500, 222, 540, 242)]);
  assert.strictEqual(result.ok, true, result.errors.join('; '));
});

test('a stall that overlaps a shop is refused', () => {
  const shop = vm.runInContext('STORES[0].r', ctx);
  const result = validate([stall(shop[0], shop[1], shop[0] + 30, shop[1] + 30)]);
  assert.strictEqual(result.ok, false);
  assert.ok(result.errors.some((e) => /overlaps/.test(e)));
});

test('a stall that is far too large is refused', () => {
  const result = validate([stall(300, 180, 520, 300)]);
  assert.strictEqual(result.ok, false);
  assert.ok(result.errors.some((e) => /too large/.test(e)));
});

test('more than 3 pop-ups on one level is refused', () => {
  const four = [0, 1, 2, 3].map((i) => stall(300 + i * 40, 215, 330 + i * 40, 235));
  const result = validate(four);
  assert.strictEqual(result.ok, false);
  assert.ok(result.errors.some((e) => /At most/.test(e)));
});
