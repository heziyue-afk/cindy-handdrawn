// Keep a prepared official 0.1.158 runtime and its databases when installing the sidebar fix.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const base = __dirname;
const root = path.resolve(process.argv[2]);
const store = require('./update.cjs');
require('./recover-runtime.cjs').recover(root, base);
const active = store.json(path.join(root, 'active.json'), {});
const commit = 'd36917142b32eb1275d11982125f014371971431';
function atomic(file, bytes) {
  const tmp = file + '.' + crypto.randomUUID() + '.tmp';
  try { fs.writeFileSync(tmp, bytes, {flag: 'wx'}); fs.renameSync(tmp, file); }
  finally { fs.rmSync(tmp, {force: true}); }
}
if (active.version === '0.1.158' && active.commit === commit) {
  const runtime = path.join(store.repoOf(root, active), 'apps/desktop/.peach-native');
  const page = path.join(runtime, 'renderer/main_window');
  const launch = path.join(runtime, 'launch');
  const build = path.join(runtime, 'build');
  for (const dir of [page, path.join(page, 'assets'), launch, build]) {
    if (fs.realpathSync.native(dir).toLowerCase() !== path.resolve(dir).toLowerCase()) throw Error('Unexpected runtime path');
  }
  const bundle = path.join(base, 'renderer-158');
  // Copy immutable chunks first. An open window can finish loading its original chunks.
  for (const name of fs.readdirSync(path.join(bundle, 'assets'))) {
    const target = path.join(page,'assets',name);
    const bytes = fs.readFileSync(path.join(bundle,'assets',name));
    if (fs.existsSync(target) && fs.readFileSync(target).equals(bytes)) continue;
    atomic(target,bytes);
  }
  const entry = /<script type="module" crossorigin src="\.\/assets\/[^"]+"><\/script>/g;
  const index = path.join(page, 'index.html');
  const html = fs.readFileSync(index, 'utf8');
  const replacement = fs.readFileSync(path.join(bundle, 'index.html'), 'utf8').match(entry);
  if (html.match(entry)?.length !== 1 || replacement?.length !== 1) throw Error('Unexpected renderer entry');
  const preload = path.join(build,'preload.js');
  const tmp = preload + '.' + crypto.randomUUID() + '.tmp';
  try {
    fs.copyFileSync(preload,tmp);
    require('./flame-preload.cjs')(tmp);
    atomic(path.join(launch,'boot.cjs'),fs.readFileSync(path.join(base,'boot.cjs')));
    fs.renameSync(tmp,preload);
  } finally { fs.rmSync(tmp,{force:true}); }
  atomic(index,html.replace(entry,replacement[0]));
  atomic(path.join(launch,'handdrawn-sidebar-r5.ready'),'5\n');
}
