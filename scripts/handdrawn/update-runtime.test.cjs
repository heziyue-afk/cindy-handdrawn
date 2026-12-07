const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const {update, write, json} = require('./update.cjs');
const {atomicBytes, seedRg, checkShared} = require('./update-runtime.cjs');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'handdrawn-update-test-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const active = {version: '0.1.1', repo: 'editions/h123456789abc/seed'};
  const repo = path.join(root, active.repo), profile = path.join(root, 'primary');
  fs.mkdirSync(profile);
  write(path.join(repo, 'config/endpoint.json'), {cdnBaseUrl: 'https://example.invalid'});
  write(path.join(root, 'active.json'), active);
  const opts = {manifest: {app: {version: '0.1.2'}}, profile, sharedProfile: profile,
    findTag: async () => ({sha: '1'.repeat(40)}), prepare: async () => {}, verify: async () => {}};
  return {root, active, repo, profile, opts};
}
const digest = s => crypto.createHash('sha256').update(s).digest('hex');
const entry = (n, sql, script = null) => ({seq: Number(n), fileName: n + '_change.sql',
  sqlHash: digest(sql), scriptHash: script === null ? null : digest(script)});

test('failed candidate verification preserves the runnable release, rollback pointer and linked bytes', async t => {
  const {root, active, repo, opts} = fixture(t);
  const live = path.join(repo, 'sqlite.node'), old = {version: '0.1.0', repo: 'editions/h000000000000/seed'};
  fs.writeFileSync(live, 'electron-abi'); write(path.join(root, 'previous.json'), old);
  let unpublished;
  opts.prepare = candidate => {
    unpublished = candidate;
    const linked = path.join(candidate, 'sqlite.node'); fs.linkSync(live, linked);
    atomicBytes(linked, 'candidate-only'); assert.equal(fs.readFileSync(linked, 'utf8'), 'candidate-only');
  };
  opts.verify = () => { throw Error('failed to start'); };
  await assert.rejects(update(root, root, opts), /failed to start/);
  assert.equal(fs.readFileSync(live, 'utf8'), 'electron-abi');
  assert.deepEqual(json(path.join(root, 'active.json')), active);
  assert.deepEqual(json(path.join(root, 'previous.json')), old);
  assert.equal(json(path.join(root, 'update-status.json')).state, 'deferred');
  assert.equal(fs.existsSync(unpublished), false);
});

test('a shared-schema change during preparation defers activation; primary catch-up allows the same release', async t => {
  const {root, active, profile, opts} = fixture(t);
  const db = path.join(profile, 'cindy-owner.db');
  fs.writeFileSync(db, 'must never be opened');
  const first = entry('0001', 'one\n'), second = entry('0002', 'two\n', 'hook\n');
  const publish = migrations => write(db + '.migration-runtime.json', {version: 1, migrations});
  publish([first, second]);
  opts.prepare = candidate => {
    const dir = path.join(candidate, 'apps/desktop/drizzle');
    fs.mkdirSync(path.join(dir, 'scripts'), {recursive: true});
    fs.writeFileSync(path.join(dir, first.fileName), 'one\r\n');
    fs.writeFileSync(path.join(dir, second.fileName), 'two\n');
    fs.writeFileSync(path.join(dir, 'scripts/0002_change.ts'), 'hook\n');
    checkShared(profile, candidate);
  };
  opts.verify = () => publish([first, {...second, scriptHash: digest('different')}]);
  await assert.rejects(update(root, root, opts), {code: 'SHARED_SCHEMA'});
  assert.deepEqual(json(path.join(root, 'active.json')), active);
  const failure = json(path.join(root, 'update-status.json')); assert.ok(failure.sharedStamp);
  opts.verify = () => {};
  publish([first, second]);
  await update(root, root, opts);
  assert.equal(json(path.join(root, 'active.json')).version, '0.1.2');
  assert.deepEqual(json(path.join(root, 'previous.json')), active);
  assert.equal(fs.readFileSync(db, 'utf8'), 'must never be opened');
});

test('unverified ripgrep donor cannot create the upstream pinned-version marker', t => {
  const {root, repo} = fixture(t);
  const candidate = path.join(root, 'candidate'), rg = 'apps/ripgrep-bin/win32-x64';
  write(path.join(candidate, 'tools/ripgrep/latest.json'), {version: '15.1.0'});
  atomicBytes(path.join(repo, rg, 'rg.exe'), 'not the release binary');
  assert.equal(seedRg(repo, candidate), false);
  assert.equal(fs.existsSync(path.join(candidate, rg, '.version')), false);
});

test('a real offline pnpm install cannot hardlink the next runtime to the previous one', {
  skip: !process.env.HANDDRAWN_QA_PNPM && 'set HANDDRAWN_QA_PNPM to the bundled pnpm.cjs',
}, t => {
  const {root, repo} = fixture(t);
  const {execFileSync} = require('node:child_process');
  const {installDeps} = require('./update-runtime.cjs');
  const staging = path.join(root, 'pack'), entry = 'native.node';
  write(path.join(staging, 'package/package.json'), {name: 'offline-binding', version: '1.0.0'});
  fs.writeFileSync(path.join(staging, 'package', entry), 'electron');
  const archive = path.join(root, 'binding.tgz');
  execFileSync('tar', ['-czf', archive, '-C', staging, 'package'], {windowsHide: true});
  const candidate = path.join(root, 'candidate');
  const pm = process.env.HANDDRAWN_QA_PNPM;
  // Use the same tarball, package manager and private store for two successive releases.
  const env = {...process.env, CI: 'true', COREPACK_ENABLE_AUTO_PIN: '0'};
  const run = (exe, args, cwd, e) => execFileSync(exe, args, {cwd, env: e, windowsHide: true, stdio: 'pipe'});
  for (const dir of [repo, candidate]) {
    write(path.join(dir, 'package.json'), {name: 'offline-qa', private: true,
      dependencies: {'offline-binding': 'file:./binding.tgz'}});
    fs.copyFileSync(archive, path.join(dir, 'binding.tgz'));
    fs.writeFileSync(path.join(dir, 'pnpm-workspace.yaml'), 'nodeLinker: hoisted\n');
    run(process.execPath, [pm, 'install', '--lockfile-only', '--offline'], dir, env);
    installDeps(process.execPath, pm, root, dir, env, run);
  }
  const binary = dir => path.join(dir, 'node_modules/offline-binding', entry);
  assert.equal(fs.statSync(binary(candidate)).nlink, 1);
  fs.writeFileSync(binary(candidate), 'node');
  assert.equal(fs.readFileSync(binary(repo), 'utf8'), 'electron');
});

test('a failed restart preflight keeps the working window open and allows a later retry', async t => {
  const {root, profile} = fixture(t);
  const {EventEmitter} = require('node:events');
  const Module = require('node:module');
  const {pathToFileURL} = require('node:url');
  const app = new EventEmitter(), ipc = new EventEmitter();
  let quits = 0, starts = 0, checkError = Error('primary schema changed');
  app.getVersion = () => '0.1.1'; app.quit = () => { quits++; }; ipc.handle = () => {};
  const file = require.resolve('./flame-updates.cjs'), bridge = new Module(file);
  const store = {...require('./update.cjs'), officialProfile: () => profile};
  const localRequire = bridge.require.bind(bridge);
  bridge.require = name => name === 'electron' ? {app, ipcMain: ipc} :
    name.endsWith('update.cjs') ? store : name === 'node:child_process' ? {
      execFile(_node, _args, _options, cb) { cb(checkError); },
      spawn() { starts++; const child = new EventEmitter(); child.unref = () => {}; queueMicrotask(() => child.emit('spawn')); return child; },
    } : localRequire(name);
  bridge._compile(fs.readFileSync(file, 'utf8'), file);
  t.after(() => app.emit('will-quit'));
  const next = 'releases/v0.1.2-0123456789ab';
  write(path.join(root, 'active.json'), {version: '0.1.2', repo: next});
  const launch = path.join(root, next, 'apps/desktop/.peach-native/launch');
  write(path.join(launch, 'package.json'), {version: '0.1.2'}); fs.writeFileSync(path.join(launch, 'boot.cjs'), '');
  bridge.exports(root, root, root, 'launcher.exe', () => {});
  const frame = {url: pathToFileURL(path.join(root, '.peach-native/renderer/main_window/index.html')).href};
  const click = ipc.listeners('handdrawn:update-relaunch')[0];
  await click({senderFrame: frame, sender: {mainFrame: frame}});
  assert.deepEqual([quits, starts], [0, 0]);
  checkError = null;
  await click({senderFrame: frame, sender: {mainFrame: frame}});
  assert.deepEqual([quits, starts], [1, 1]);
});

test('a deferred release is announced once and remains inspectable without a spinner; readiness is a separate notice', t => {
  const {root, profile} = fixture(t);
  const Module = require('node:module');
  const {EventEmitter} = require('node:events');
  const {pathToFileURL} = require('node:url');
  t.mock.timers.enable({apis: ['setInterval']});
  const app = new EventEmitter(), ipc = new EventEmitter(), pushes = [], toasts = [], handlers = new Map();
  app.getVersion = () => '0.1.1'; app.setAppUserModelId = () => {};
  ipc.handle = (key, handler) => handlers.set(key, handler);
  class Toast extends EventEmitter {
    static isSupported() { return true; }
    constructor(options) { super(); this.options = options; }
    show() { toasts.push(this.options); this.emit('show'); }
  }
  let windows = [];
  const url = pathToFileURL(path.join(root, '.peach-native/renderer/main_window/index.html')).href;
  const frame = {url}, event = {senderFrame: frame, sender: {mainFrame: frame}};
  const win = {webContents: {getURL: () => url, send: (_key, value) => pushes.push(value)}, isFocused: () => true};
  function start() {
    const file = require.resolve('./flame-updates.cjs'), bridge = new Module(file), original = bridge.require.bind(bridge);
    bridge.require = name => name === 'electron' ? {app, ipcMain: ipc, Notification: Toast, BrowserWindow: {getAllWindows: () => windows}} :
      name.endsWith('update.cjs') ? {...require('./update.cjs'), officialProfile: () => profile} : original(name);
    bridge._compile(fs.readFileSync(file, 'utf8'), file); bridge.exports(root, root, root, 'unused', () => {});
  }
  t.after(() => app.emit('will-quit'));
  write(path.join(root, 'available.json'), {version: '0.1.2', channel: 'release'});
  write(path.join(root, 'update-status.json'), {state: 'deferred', target: '0.1.2', sharedStamp: 'schema'});
  start(); t.mock.timers.tick(1000); assert.equal(toasts.length, 0);
  windows = [win]; t.mock.timers.tick(1000);
  const waiting = {status: 'idle', handdrawnNotice: {version: '0.1.2', channel: 'release', reason: 'primary'}};
  assert.deepEqual(pushes.at(-1), waiting);
  assert.deepEqual(handlers.get('handdrawn:update-get-status')(event), waiting);
  assert.equal(toasts.length, 1); assert.equal(json(path.join(root, 'notified.json')).release, 'release/0.1.2');
  app.emit('will-quit'); start(); t.mock.timers.tick(1000);
  assert.equal(toasts.length, 1); assert.deepEqual(pushes.at(-1), waiting);
  const repo = 'releases/v0.1.2-0123456789ab';
  const launch = path.join(root, repo, 'apps/desktop/.peach-native/launch');
  write(path.join(launch, 'package.json'), {version: '0.1.2'}); fs.writeFileSync(path.join(launch, 'boot.cjs'), '');
  write(path.join(root, 'active.json'), {repo, version: '0.1.2'}); t.mock.timers.tick(1000); t.mock.timers.tick(1000);
  assert.deepEqual(pushes.at(-1), {status: 'ready', version: '0.1.2'});
  assert.equal(toasts.length, 2); assert.equal(json(path.join(root, 'notified.json')).ready, '0.1.2');
});

test('independent profile skips official shared-database schema gate and upgrades freely', async t => {
  const {root, profile, opts} = fixture(t);
  fs.writeFileSync(path.join(root, 'use-independent-profile'), '');
  const db = path.join(profile, 'cindy-owner.db');
  fs.writeFileSync(db, 'official primary db');
  write(db + '.migration-runtime.json', {version: 1, migrations: [entry('0001', 'one\n')]});
  delete opts.sharedProfile;
  opts.manifest = {version: '0.1.2', commit: '2'.repeat(40), url: 'https://example.invalid/release.tar.gz'};
  opts.prepare = candidate => {
    const dir = path.join(candidate, 'apps/desktop/drizzle');
    fs.mkdirSync(dir, {recursive: true});
    fs.writeFileSync(path.join(dir, '0001_change.sql'), 'one\n');
    fs.writeFileSync(path.join(dir, '0002_newer.sql'), 'two\n');
  };
  await update(root, root, opts);
  assert.equal(json(path.join(root, 'active.json')).version, '0.1.2');
  assert.equal(json(path.join(root, 'active.json')).commit, '2'.repeat(40));
  assert.equal(json(path.join(root, 'update-status.json')).state, 'ready-next-launch');
});

test('same-version older feed manifest never downgrades a newer local deploy', async t => {
  const {root, active, opts} = fixture(t);
  fs.writeFileSync(path.join(root, 'use-independent-profile'), '');
  const activeRepo = path.join(root, active.repo);
  write(path.join(activeRepo, '.cindy-handdrawn-git.json'), {
    fork: 'b'.repeat(40),
    version: '0.1.1',
    commitTime: '2026-12-06T15:46:42.000Z',
    builtAt: '2026-12-07T02:54:39.000Z',
  });
  write(path.join(root, 'active.json'), {
    ...active,
    commit: 'b'.repeat(40),
    commitTime: '2026-12-06T15:46:42.000Z',
    builtAt: '2026-12-07T02:54:39.000Z',
    source: 'local-deploy',
  });
  let prepared = false;
  opts.prepare = () => { prepared = true; };
  opts.manifest = {
    version: '0.1.1',
    commit: 'a'.repeat(40),
    commitTime: '2026-12-06T08:16:10.000Z',
    publishedAt: '2026-12-06T08:16:53.000Z',
    url: 'https://example.invalid/stale.tar.gz',
  };
  await update(root, root, opts);
  assert.equal(prepared, false);
  assert.equal(json(path.join(root, 'active.json')).commit, 'b'.repeat(40));
  assert.equal(json(path.join(root, 'update-status.json')).state, 'current');
});

test('same-version newer feed manifest upgrades cleanly and records timestamps', async t => {
  const {root, active, opts} = fixture(t);
  fs.writeFileSync(path.join(root, 'use-independent-profile'), '');
  write(path.join(root, 'active.json'), {
    ...active,
    commit: 'a'.repeat(40),
    commitTime: '2026-12-06T08:16:10.000Z',
    builtAt: '2026-12-06T08:16:53.000Z',
    source: 'feed',
  });
  opts.prepare = () => {};
  opts.manifest = {
    version: '0.1.1',
    commit: 'c'.repeat(40),
    commitTime: '2026-12-07T04:00:00.000Z',
    publishedAt: '2026-12-07T04:05:00.000Z',
    platform: process.platform,
    url: 'https://example.invalid/newer.tar.gz',
  };
  await update(root, root, opts);
  const next = json(path.join(root, 'active.json'));
  assert.equal(next.commit, 'c'.repeat(40));
  assert.equal(next.commitTime, '2026-12-07T04:00:00.000Z');
  assert.equal(next.builtAt, '2026-12-07T04:05:00.000Z');
  assert.equal(next.source, 'feed');
  assert.equal(json(path.join(root, 'update-status.json')).state, 'ready-next-launch');
});

test('manifest with mismatched platform is rejected without modifying active release', async t => {
  const {root, active, opts} = fixture(t);
  fs.writeFileSync(path.join(root, 'use-independent-profile'), '');
  opts.manifest = {
    version: '0.1.9',
    commit: 'd'.repeat(40),
    platform: process.platform === 'win32' ? 'darwin' : 'win32',
    url: 'https://example.invalid/wrong-os.tar.gz',
  };
  await assert.rejects(() => update(root, root, opts), /platform mismatch/i);
  assert.equal(json(path.join(root, 'active.json')).repo, active.repo);
});

test('dual-feed: official CDN newer than handdrawn-feed announces official release and waits for handdrawn sync', async t => {
  const {root, active, opts} = fixture(t);
  fs.writeFileSync(path.join(root, 'use-independent-profile'), '');
  write(path.join(root, 'active.json'), {
    ...active,
    version: '0.1.163',
    commit: 'a'.repeat(40),
    commitTime: '2026-12-07T03:00:00.000Z',
    builtAt: '2026-12-07T03:05:00.000Z',
  });
  let prepared = false;
  opts.prepare = () => { prepared = true; };
  opts.manifest = {
    version: '0.1.163',
    commit: 'a'.repeat(40),
    commitTime: '2026-12-07T03:00:00.000Z',
    publishedAt: '2026-12-07T03:05:00.000Z',
    platform: process.platform,
    url: 'https://example.invalid/handdrawn-163.tar.gz',
  };
  opts.officialManifest = {
    app: {version: '0.1.165'},
  };
  await update(root, root, opts);
  assert.equal(prepared, false);
  const avail = json(path.join(root, 'available.json'));
  assert.equal(avail.version, '0.1.165');
  assert.equal(avail.source, 'official');
  assert.equal(avail.handdrawnVersion, '0.1.163');
  const st = json(path.join(root, 'update-status.json'));
  assert.equal(st.state, 'waiting-handdrawn');
  assert.equal(st.target, '0.1.165');
  assert.equal(json(path.join(root, 'active.json')).version, '0.1.163');
});

test('dual-feed: once handdrawn-feed publishes official version, updater stages immediately', async t => {
  const {root, active, opts} = fixture(t);
  fs.writeFileSync(path.join(root, 'use-independent-profile'), '');
  write(path.join(root, 'active.json'), {...active, version: '0.1.163', commit: 'a'.repeat(40)});
  opts.prepare = () => {};
  opts.manifest = {
    version: '0.1.165',
    commit: 'f'.repeat(40),
    commitTime: '2026-12-07T05:00:00.000Z',
    publishedAt: '2026-12-07T05:05:00.000Z',
    platform: process.platform,
    url: 'https://example.invalid/handdrawn-165.tar.gz',
  };
  opts.officialManifest = {
    app: {version: '0.1.165'},
  };
  await update(root, root, opts);
  assert.equal(json(path.join(root, 'active.json')).version, '0.1.165');
  assert.equal(json(path.join(root, 'available.json')).version, '0.1.165');
  assert.equal(json(path.join(root, 'available.json')).source, 'handdrawn');
  assert.equal(json(path.join(root, 'update-status.json')).state, 'ready-next-launch');
});
