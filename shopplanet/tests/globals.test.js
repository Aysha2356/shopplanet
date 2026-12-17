'use strict';
/**
 * The browser scripts share one global scope, so two top-level functions with
 * the same name silently overwrite each other (this once broke the 3D route).
 * This test fails if any top-level function name is declared twice.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const JS_DIR = path.join(__dirname, '..', 'public', 'js');

test('no top-level function name is declared in two script files', () => {
  const seen = new Map();
  const clashes = [];
  for (const file of fs.readdirSync(JS_DIR).filter((f) => f.endsWith('.js'))) {
    const source = fs.readFileSync(path.join(JS_DIR, file), 'utf8');
    for (const m of source.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm)) {
      if (seen.has(m[1]) && seen.get(m[1]) !== file)
        clashes.push(`${m[1]} (${seen.get(m[1])}, ${file})`);
      seen.set(m[1], file);
    }
  }
  assert.deepStrictEqual(clashes, []);
});
