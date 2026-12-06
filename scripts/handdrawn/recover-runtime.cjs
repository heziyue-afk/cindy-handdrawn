// Installer repair for releases prepared by an older updater. The primary DB and theme are untouched.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const store = require('./update.cjs');
const runtime = require('./update-runtime.cjs');

function recover(root, base, sharedProfile = undefined) {
  const file = path.join(root, 'active.json');
  const active = store.json(file);
  const resolvedShared =
    sharedProfile !== undefined
      ? sharedProfile
      : runtime.isIndependentProfile(root)
        ? null
        : path.join(process.env.APPDATA, 'Cindy');
  const compatible = pointer => {
    const repo = store.repoOf(root, pointer);
    if (store.json(path.join(repo, 'apps/desktop/.peach-native/launch/package.json'), {}).version !== pointer.version
        || !fs.existsSync(path.join(repo, 'apps/desktop/.peach-native/launch/boot.cjs'))) return false;
    if (resolvedShared) {
      try { runtime.checkShared(resolvedShared, repo); }
      catch (e) { if (e.code === 'SHARED_SCHEMA') return false; throw e; }
    }
    return runtime.nativeWorks(repo);
  };
  if (compatible(active)) return false;
  const seed = path.join(path.dirname(base), 'seed');
  const fallback = {version: store.json(path.join(seed, 'apps/desktop/package.json')).version,
    repo: path.relative(root, seed).split(path.sep).join('/')};
  for (const pointer of [fallback, store.json(path.join(root, 'previous.json'), null)]) {
    if (!pointer || pointer.repo === active.repo || !compatible(pointer)) continue;
    if (fs.existsSync(path.join(root, 'update.lock')) || store.json(file).repo !== active.repo)
      throw Error('Handdrawn update in progress; retry repair after it finishes.');
    fs.copyFileSync(file, path.join(root, 'active.before-repair-' + crypto.randomUUID() + '.json'), fs.constants.COPYFILE_EXCL);
    store.write(file, pointer);
    return true;
  }
  throw Error('No installed handdrawn runtime matches the primary schema and passes the SQLite startup probe; kept the original pointer.');
}
module.exports = {recover};

// Called from the running window on a restart click. A repair is a reason to keep that window open.
if (require.main === module) {
  try { process.exitCode = recover(path.resolve(process.argv[2]), __dirname) ? 2 : 0; }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
