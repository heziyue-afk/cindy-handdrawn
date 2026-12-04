const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { verifySidebarRenderer } = require('./verify-sidebar-renderer.cjs');

test('unreferenced fixed chunks cannot validate an old startup entry', t => {
  const page = fs.mkdtempSync(path.join(os.tmpdir(), 'handdrawn-asset-graph-'));
  t.after(() => fs.rmSync(page, { recursive: true, force: true }));
  const assets = path.join(page, 'assets');
  fs.mkdirSync(assets);
  fs.writeFileSync(path.join(page, 'index.html'), '<script type="module" crossorigin src="./assets/entry.js"></script>');
  const save = (name, body) => fs.writeFileSync(path.join(assets, name), body);
  save('entry.js', 'import("./App-old.js");');
  save('App-old.js', '/* data-peach-session-glider */');
  save('App-new.js', '/* data-peach-session-glider cold-arrival row-travel */');
  save('App.css', '--peach-session-ink: url(ink.svg);');
  assert.throws(() => verifySidebarRenderer(page), /Active renderer lacks/);
  save('entry.js', 'import("./App-new.js");');
  assert.throws(() => verifySidebarRenderer(page), /Active renderer lacks/);
  save('entry.js', 'const deps=["assets/App.css"]; import("./App-new.js");');
  assert.doesNotThrow(() => verifySidebarRenderer(page));
});
