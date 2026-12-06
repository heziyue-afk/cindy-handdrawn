// The updater runs outside Electron. All mutating operations target an unpublished candidate.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const sqlite = 'node_modules/better-sqlite3';
const binding = sqlite + '/build/Release/better_sqlite3.node';
const electron = 'node_modules/electron';

function atomicBytes(file, bytes) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const temp = file + '.' + crypto.randomUUID() + '.part';
  try {
    fs.writeFileSync(temp, bytes, {flag: 'wx'});
    fs.renameSync(temp, file); // Never truncate a file that may have links in another release.
  } finally { fs.rmSync(temp, {force: true}); }
}

function installDeps(node, pm, root, candidate, env, run) {
  const store = path.join(root, 'dependency-store-v2');
  run(node, [pm, 'install', '--frozen-lockfile', '--prod=false', '--store-dir', store,
    '--package-import-method=copy', '--config.enable-global-virtual-store=false'], candidate, env);
}

function nativeWorks(repo) {
  const result = cp.spawnSync(path.join(repo, electron, 'dist/electron.exe'), ['-e',
    "const DB=require(process.argv[1]);const d=new DB(':memory:');try{if(d.prepare('select 1 as n').get().n!==1)process.exitCode=1;}finally{d.close()}",
    path.join(repo, sqlite)], {env: {...process.env, ELECTRON_RUN_AS_NODE: '1'}, cwd: repo,
      windowsHide: true, encoding: 'utf8', timeout: 20000});
  return result.status === 0;
}

function prepareNative(node, repo, candidate, env, run) {
  const version = (base, pkg) => read(path.join(base, pkg, 'package.json')).version;
  const target = version(candidate, electron);
  if (!fs.existsSync(path.join(candidate, electron, 'dist/electron.exe')) &&
      fs.existsSync(path.join(repo, electron, 'dist/electron.exe')) &&
      version(repo, electron) === target) {
    copyTreeWithLinks(path.join(repo, electron, 'dist'), path.join(candidate, electron, 'dist'));
    const pathTxt = path.join(repo, electron, 'path.txt');
    if (fs.existsSync(pathTxt)) atomicBytes(path.join(candidate, electron, 'path.txt'), fs.readFileSync(pathTxt));
  }
  if (nativeWorks(candidate)) return;
  if (version(repo, electron) === target && version(repo, sqlite) === version(candidate, sqlite)
      && nativeWorks(repo)) {
    atomicBytes(path.join(candidate, binding), fs.readFileSync(path.join(repo, binding)));
  } else {
    // The package install builds for Node. Rebuild only the candidate for its pinned Electron.
    // This package exports only its entry point, not package.json. pnpm may hoist it.
    const manifest = [path.join(candidate, 'apps/desktop'), candidate]
      .map(dir => path.join(dir, 'node_modules/@electron/rebuild/package.json')).find(f => fs.existsSync(f));
    if (!manifest) throw Error('Missing pinned @electron/rebuild dependency');
    const cli = read(manifest).bin['electron-rebuild'];
    run(node, [path.resolve(path.dirname(manifest), cli), '--force', '--only', 'better-sqlite3',
      '--version', target, '--module-dir', candidate], candidate, env);
  }
  if (!nativeWorks(candidate)) throw Error('SQLite failed its in-memory check under the candidate Electron runtime');
}

const rgDir = 'apps/ripgrep-bin/win32-x64';
const rgPin = '15.1.0';
// Official x86_64-pc-windows-msvc.zip.sha256 and its extracted rg.exe, not the signed/repacked desktop copy.
const zipHash = '124510b94b6baa3380d051fdf4650eaa80a302c876d611e9dba0b2e18d87493a';
const exeHash = 'decdd4992f3f1b9a5ef9898f1b40ab16886d579d6516b4efd3d5eaa19364e408';
function knownRg(candidate) {
  const pin = path.join(candidate, 'tools/ripgrep/latest.json');
  return fs.existsSync(pin) && read(pin).version === rgPin;
}
function stageRg(candidate, bytes) {
  if (digest(bytes) !== exeHash) throw Error('Pinned rg.exe digest mismatch');
  atomicBytes(path.join(candidate, rgDir, 'rg.exe'), bytes);
  atomicBytes(path.join(candidate, rgDir, '.version'), rgPin + '\n');
}
function seedRg(repo, candidate) {
  const donor = path.join(repo, rgDir, 'rg.exe');
  if (!knownRg(candidate) || !fs.existsSync(donor)) return false;
  const bytes = fs.readFileSync(donor);
  if (digest(bytes) !== exeHash) return false;
  stageRg(candidate, bytes);
  return true;
}
function ensureRg(node, pm, candidate, env, run) {
  try { run(node, [pm, 'install:ripgrep'], candidate, env); return; }
  catch (error) { if (!knownRg(candidate)) throw error; }
  const name = 'ripgrep-' + rgPin + '-x86_64-pc-windows-msvc';
  const url = 'https://github.com/BurntSushi/ripgrep/releases/download/' + rgPin + '/' + name + '.zip';
  const zip = path.join(candidate, '.' + crypto.randomUUID() + '.zip');
  const system = path.join(env.SystemRoot, 'System32');
  try {
    run(path.join(system, 'curl.exe'), ['--fail', '--silent', '--show-error', '--location',
      '--proto', '=https', '--proto-redir', '=https', '--max-time', '120', '-o', zip, url], candidate, env);
    if (digest(fs.readFileSync(zip)) !== zipHash) throw Error('Official ripgrep archive digest mismatch');
    const bytes = cp.execFileSync(path.join(system, 'tar.exe'), ['-xOf', zip, name + '/rg.exe'],
      {cwd: candidate, windowsHide: true, timeout: 20000, maxBuffer: 16 * 1024 * 1024});
    stageRg(candidate, bytes);
  } finally { fs.rmSync(zip, {force: true}); }
}

// One active.json serves both launch modes. Do not let an independent update strand the shared shortcut.
// Use only the published runtime-identity sidecar. Never open, migrate, or copy the primary database.
function sharedDbs(profile, pid = process.ppid) {
  if (!fs.existsSync(profile)) return [];
  const dbs = fs.readdirSync(profile, {withFileTypes: true}).filter(e =>
    e.isFile() && /^cindy-[a-zA-Z0-9_-]+\.db$/.test(e.name) && e.name !== 'cindy-local-v1.db')
    .map(e => path.join(profile, e.name)).sort();
  const leased = dbs.filter(db => {
    try { return fs.readdirSync(db + '.schema-readers').some(n => n.startsWith(pid + '-') && n.endsWith('.json')); }
    catch (e) { if (e.code !== 'ENOENT') throw e; return false; }
  });
  return leased.length ? leased : dbs;
}
function sharedStamp(profile) {
  // The primary atomically replaces its manifest after migration. A change cancels the retry cooldown.
  return digest(JSON.stringify(sharedDbs(profile).map(db => {
    try { return [path.basename(db), digest(fs.readFileSync(db + '.migration-runtime.json'))]; }
    catch (e) { if (e.code !== 'ENOENT') throw e; return [path.basename(db), null]; }
  })));
}
function checkShared(profile, repo) {
  const dbs = sharedDbs(profile);
  if (!dbs.length) return;
  const dir = path.join(repo, 'apps/desktop/drizzle');
  const hashText = file => digest(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'));
  const names = fs.readdirSync(dir).filter(n => /^\d{4}_.*\.sql$/.test(n)).sort();
  if (!names.length) throw Error('Candidate migration files missing');
  const expected = names.map(n => {
    const script = path.join(dir, 'scripts', n.replace(/\.sql$/, '.ts'));
    return [Number(n.slice(0, 4)), n, hashText(path.join(dir, n)), fs.existsSync(script) ? hashText(script) : null];
  });
  for (const db of dbs) {
    let manifest;
    try { manifest = read(db + '.migration-runtime.json'); }
    catch (e) { if (e.code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e; }
    const entries = manifest?.version === 1 && Array.isArray(manifest.migrations) ? manifest.migrations : [];
    if (JSON.stringify(expected) !== JSON.stringify(entries.map(m => [m.seq, m.fileName, m.sqlHash, m.scriptHash]))) {
      const error = Error('Shared database not yet compatible (primary ' + (entries.at(-1)?.seq ?? 'unknown') +
        ', candidate ' + expected.at(-1)[0] + '). Open the matching official Cindy, then retry.');
      error.code = 'SHARED_SCHEMA';
      throw error;
    }
  }
}

function isIndependentProfile(root) {
  return Boolean(root && fs.existsSync(path.join(root, 'use-independent-profile')));
}

function activeProfile(root, appData = process.env.APPDATA) {
  if (isIndependentProfile(root)) return path.join(appData, 'Cindy-dev2-peach-pencil');
  const official = path.join(appData, 'Cindy');
  return fs.existsSync(official) ? official : path.join(appData, 'Cindy-dev2-peach-pencil');
}

function fileHash(file) {
  return fs.existsSync(file) ? digest(fs.readFileSync(file)) : null;
}

function copyTreeWithLinks(origin, destination) {
  if (!fs.existsSync(origin)) return false;
  fs.mkdirSync(destination, {recursive: true});
  const robo = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'robocopy.exe');
  const result = cp.spawnSync(robo, [
    origin, destination, '/E', '/XJ', '/MT:16', '/R:2', '/W:1',
    '/NFL', '/NDL', '/NJH', '/NJS', '/NP',
  ], {windowsHide: true, encoding: 'utf8', timeout: 600000});
  if (result.error || !Number.isInteger(result.status) || result.status > 7) {
    throw Error('robocopy failed: ' + (result.error?.message || result.status));
  }
  const realOrigin = fs.realpathSync.native(origin);
  function restoreLinks(rel) {
    for (const entry of fs.readdirSync(path.join(realOrigin, rel), {withFileTypes: true})) {
      const name = path.join(rel, entry.name);
      if (entry.isSymbolicLink()) {
        const source = fs.realpathSync.native(path.join(realOrigin, name));
        const linkTarget = path.relative(realOrigin, source);
        if (!linkTarget || linkTarget.startsWith('..' + path.sep) || path.isAbsolute(linkTarget)) continue;
        const dst = path.join(destination, name);
        fs.rmSync(dst, {recursive: true, force: true});
        fs.mkdirSync(path.dirname(dst), {recursive: true});
        const type = fs.statSync(source).isDirectory() ? 'junction' : 'file';
        fs.symlinkSync(path.join(destination, linkTarget), dst, type);
      } else if (entry.isDirectory()) {
        restoreLinks(name);
      }
    }
  }
  restoreLinks('');
  return true;
}

function seedAgentBinaries(repo, candidate) {
  const dirs = [
    'apps/codex-package-bin',
    'apps/claude-code-bin',
    'apps/pi-bin',
    'apps/ripgrep-bin',
    'apps/desktop/native',
  ];
  for (const rel of dirs) {
    const src = path.join(repo, rel);
    const dst = path.join(candidate, rel);
    const seeded = fs.existsSync(path.join(dst, 'win32-x64/.version')) || fs.existsSync(path.join(dst, '.version'));
    if (fs.existsSync(src) && !seeded) copyTreeWithLinks(src, dst);
  }
}

function hydrateRuntimeFromPrevious(repo, candidate) {
  const srcModules = path.join(repo, 'node_modules');
  const dstModules = path.join(candidate, 'node_modules');
  if (!fs.existsSync(srcModules)) return false;
  copyTreeWithLinks(srcModules, dstModules);
  const srcDeskModules = path.join(repo, 'apps/desktop/node_modules');
  const dstDeskModules = path.join(candidate, 'apps/desktop/node_modules');
  if (fs.existsSync(srcDeskModules) && !fs.existsSync(dstDeskModules)) {
    copyTreeWithLinks(srcDeskModules, dstDeskModules);
  }
  seedAgentBinaries(repo, candidate);
  return true;
}

module.exports = {
  atomicBytes,
  installDeps,
  nativeWorks,
  prepareNative,
  seedRg,
  ensureRg,
  sharedStamp,
  checkShared,
  isIndependentProfile,
  activeProfile,
  fileHash,
  seedAgentBinaries,
  hydrateRuntimeFromPrevious,
};
