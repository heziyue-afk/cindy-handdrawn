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
  if (!fs.existsSync(f)) return fb;
  return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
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
async function update(root, base, options = {}) {
  const file = path.join(root, 'active.json'),
    active = json(file),
    repo = repoOf(root, active);
  const tools = path.join(path.dirname(base), 'toolchain'),
    node = path.join(tools, 'node.exe'),
    git = path.join(tools, 'git', 'git.exe');
  const status = (msg) =>
    write(path.join(root, 'update-status.json'), { time: new Date().toISOString(), ...msg });
  const profile = options.profile || officialProfile();
  const shared = options.sharedProfile || path.join(process.env.APPDATA, 'Cindy');
  const ch = channel(profile),
    suffix = ch === 'release' ? '' : '-' + ch;
  const cdn = JSON.parse(fs.readFileSync(path.join(repo, 'config', 'endpoint.json'))).cdnBaseUrl;
  if (!/^https:\/\//.test(cdn)) throw Error('Invalid upstream feed');
  const manifest =
    options.manifest ||
    (await (
      await get(cdn.replace(/\/$/, '') + '/manifest-win32-x64' + suffix + '.json?t=' + Date.now())
    ).json());
  const v = manifest.app?.version;
  if (cmp(v, active.version) <= 0) {
    write(path.join(root, 'available.json'), { version: v, channel: ch });
    status({ state: 'current', version: active.version, channel: ch });
    return;
  }
  write(path.join(root, 'available.json'), { version: v, channel: ch });
  const ref = await (options.findTag || tag)(v, ch);
  if (!ref) {
    status({ state: 'waiting-source', version: v, using: active.version, channel: ch });
    return;
  }
  const previousFailure = json(path.join(root, 'update-status.json'), {});
  if (
    !options.manual &&
    !options.prepare &&
    previousFailure.state === 'deferred' &&
    previousFailure.commit === ref.sha &&
    Date.now() - Date.parse(previousFailure.time) < 86400000 &&
    (!previousFailure.sharedStamp || previousFailure.sharedStamp === runtime.sharedStamp(shared))
  )
    return;
  const relative = 'releases/v' + v + '-' + crypto.randomUUID().replaceAll('-', '').slice(0, 12),
    candidate = repoOf(root, { version: v, repo: relative });
  fs.mkdirSync(candidate, { recursive: true });
  try {
    status({ state: 'preparing', target: v, using: active.version, channel: ch });
    if (options.prepare) {
      await options.prepare(candidate);
    } else {
      const archive = path.join(candidate, 'upstream.tar.gz'),
        archiveUrl = 'https://codeload.github.com/makecindy/cindy/tar.gz/' + ref.sha;
      const curl = path.join(process.env.SystemRoot, 'System32', 'curl.exe');
      if (fs.existsSync(curl))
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
            archive,
            archiveUrl,
          ],
          candidate,
          process.env,
          1220000,
        );
      else {
        const res = await get(archiveUrl, { timeout: 1200000 });
        await require('stream/promises').pipeline(
          require('stream').Readable.fromWeb(res.body),
          fs.createWriteStream(archive, { flags: 'wx' }),
        );
      }
      const env = {
        ...process.env,
        PATH: tools + ';' + path.join(tools, 'git') + ';' + process.env.PATH,
        CINDY_AUTH_REGION: 'cn',
        VITE_CINDY_AUTH_REGION: 'cn',
        NODE_OPTIONS: '--max-old-space-size=10240',
        ELECTRON_SKIP_BINARY_DOWNLOAD: '',
        CI: 'true',
      };
      run(
        path.join(process.env.SystemRoot, 'System32', 'tar.exe'),
        ['-xzf', archive, '--strip-components', '1', '-C', candidate],
        candidate,
        env,
      );
      fs.unlinkSync(archive);
      runtime.checkShared(shared, candidate);
      await require('./stage-vector-extension.cjs')(candidate, repo, ref.sha);
      const pat = path.join(base, 'peach.patch');
      run(git, ['--no-optional-locks', 'apply', '--ignore-space-change', '--check', pat], candidate, env);
      run(git, ['apply', '--ignore-space-change', pat], candidate, env);
      const pkg = path.join(candidate, 'apps/desktop/package.json'),
        p = json(pkg);
      p.version = v;
      fs.writeFileSync(pkg, JSON.stringify(p, null, 2) + '\n');
      const pin = json(path.join(candidate, 'package.json')).packageManager;
      if (!/^pnpm@\d+\.\d+\.\d+\+sha512\.[0-9a-f]{128}$/.test(pin))
        throw Error('Unsupported package-manager pin');
      let pm = path.join(tools, 'pnpm', 'bin', 'pnpm.cjs');
      if (json(path.join(tools, 'pnpm', 'package.json')).version !== pin.split('@')[1].split('+')[0]) {
        const ver = pin.split('@')[1].split('+')[0],
          bytes = Buffer.from(
            await (await get('https://registry.npmjs.org/pnpm/-/pnpm-' + ver + '.tgz')).arrayBuffer(),
          );
        if (crypto.createHash('sha512').update(bytes).digest('hex') !== pin.split('sha512.')[1])
          throw Error('pnpm integrity mismatch');
        const pmDir = path.join(candidate, '.peach-pm');
        fs.mkdirSync(pmDir);
        const tar = path.join(pmDir, 'pm.tgz');
        fs.writeFileSync(tar, bytes);
        run(
          path.join(process.env.SystemRoot, 'System32', 'tar.exe'),
          ['-xzf', tar, '--strip-components', '1', '-C', pmDir],
          candidate,
          env,
        );
        pm = path.join(pmDir, 'bin/pnpm.cjs');
      }
      runtime.seedRg(repo, candidate);
      runtime.installDeps(node, pm, root, candidate, env, run);
      runtime.ensureRg(node, pm, candidate, env, run);
      run(node, [pm, '--filter', 'desktop', 'run', 'build:remote-bundles'], candidate, env);
      runtime.prepareNative(node, repo, candidate, env, run);
      for (const f of ['build-main.cjs', 'build-renderer.cjs', 'stage.cjs'])
        run(node, [path.join(base, f), candidate], candidate, env);
    }
    if (options.verify) await options.verify(candidate);
    else run(node, [path.join(base, 'smoke.cjs'), candidate, base], candidate, process.env, 150000);
    runtime.checkShared(shared, candidate); // Recheck after a long build, just before publishing.
    const current = json(file);
    if (current.repo !== active.repo) throw Error('Release changed during preparation');
    write(path.join(root, 'previous.json'), active);
    write(file, { version: v, repo: relative, commit: ref.sha });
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
      commit: ref.sha,
      reason: e.message,
      ...(e.code === 'SHARED_SCHEMA' ? { sharedStamp: runtime.sharedStamp(shared) } : {}),
    });
    throw e;
  }
}
module.exports = { update, tag, cmp, repoOf, channel, write, json, officialProfile };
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
