const fs = require('fs'),
  path = require('path'),
  cp = require('child_process'),
  crypto = require('crypto');
const runtime = require('./update-runtime.cjs');
const sem = (v) => typeof v === 'string' && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(v);
function cmp(a, b) {
  if (!sem(a) || !sem(b)) throw Error('Invalid release version');
  for (let i = 0; i < 3; i++) {
    const n = Number(a.split('.')[i]) - Number(b.split('.')[i]);
    if (n) return Math.sign(n);
  }
  return 0;
}
const json = (f, fb) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return fb;
    // Preserve the old fallback for paths the process cannot access.
    if (err.code && !fs.existsSync(f)) return fb;
    throw err;
  }
};
function write(f, obj) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const t = f + '.' + crypto.randomUUID() + '.part';
  fs.writeFileSync(t, JSON.stringify(obj, null, 2));
  fs.renameSync(t, f);
}
function repoOf(root, a) {
  if (
    !a ||
    !sem(a.version) ||
    !/^(?:editions\/h[0-9a-f]{12}\/seed|releases\/v[0-9.]+-[a-f0-9]{12})$/.test(a.repo)
  )
    throw Error('Invalid release pointer');
  return path.join(root, a.repo);
}
function officialProfile() {
  const p = path.join(process.env.APPDATA, 'Cindy');
  return fs.existsSync(p) ? p : path.join(process.env.APPDATA, 'Cindy-dev2-peach-pencil');
}
function channel(prof) {
  const s = json(path.join(prof, 'update-channel-settings.json'), {}),
    can = json(path.join(prof, 'canary-flag.json'), {});
  return can.canary === true
    ? 'canary'
    : (s.enableBeta ?? s.orgDefaultEnableBeta) === true
      ? 'beta'
      : 'release';
}
async function get(url, opt = {}) {
  const r = await fetch(url, {
    headers: { 'User-Agent': 'CindyHanddrawn-updater/1' },
    signal: AbortSignal.timeout(opt.timeout || 90000),
  });
  if (opt.optional && r.status === 404) return null;
  if (!r.ok) throw Error('HTTP ' + r.status + ' ' + url);
  return r;
}
async function tag(version, ch) {
  const names =
    ch === 'release' ? ['v' + version, 'v' + version + '-beta'] : ['v' + version + '-' + ch, 'v' + version];
  // The public Git transport advertises exact and peeled refs without an API token or REST quota.
  const rs = await get('https://github.com/makecindy/cindy.git/info/refs?service=git-upload-pack');
  const blob = Buffer.from(await rs.arrayBuffer());
  if (blob.length > 16000000) throw Error('Unexpected Git ref advertisement');
  let i = 0;
  const refs = new Map();
  while (i + 4 <= blob.length) {
    const size = parseInt(blob.toString('ascii', i, i + 4), 16);
    i += 4;
    if (size === 0 || size === 1 || size === 2) continue;
    if (!Number.isInteger(size) || size < 4 || i + size - 4 > blob.length)
      throw Error('Invalid Git ref record');
    const line = blob
      .toString('utf8', i, i + size - 4)
      .split(String.fromCharCode(0))[0]
      .trim();
    i += size - 4;
    const words = line.split(' ');
    if (/^[a-f0-9]{40}$/.test(words[0]) && words[1]?.startsWith('refs/tags/')) refs.set(words[1], words[0]);
  }
  if (!refs.size) throw Error('Source tag list unavailable');
  for (const name of names) {
    const id = 'refs/tags/' + name,
      sha = refs.get(id + '^{}') || refs.get(id);
    if (sha) return { name, sha };
  }
  return null;
}
function run(ex, args, cwd, env, ms = 1500000) {
  const r = cp.spawnSync(ex, args, { cwd, env, windowsHide: true, stdio: 'inherit', timeout: ms });
  if (r.status !== 0)
    throw Error(
      (args[0]?.endsWith('pnpm.cjs')
        ? 'pnpm ' + args.slice(1, 3).join(' ')
        : path.basename(ex) + ' ' + path.basename(args[0] || '')) +
        ' failed: ' +
        (r.error?.message || r.status),
    );
}
const DEFAULT_FEED_BASE = 'https://github.com/heziyue-afk/cindy-handdrawn/releases/download/handdrawn-feed';

function feedBaseUrl(root) {
  const cfg = json(path.join(root, 'feed-config.json'), {});
  const url = typeof cfg.feedBaseUrl === 'string' && /^https:\/\//.test(cfg.feedBaseUrl)
    ? cfg.feedBaseUrl
    : DEFAULT_FEED_BASE;
  return url.replace(/\/$/, '');
}

async function fetchManifest(root, suffix) {
  const baseUrl = feedBaseUrl(root);
  const candidates = suffix
    ? [`${baseUrl}/manifest-win32-x64${suffix}.json`, `${baseUrl}/manifest-win32-x64.json`]
    : [`${baseUrl}/manifest-win32-x64.json`];
  for (let i = 0; i < candidates.length; i++) {
    const res = await get(candidates[i] + '?t=' + Date.now(), { optional: i < candidates.length - 1 });
    if (res) return res.json();
  }
  throw Error('Handdrawn release manifest unavailable');
}

async function fetchOfficialManifest(repo, suffix) {
  const endpoint = json(path.join(repo, 'config', 'endpoint.json'), null);
  const cdn = endpoint && typeof endpoint.cdnBaseUrl === 'string' ? endpoint.cdnBaseUrl.replace(/\/$/, '') : '';
  if (!/^https:\/\//.test(cdn)) return null;
  const candidates = suffix
    ? [`${cdn}/manifest-win32-x64${suffix}.json`, `${cdn}/manifest-win32-x64.json`]
    : [`${cdn}/manifest-win32-x64.json`];
  for (let i = 0; i < candidates.length; i++) {
    try {
      const res = await get(candidates[i] + '?t=' + Date.now(), {
        optional: i < candidates.length - 1,
        timeout: 30000,
      });
      if (res) return await res.json();
    } catch {}
  }
  return null;
}

function downloadFile(url, dest, cwd) {
  if (!/^https:\/\//.test(url)) throw Error('Invalid release archive URL');
  const curl = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'curl.exe');
  if (fs.existsSync(curl)) {
    run(
      curl,
      [
        '--fail',
        '--location',
        '--silent',
        '--show-error',
        '--proto',
        '=https',
        '--proto-redir',
        '=https',
        '--connect-timeout',
        '25',
        '--max-time',
        '1200',
        '--output',
        dest,
        url,
      ],
      cwd,
      process.env,
      1220000,
    );
    return Promise.resolve();
  }
  return get(url, { timeout: 1200000 }).then((res) =>
    require('stream/promises').pipeline(
      require('stream').Readable.fromWeb(res.body),
      fs.createWriteStream(dest, { flags: 'wx' }),
    ),
  );
}

async function resolvePackageManager(candidate, tools, env) {
  const pin = json(path.join(candidate, 'package.json'), {}).packageManager;
  if (!pin || !/^pnpm@\d+\.\d+\.\d+\+sha512\.[0-9a-f]{128}$/.test(pin)) {
    return path.join(tools, 'pnpm', 'bin', 'pnpm.cjs');
  }
  let pm = path.join(tools, 'pnpm', 'bin', 'pnpm.cjs');
  if (json(path.join(tools, 'pnpm', 'package.json'), {}).version !== pin.split('@')[1].split('+')[0]) {
    const ver = pin.split('@')[1].split('+')[0];
    const bytes = Buffer.from(
      await (await get('https://registry.npmjs.org/pnpm/-/pnpm-' + ver + '.tgz')).arrayBuffer(),
    );
    if (crypto.createHash('sha512').update(bytes).digest('hex') !== pin.split('sha512.')[1])
      throw Error('pnpm integrity mismatch');
    const pmDir = path.join(candidate, '.peach-pm');
    fs.mkdirSync(pmDir, { recursive: true });
    const tarFile = path.join(pmDir, 'pm.tgz');
    fs.writeFileSync(tarFile, bytes);
    run(
      path.join(process.env.SystemRoot, 'System32', 'tar.exe'),
      ['-xzf', tarFile, '--strip-components', '1', '-C', pmDir],
      candidate,
      env,
    );
    pm = path.join(pmDir, 'bin/pnpm.cjs');
  }
  return pm;
}

async function preparePrebuilt(root, base, repo, candidate, manifest, tools, node, env) {
  const archive = path.join(candidate, 'release.tar.gz');
  await downloadFile(manifest.url, archive, candidate);
  if (manifest.sha256) {
    const actual = crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
    if (actual.toLowerCase() !== String(manifest.sha256).toLowerCase()) {
      throw Error('Release archive sha256 mismatch');
    }
  }
  run(
    path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'),
    ['-xzf', archive, '-C', candidate],
    candidate,
    env,
  );
  fs.unlinkSync(archive);

  const launchDir = path.join(candidate, 'apps/desktop/.peach-native/launch');
  fs.mkdirSync(launchDir, { recursive: true });
  fs.copyFileSync(path.join(base, 'boot.cjs'), path.join(launchDir, 'boot.cjs'));

  const prevLock = runtime.fileHash(path.join(repo, 'pnpm-lock.yaml'));
  const nextLock = runtime.fileHash(path.join(candidate, 'pnpm-lock.yaml'));
  const lockMatches = Boolean(prevLock && nextLock && prevLock === nextLock);

  if (lockMatches && runtime.nativeWorks(repo) && runtime.hydrateRuntimeFromPrevious(repo, candidate)) {
    runtime.prepareNative(node, repo, candidate, env, run);
    return;
  }

  runtime.seedAgentBinaries(repo, candidate);
  runtime.seedRg(repo, candidate);
  const pm = await resolvePackageManager(candidate, tools, env);
  runtime.installDeps(node, pm, root, candidate, env, run);
  runtime.ensureRg(node, pm, candidate, env, run);
  runtime.prepareNative(node, repo, candidate, env, run);
}

function parseIsoMs(value) {
  if (typeof value !== 'string' || !value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

function isCommitAncestor(tools, checkoutDir, maybeAncestor, maybeDescendant) {
  if (!checkoutDir || !fs.existsSync(path.join(checkoutDir, '.git'))) return false;
  if (!/^[0-9a-f]{7,40}$/i.test(maybeAncestor || '') || !/^[0-9a-f]{7,40}$/i.test(maybeDescendant || '')) {
    return false;
  }
  const git = path.join(tools, 'git', 'git.exe');
  if (!fs.existsSync(git)) return false;
  const r = cp.spawnSync(git, ['merge-base', '--is-ancestor', maybeAncestor, maybeDescendant], {
    cwd: checkoutDir,
    windowsHide: true,
    stdio: 'ignore',
    timeout: 10000,
  });
  return r.status === 0;
}

function isNewerSameVersion(manifest, active, repo, tools) {
  const targetCommit = manifest.commit || null;
  if (!targetCommit || !active.commit || targetCommit === active.commit) return false;

  const gitMarker = json(path.join(repo, '.cindy-handdrawn-git.json'), null);
  const checkoutDir = active.checkout || gitMarker?.checkout || null;
  if (checkoutDir && isCommitAncestor(tools, checkoutDir, targetCommit, active.commit)) return false;

  const activeCommitMs = parseIsoMs(active.commitTime || gitMarker?.commitTime);
  const manifestCommitMs = parseIsoMs(manifest.commitTime);
  if (activeCommitMs > 0 && manifestCommitMs > 0) {
    return manifestCommitMs > activeCommitMs;
  }

  const manifestPublishedMs = parseIsoMs(manifest.publishedAt);
  if (manifestPublishedMs <= 0) return false;

  const activeBuiltMs =
    parseIsoMs(active.builtAt || gitMarker?.builtAt) ||
    activeCommitMs ||
    (() => {
      try {
        return fs.statSync(repo).mtimeMs || 0;
      } catch {
        return 0;
      }
    })();

  // Fail closed for same-version updates so stale feeds never overwrite newer local or main builds.
  return activeBuiltMs > 0 && manifestPublishedMs > activeBuiltMs;
}

async function update(root, base, options = {}) {
  const file = path.join(root, 'active.json'),
    active = json(file),
    repo = repoOf(root, active);
  const tools = path.join(path.dirname(base), 'toolchain'),
    node = path.join(tools, 'node.exe');
  const status = (msg) =>
    write(path.join(root, 'update-status.json'), { time: new Date().toISOString(), ...msg });
  const independent = runtime.isIndependentProfile(root);
  const profile = options.profile || (independent ? runtime.activeProfile(root) : officialProfile());
  const shared =
    options.sharedProfile !== undefined
      ? options.sharedProfile
      : independent
        ? null
        : path.join(process.env.APPDATA, 'Cindy');
  const ch = channel(profile),
    suffix = ch === 'release' ? '' : '-' + ch;
  let manifest = options.manifest || null;
  let manifestError = null;
  if (!manifest) {
    try {
      manifest = await fetchManifest(root, suffix);
    } catch (err) {
      manifestError = err;
    }
  }
  const officialManifest =
    options.officialManifest !== undefined
      ? options.officialManifest
      : options.manifest
        ? null
        : await fetchOfficialManifest(repo, suffix);
  if (!manifest && !officialManifest) {
    throw manifestError || Error('Handdrawn release manifest unavailable');
  }
  if (manifest && manifest.platform && manifest.platform !== process.platform) {
    throw Error('Release manifest platform mismatch: ' + manifest.platform);
  }
  const handdrawnVersion = manifest ? manifest.version || manifest.app?.version || null : null;
  const officialVersion =
    officialManifest?.app?.version && sem(officialManifest.app.version) ? officialManifest.app.version : null;
  const officialAheadOfHanddrawn = Boolean(
    officialVersion && (!handdrawnVersion || cmp(officialVersion, handdrawnVersion) > 0),
  );
  const announcedVersion = officialAheadOfHanddrawn ? officialVersion : handdrawnVersion;
  const availableInfo = {
    version: announcedVersion,
    channel: ch,
    ...(officialAheadOfHanddrawn
      ? { source: 'official', ...(handdrawnVersion ? { handdrawnVersion } : {}) }
      : { source: 'handdrawn' }),
  };

  const v = handdrawnVersion;
  const prebuilt = Boolean(manifest?.url);
  let targetCommit = manifest?.commit || null;
  const cmpVer = v ? cmp(v, active.version) : -1;
  const sameVersionNewCommit = Boolean(manifest && cmpVer === 0 && isNewerSameVersion(manifest, active, repo, tools));
  if (!manifest || cmpVer < 0 || (cmpVer === 0 && !sameVersionNewCommit)) {
    write(path.join(root, 'available.json'), availableInfo);
    if (officialVersion && cmp(officialVersion, active.version) > 0) {
      const autoSyncStatus = json(path.join(root, 'auto-sync-status.json'), null);
      status({
        state: 'waiting-handdrawn',
        target: officialVersion,
        using: active.version,
        channel: ch,
        ...(handdrawnVersion ? { handdrawnVersion } : {}),
        ...(autoSyncStatus?.state ? { autoSyncState: autoSyncStatus.state } : {}),
        ...(autoSyncStatus?.reason ? { autoSyncReason: autoSyncStatus.reason } : {}),
      });
      // When a local dev checkout is configured, kick off detached auto-sync if idle.
      if (!options.manifest && !options.prepare) {
        const gitMarker = json(path.join(repo, '.cindy-handdrawn-git.json'), null);
        const checkoutDir = active.checkout || gitMarker?.checkout || null;
        const syncScript = checkoutDir && path.join(checkoutDir, 'scripts/handdrawn/auto-sync-upstream.cjs');
        if (syncScript && fs.existsSync(syncScript) && !fs.existsSync(path.join(root, 'auto-sync.lock'))) {
          try {
            const p = cp.spawn(node, [syncScript, ...(options.manual ? ['--manual'] : [])], {
              cwd: checkoutDir,
              detached: true,
              windowsHide: true,
              stdio: 'ignore',
            });
            p.unref();
          } catch {}
        }
      }
      return;
    }
    status({ state: 'current', version: active.version, channel: ch });
    return;
  }
  write(path.join(root, 'available.json'), availableInfo);
  if (!prebuilt && !targetCommit) {
    const ref = await (options.findTag || tag)(v, ch);
    if (!ref) {
      status({ state: 'waiting-source', version: v, using: active.version, channel: ch });
      return;
    }
    targetCommit = ref.sha;
  }
  const previousFailure = json(path.join(root, 'update-status.json'), {});
  if (
    !options.manual &&
    !options.prepare &&
    previousFailure.state === 'deferred' &&
    previousFailure.commit === targetCommit &&
    Date.now() - Date.parse(previousFailure.time) < 86400000 &&
    (!previousFailure.sharedStamp || !shared || previousFailure.sharedStamp === runtime.sharedStamp(shared))
  )
    return;
  const relative = 'releases/v' + v + '-' + crypto.randomUUID().replaceAll('-', '').slice(0, 12),
    candidate = repoOf(root, { version: v, repo: relative });
  fs.mkdirSync(candidate, { recursive: true });
  try {
    status({ state: 'preparing', target: v, using: active.version, channel: ch });
    if (options.prepare) {
      await options.prepare(candidate);
    } else if (prebuilt) {
      const env = {
        ...process.env,
        PATH: tools + ';' + path.join(process.env.SystemRoot || 'C:\\Windows', 'System32') + ';' + path.join(tools, 'git') + ';' + process.env.PATH,
        CINDY_AUTH_REGION: 'cn',
        VITE_CINDY_AUTH_REGION: 'cn',
        NODE_OPTIONS: '--max-old-space-size=10240',
        ELECTRON_SKIP_BINARY_DOWNLOAD: '',
        CI: 'true',
      };
      await preparePrebuilt(root, base, repo, candidate, manifest, tools, node, env);
      if (shared) runtime.checkShared(shared, candidate);
    } else {
      throw Error('Release manifest is missing prebuilt archive URL');
    }
    if (options.verify) await options.verify(candidate);
    else run(node, [path.join(base, 'smoke.cjs'), candidate, base], candidate, process.env, 150000);
    if (shared) runtime.checkShared(shared, candidate);
    const current = json(file);
    if (current.repo !== active.repo) throw Error('Release changed during preparation');
    write(path.join(root, 'previous.json'), active);
    write(file, {
      version: v,
      repo: relative,
      commit: targetCommit || manifest.commit || active.commit,
      ...(manifest.commitTime ? { commitTime: manifest.commitTime } : {}),
      builtAt: manifest.publishedAt || new Date().toISOString(),
      source: 'feed',
    });
    status({ state: 'ready-next-launch', version: v, channel: ch });
  } catch (e) {
    // Only this invocation's never-activated, real candidate under the dedicated releases directory.
    try {
      const parent = path.join(path.resolve(root), 'releases'),
        full = path.resolve(candidate);
      if (
        path.dirname(full) === parent &&
        fs.realpathSync.native(parent).toLowerCase() === parent.toLowerCase() &&
        !fs.lstatSync(full).isSymbolicLink() &&
        json(file).repo !== relative
      ) {
        fs.rmSync(full, { recursive: true, force: true, maxRetries: 3, retryDelay: 250 });
      }
    } catch {}
    status({
      state: 'deferred',
      using: active.version,
      target: v,
      commit: targetCommit,
      reason: e.message,
      ...(e.code === 'SHARED_SCHEMA' && shared ? { sharedStamp: runtime.sharedStamp(shared) } : {}),
    });
    throw e;
  }
}
module.exports = {
  update,
  tag,
  cmp,
  repoOf,
  channel,
  write,
  json,
  officialProfile,
  activeProfile: runtime.activeProfile,
  isIndependentProfile: runtime.isIndependentProfile,
};
if (require.main === module) {
  const root = path.resolve(process.argv[2]),
    lock = path.join(root, 'update.lock');
  let owns = false;
  (async () => {
    try {
      try {
        fs.mkdirSync(lock);
        owns = true;
      } catch {
        if (fs.existsSync(lock)) {
          const prior = json(path.join(lock, 'owner.json'), null);
          if (prior && Number.isInteger(prior.pid)) {
            try {
              process.kill(prior.pid, 0);
              return;
            } catch {}
          } else if (Date.now() - fs.statSync(lock).mtimeMs < 90000) return;
          try {
            fs.unlinkSync(path.join(lock, 'owner.json'));
          } catch {}
          try {
            fs.rmdirSync(lock);
            fs.mkdirSync(lock);
            owns = true;
          } catch {
            return;
          }
        }
      }
      write(path.join(lock, 'owner.json'), { pid: process.pid });
      const last = json(path.join(root, 'last-check.json'), {});
      if (!process.argv.includes('--manual') && Date.now() - (last.at || 0) < 300000) return;
      write(path.join(root, 'last-check.json'), { at: Date.now() });
      await update(root, __dirname, { manual: process.argv.includes('--manual') });
    } catch (e) {
      if (
        !fs.existsSync(path.join(root, 'update-status.json')) ||
        json(path.join(root, 'update-status.json')).state !== 'deferred'
      )
        write(path.join(root, 'update-status.json'), {
          state: 'deferred',
          reason: e.message,
          time: new Date().toISOString(),
        });
    } finally {
      if (owns) {
        try {
          fs.unlinkSync(path.join(lock, 'owner.json'));
          fs.rmdirSync(lock);
        } catch {}
      }
    }
  })();
}
