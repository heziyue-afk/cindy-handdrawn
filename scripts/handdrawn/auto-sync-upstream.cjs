#!/usr/bin/env node
'use strict';

/**
 * Automated upstream tracker & release publisher for Cindy Handdrawn Edition.
 *
 * Designed to run unattended on a schedule (e.g. Windows Task Scheduler every 30 min)
 * or manually via `git handdrawn-sync` / `node scripts/handdrawn/auto-sync-upstream.cjs --manual`.
 *
 * Behavior:
 * 1. Polls official Cindy CDN (`config/endpoint.json` `cdnBaseUrl`) and `handdrawn-feed`.
 * 2. Lists `makecindy/cindy` upstream tags (`v<x.y.z>-beta` / `v<x.y.z>`).
 * 3. When a newer upstream tag exists:
 *    - Runs a read-only `git merge-tree` against `origin/main` (never touches user's checkout!).
 *    - If conflicts exist -> records exact conflicting file list in `auto-sync-status.json`
 *      and skips retries until `origin/main` or the upstream tag changes.
 *    - If conflict-free -> merges in an isolated temporary git worktree, installs/hydrates deps,
 *      builds main + renderer + remote bundles, runs `verify-sidebar-renderer.cjs` + `smoke.cjs`,
 *      merges PR to `origin/main`, publishes `handdrawn-v<ver>` + `handdrawn-feed`, and triggers
 *      `base/update.cjs --manual` so the local client stages the upgrade immediately.
 * 4. When official CDN is ahead of upstream tags (tag not yet pushed) -> records
 *    `state: "waiting-upstream-tag"` with exact version so the UI and logs show why.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const DEFAULT_GH_REPO = 'heziyue-afk/cindy-handdrawn';
const UPSTREAM_REPO_URL = 'https://github.com/makecindy/cindy.git';

function sem(v) {
  return typeof v === 'string' && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(v);
}

function cmp(a, b) {
  if (!sem(a) || !sem(b)) throw Error('Invalid release version: ' + a + ' vs ' + b);
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return Math.sign(pa[i] - pb[i]);
  }
  return 0;
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    if (fallback !== undefined) return fallback;
    throw err;
  }
}

function writeAtomicJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

function parseUpstreamTags(lsRemoteOutput, channel) {
  const byVersion = new Map();
  const lines = String(lsRemoteOutput || '').split(/\r?\n/);
  for (const line of lines) {
    const match = /^([0-9a-f]{40})\s+refs\/tags\/(v(\d+\.\d+\.\d+)(?:-(beta|canary))?)(\^\{\})?$/.exec(line.trim());
    if (!match) continue;
    const [, sha, tagName, version, tagChannel, peeled] = match;
    const suffix = tagChannel || 'release';
    if (channel === 'release' && suffix === 'canary') continue;
    if (channel === 'beta' && suffix === 'canary') continue;
    const priority =
      (suffix === channel ? 10 : suffix === 'release' ? 5 : 2) + (peeled ? 1 : 0);
    const prev = byVersion.get(version);
    if (!prev || priority > prev.priority) {
      byVersion.set(version, { version, tag: tagName, sha, channel: suffix, priority });
    }
  }
  return Array.from(byVersion.values()).sort((a, b) => cmp(b.version, a.version));
}

function parseMergeTreeConflicts(stdout) {
  const conflicts = new Set();
  const lines = String(stdout || '').split(/\r?\n/);
  for (const line of lines) {
    const m = /^CONFLICT \([^)]+\): .* in (.+)$/.exec(line.trim());
    if (m) conflicts.add(m[1].trim());
  }
  if (!conflicts.size) {
    // Fallback for `--name-only` output where lines between tree OID and blank line are conflicting paths.
    for (let i = 1; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed) break;
      if (!trimmed.startsWith('Auto-merging ') && !/^[0-9a-f]{40}$/.test(trimmed)) {
        conflicts.add(trimmed);
      }
    }
  }
  return Array.from(conflicts).sort();
}

function selectSyncTarget({
  officialVersion,
  feedVersion,
  feedCommit,
  upstreamTags,
  originMain,
  isAncestor,
  publishMain = false,
}) {
  const hasOfficial = sem(officialVersion);
  const hasFeed = sem(feedVersion);

  if (hasOfficial && (!hasFeed || cmp(officialVersion, feedVersion) > 0)) {
    const exact = upstreamTags.find((t) => t.version === officialVersion);
    if (exact) {
      if (isAncestor(exact.sha, originMain)) {
        return {
          kind: 'publish-main',
          version: officialVersion,
          upstreamTag: exact.tag,
          upstreamCommit: exact.sha,
          commit: originMain,
        };
      }
      return {
        kind: 'upstream-merge',
        version: officialVersion,
        upstreamTag: exact.tag,
        upstreamCommit: exact.sha,
      };
    }

    // Official CDN is ahead of upstream tags; see if an intermediate tagged version > feedVersion exists.
    const intermediate = upstreamTags.find(
      (t) => cmp(t.version, officialVersion) < 0 && (!hasFeed || cmp(t.version, feedVersion) > 0),
    );
    if (intermediate) {
      if (isAncestor(intermediate.sha, originMain)) {
        return {
          kind: 'publish-main',
          version: intermediate.version,
          upstreamTag: intermediate.tag,
          upstreamCommit: intermediate.sha,
          commit: originMain,
          waitingOfficialVersion: officialVersion,
        };
      }
      return {
        kind: 'upstream-merge',
        version: intermediate.version,
        upstreamTag: intermediate.tag,
        upstreamCommit: intermediate.sha,
        waitingOfficialVersion: officialVersion,
      };
    }

    return {
      kind: 'waiting-upstream-tag',
      targetVersion: officialVersion,
      feedVersion: feedVersion || null,
    };
  }

  if (
    publishMain &&
    hasFeed &&
    originMain &&
    feedCommit &&
    originMain !== feedCommit &&
    isAncestor(feedCommit, originMain)
  ) {
    return {
      kind: 'publish-main',
      version: feedVersion,
      commit: originMain,
    };
  }

  return {
    kind: 'up-to-date',
    version: feedVersion || officialVersion || null,
  };
}

function shouldSkipPreviousAttempt(prevStatus, candidateKey, manual) {
  if (manual || !prevStatus || !candidateKey) return false;
  if (prevStatus.key !== candidateKey) return false;
  return ['conflict', 'build-failed', 'published'].includes(prevStatus.state);
}

function createLogger(logFile) {
  try {
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 2 * 1024 * 1024) {
      fs.renameSync(logFile, logFile + '.1');
    }
  } catch {}
  return function log(...parts) {
    const line = `[${new Date().toISOString()}] ${parts.join(' ')}`;
    console.log(line);
    try {
      fs.mkdirSync(path.dirname(logFile), { recursive: true });
      fs.appendFileSync(logFile, line + '\n');
    } catch {}
  };
}

function acquireLock(lockDir) {
  const ownerFile = path.join(lockDir, 'owner.json');
  try {
    fs.mkdirSync(lockDir);
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
    const prior = readJson(ownerFile, null);
    if (prior && Number.isInteger(prior.pid) && prior.pid > 0) {
      try {
        process.kill(prior.pid, 0);
        return false;
      } catch {}
    } else {
      try {
        if (Date.now() - fs.statSync(lockDir).mtimeMs < 90000) return false;
      } catch {}
    }
    try {
      fs.rmSync(lockDir, { recursive: true, force: true });
      fs.mkdirSync(lockDir);
    } catch {
      return false;
    }
  }
  writeAtomicJson(ownerFile, { pid: process.pid, startedAt: new Date().toISOString() });
  return true;
}

function releaseLock(lockDir) {
  try {
    fs.rmSync(lockDir, { recursive: true, force: true });
  } catch {}
}

async function fetchJson(url, timeoutMs = 30000) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CindyHanddrawn-autosync/1' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) return null;
  return res.json();
}

function resolveGitExe(tools) {
  const candidates = [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'cmd', 'git.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'ucrt64', 'bin', 'git.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'bin', 'git.exe'),
    path.join(tools, 'git', 'git.exe'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || 'git';
}

function resolveGhExe() {
  const where = cp.spawnSync('where.exe', ['gh'], { windowsHide: true, encoding: 'utf8' });
  if (where.status === 0) {
    const first = where.stdout.split(/\r?\n/).map((s) => s.trim()).find((s) => s && fs.existsSync(s));
    if (first) return first;
  }
  const direct = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'GitHub CLI', 'gh.exe');
  if (fs.existsSync(direct)) return direct;
  const managedRoot = path.join(process.env.APPDATA || '', 'Cindy', 'managed-tools', 'tools');
  if (fs.existsSync(managedRoot)) {
    for (const entry of fs.readdirSync(managedRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.startsWith('gh-')) continue;
      const pkgDir = path.join(managedRoot, entry.name);
      for (const sub of fs.readdirSync(pkgDir, { withFileTypes: true })) {
        if (!sub.isDirectory()) continue;
        const bin = path.join(pkgDir, sub.name, 'bin', 'gh.exe');
        if (fs.existsSync(bin)) return bin;
      }
    }
  }
  return 'gh';
}

async function runAutoSync(options = {}) {
  const checkout = path.resolve(options.checkout || path.resolve(__dirname, '../..'));
  const home = fs.realpathSync.native(
    options.home || path.join(process.env.LOCALAPPDATA, 'Programs/CindyHanddrawnEdition'),
  );
  const edition = fs.readFileSync(path.join(home, 'edition.txt'), 'utf8').trim();
  const base = path.join(home, 'editions', edition, 'base');
  const tools = path.resolve(base, '../toolchain');
  const node = path.join(tools, 'node.exe');
  const git = resolveGitExe(tools);
  const ghExe = resolveGhExe();
  const system32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32');
  const ghRepo = options.ghRepo || DEFAULT_GH_REPO;
  const manual = Boolean(options.manual);
  const dryRun = Boolean(options.dryRun);
  const publishMain = Boolean(options.publishMain);

  const lockDir = path.join(home, 'auto-sync.lock');
  const statusFile = path.join(home, 'auto-sync-status.json');
  const log = createLogger(path.join(home, 'auto-sync.log'));

  if (!acquireLock(lockDir)) {
    log('Another auto-sync instance holds auto-sync.lock; exiting.');
    return { skipped: 'locked' };
  }

  const updateMod = require(path.join(base, 'update.cjs'));
  const runtime = require(path.join(base, 'update-runtime.cjs'));

  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(GIT_DIR|GIT_WORK_TREE|GIT_INDEX_FILE|GIT_COMMON_DIR|GIT_PREFIX|GIT_INTERNAL_SUPER_PREFIX|PEACH_RENDER_STAGE)$/i.test(key)) {
      delete env[key];
    }
  }
  const extraPaths = [tools, system32, path.dirname(git)];
  if (path.isAbsolute(ghExe)) extraPaths.push(path.dirname(ghExe));
  Object.assign(env, {
    PATH: [...extraPaths, env.PATH].join(path.delimiter),
    CINDY_AUTH_REGION: 'cn',
    VITE_CINDY_AUTH_REGION: 'cn',
    NODE_OPTIONS: '--max-old-space-size=10240',
    ELECTRON_SKIP_BINARY_DOWNLOAD: '',
    npm_config_verify_deps_before_run: 'false',
    CI: 'true',
  });

  // Populate GITHUB_TOKEN from `gh auth token` so ripgrep/agent-binary downloads avoid 403 rate limits.
  if (!env.GITHUB_TOKEN) {
    const tok = cp.spawnSync(ghExe, ['auth', 'token'], { cwd: checkout, env, windowsHide: true, encoding: 'utf8' });
    if (tok.status === 0 && tok.stdout.trim()) env.GITHUB_TOKEN = tok.stdout.trim();
  }

  function run(exe, args, cwd, { capture = false, allowFail = false, timeout = 1500000, input } = {}) {
    const r = cp.spawnSync(exe, args, {
      cwd,
      env,
      windowsHide: true,
      encoding: 'utf8',
      timeout,
      input,
      stdio: capture ? [input !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe'] : ['ignore', 'inherit', 'inherit'],
      maxBuffer: 64 * 1024 * 1024,
    });
    if (!allowFail && (r.error || r.status !== 0)) {
      const reason = r.error?.message || r.stderr?.trim() || r.stdout?.trim() || 'exit ' + r.status;
      throw Error(path.basename(exe) + ' ' + args.slice(0, 2).join(' ') + ': ' + reason);
    }
    return r;
  }

  let worktreeDir = null;
  let branchName = null;
  let publishOutDir = null;

  try {
    const profileDir = runtime.isIndependentProfile(home)
      ? runtime.activeProfile(home)
      : updateMod.officialProfile();
    const ch = updateMod.channel(profileDir);
    const suffix = ch === 'release' ? '' : '-' + ch;

    // Ensure `upstream` remote points to makecindy/cindy.
    const hasUpstream = run(git, ['remote', 'get-url', 'upstream'], checkout, { capture: true, allowFail: true });
    if (hasUpstream.status !== 0) {
      run(git, ['remote', 'add', 'upstream', UPSTREAM_REPO_URL], checkout, { capture: true });
    }

    run(git, ['fetch', '--no-tags', 'origin', 'main'], checkout, { capture: true });
    const originMain = run(git, ['rev-parse', 'origin/main'], checkout, { capture: true }).stdout.trim();

    const feedCfg = readJson(path.join(home, 'feed-config.json'), {});
    const feedBase = (
      typeof feedCfg.feedBaseUrl === 'string' && /^https:\/\//.test(feedCfg.feedBaseUrl)
        ? feedCfg.feedBaseUrl
        : `https://github.com/${ghRepo}/releases/download/handdrawn-feed`
    ).replace(/\/$/, '');
    const feedManifest =
      (await fetchJson(`${feedBase}/manifest-win32-x64${suffix}.json?t=${Date.now()}`)) ||
      (suffix ? await fetchJson(`${feedBase}/manifest-win32-x64.json?t=${Date.now()}`) : null);

    const endpoint = readJson(path.join(checkout, 'config/endpoint.json'), {});
    const cdnBase = typeof endpoint.cdnBaseUrl === 'string' ? endpoint.cdnBaseUrl.replace(/\/$/, '') : '';
    const officialManifest = /^https:\/\//.test(cdnBase)
      ? (await fetchJson(`${cdnBase}/manifest-win32-x64${suffix}.json?t=${Date.now()}`)) ||
        (suffix ? await fetchJson(`${cdnBase}/manifest-win32-x64.json?t=${Date.now()}`) : null)
      : null;

    const officialVersion = officialManifest?.app?.version || null;
    const feedVersion = feedManifest?.version || null;
    const feedCommit = feedManifest?.commit || null;

    const lsOut = run(git, ['ls-remote', '--tags', 'upstream', 'refs/tags/v*'], checkout, { capture: true }).stdout;
    const upstreamTags = parseUpstreamTags(lsOut, ch);

    const isAncestor = (anc, desc) => {
      if (!anc || !desc) return false;
      return run(git, ['merge-base', '--is-ancestor', anc, desc], checkout, { capture: true, allowFail: true }).status === 0;
    };

    const plan = selectSyncTarget({
      officialVersion,
      feedVersion,
      feedCommit,
      upstreamTags,
      originMain,
      isAncestor,
      publishMain,
    });

    log(
      `Check complete: official=${officialVersion || 'none'}, feed=${feedVersion || 'none'} (${(feedCommit || '').slice(0, 10)}), origin/main=${originMain.slice(0, 10)}, plan=${plan.kind}`,
    );

    if (plan.kind === 'up-to-date') {
      const result = {
        time: new Date().toISOString(),
        state: 'up-to-date',
        version: plan.version,
        officialVersion,
        feedVersion,
        originMain,
      };
      writeAtomicJson(statusFile, result);
      return result;
    }

    if (plan.kind === 'waiting-upstream-tag') {
      const result = {
        time: new Date().toISOString(),
        state: 'waiting-upstream-tag',
        targetVersion: plan.targetVersion,
        officialVersion,
        feedVersion,
        originMain,
        reason: `上游仓库 makecindy/cindy 尚未发布 v${plan.targetVersion} 源码 tag`,
      };
      writeAtomicJson(statusFile, result);
      log(result.reason);
      return result;
    }

    const candidateKey = `${plan.version}:${plan.upstreamCommit || ''}:${originMain}`;
    const prevStatus = readJson(statusFile, null);
    if (shouldSkipPreviousAttempt(prevStatus, candidateKey, manual)) {
      log(`Skipping already-recorded ${prevStatus.state} for ${candidateKey}`);
      return { skipped: prevStatus.state, key: candidateKey };
    }

    if (plan.kind === 'upstream-merge') {
      const localTag = `refs/tags/upstream-${plan.upstreamTag}`;
      run(git, ['fetch', '--no-tags', 'upstream', `refs/tags/${plan.upstreamTag}:${localTag}`], checkout, {
        capture: true,
      });

      const mt = run(git, ['merge-tree', '--write-tree', '--name-only', 'origin/main', plan.upstreamCommit], checkout, {
        capture: true,
        allowFail: true,
      });
      if (mt.status !== 0) {
        const conflicts = parseMergeTreeConflicts(mt.stdout);
        const result = {
          time: new Date().toISOString(),
          state: 'conflict',
          key: candidateKey,
          targetVersion: plan.version,
          upstreamTag: plan.upstreamTag,
          upstreamCommit: plan.upstreamCommit,
          officialVersion,
          waitingOfficialVersion: plan.waitingOfficialVersion || null,
          feedVersion,
          originMain,
          conflicts,
          reason: `合并 ${plan.upstreamTag} 存在 ${conflicts.length} 个文件冲突，需手动处理后发布`,
        };
        writeAtomicJson(statusFile, result);
        log(result.reason + ': ' + conflicts.join(', '));
        return result;
      }
    }

    if (dryRun) {
      log(`Dry-run: ${plan.kind} for v${plan.version} is clean and ready to build/publish.`);
      return { dryRun: true, plan };
    }

    writeAtomicJson(statusFile, {
      time: new Date().toISOString(),
      state: 'building',
      key: candidateKey,
      targetVersion: plan.version,
      upstreamTag: plan.upstreamTag || null,
      upstreamCommit: plan.upstreamCommit || null,
      officialVersion,
      waitingOfficialVersion: plan.waitingOfficialVersion || null,
      feedVersion,
      originMain,
    });

    // Build & verify in an isolated temporary git worktree so user's checkout stays untouched.
    worktreeDir = path.join(os.tmpdir(), 'handdrawn-autosync-wt-' + Date.now());
    branchName = `auto-sync/v${plan.version}-${Date.now().toString(36)}`;
    run(git, ['worktree', 'add', '-B', branchName, worktreeDir, 'origin/main'], checkout, { capture: true });

    let mergedCommit = originMain;
    if (plan.kind === 'upstream-merge') {
      log(`Merging ${plan.upstreamTag} (${plan.upstreamCommit.slice(0, 10)}) in isolated worktree...`);
      run(
        git,
        ['merge', '--no-edit', '-m', `merge: auto-sync upstream ${plan.upstreamTag} (${plan.upstreamCommit.slice(0, 10)})`, plan.upstreamCommit],
        worktreeDir,
        { capture: true },
      );
      mergedCommit = run(git, ['rev-parse', 'HEAD'], worktreeDir, { capture: true }).stdout.trim();
    }

    // Hydrate/install dependencies into worktree.
    const active = readJson(path.join(home, 'active.json'));
    const prevRepo = updateMod.repoOf(home, active);
    const prevLock = runtime.fileHash(path.join(prevRepo, 'pnpm-lock.yaml'));
    const nextLock = runtime.fileHash(path.join(worktreeDir, 'pnpm-lock.yaml'));
    const runner = (exe, args, cwd) => run(exe, args, cwd);

    const pin = readJson(path.join(worktreeDir, 'package.json')).packageManager;
    const pmVer = /^pnpm@(\d+\.\d+\.\d+)\+sha512\.[0-9a-f]{128}$/.exec(pin)?.[1];
    const pmRoot = [path.join(worktreeDir, '.peach-pm/package'), path.join(tools, 'pnpm')].find(
      (d) => readJson(path.join(d, 'package.json'), {}).version === pmVer,
    );
    if (!pmRoot) throw Error('Pinned pnpm not found in toolchain: ' + pin);
    const pm = path.join(pmRoot, 'bin/pnpm.cjs');

    if (prevLock && nextLock && prevLock === nextLock && runtime.nativeWorks(prevRepo)) {
      log('Lockfile unchanged; hydrating node_modules and binaries from active release...');
      runtime.hydrateRuntimeFromPrevious(prevRepo, worktreeDir);
      runtime.seedAgentBinaries(checkout, worktreeDir);
      runtime.prepareNative(node, prevRepo, worktreeDir, env, runner);
    } else {
      log('Lockfile changed; installing dependencies via cached store...');
      runtime.seedAgentBinaries(prevRepo, worktreeDir);
      runtime.seedAgentBinaries(checkout, worktreeDir);
      runtime.seedRg(prevRepo, worktreeDir);
      runtime.installDeps(node, pm, home, worktreeDir, env, runner);
      runtime.ensureRg(node, pm, worktreeDir, env, runner);
      runtime.prepareNative(node, prevRepo, worktreeDir, env, runner);
    }

    log('Building remote bundles, main, renderer, stage, and running smoke test...');
    run(node, [pm, '--filter', 'desktop', 'run', 'build:remote-bundles'], worktreeDir);

    const deskPkgPath = path.join(worktreeDir, 'apps/desktop/package.json');
    const origDeskPkg = fs.readFileSync(deskPkgPath, 'utf8');
    try {
      const parsedPkg = JSON.parse(origDeskPkg);
      fs.writeFileSync(deskPkgPath, JSON.stringify({ ...parsedPkg, version: plan.version }, null, 2) + '\n');
      run(node, [path.join(base, 'build-main.cjs'), worktreeDir], worktreeDir);
      run(node, [path.join(base, 'build-renderer.cjs'), worktreeDir], worktreeDir);
      run(node, [path.join(base, 'stage.cjs'), worktreeDir], worktreeDir);
      run(
        node,
        [
          path.join(worktreeDir, 'scripts/handdrawn/verify-sidebar-renderer.cjs'),
          path.join(worktreeDir, 'apps/desktop/.peach-native/renderer/main_window'),
        ],
        worktreeDir,
      );
      run(node, [path.join(base, 'smoke.cjs'), worktreeDir, base], worktreeDir);
    } finally {
      fs.writeFileSync(deskPkgPath, origDeskPkg);
    }

    // If we merged upstream, push branch and merge PR to origin/main (preserving upstream ancestry).
    let publishedCommit = mergedCommit;
    if (plan.kind === 'upstream-merge') {
      // Backfill any missing promisor blobs from upstream so git-lfs pre-push never fails.
      const missingOut = run(git, ['rev-list', '--objects', '--missing=print', 'origin/main..HEAD'], worktreeDir, {
        capture: true,
      }).stdout;
      const missing = missingOut
        .split(/\r?\n/)
        .filter((l) => l.startsWith('?'))
        .map((l) => l.slice(1).trim())
        .filter(Boolean);
      for (let i = 0; i < missing.length; i += 500) {
        const chunk = missing.slice(i, i + 500).join('\n') + '\n';
        run(
          git,
          ['-c', 'fetch.negotiationAlgorithm=noop', 'fetch', '--no-tags', '--no-write-fetch-head', '--stdin', 'upstream'],
          worktreeDir,
          { capture: true, input: chunk },
        );
      }

      run(git, ['push', '-u', 'origin', branchName], worktreeDir, { capture: true });
      const prUrl = run(
        ghExe,
        [
          'pr',
          'create',
          '-R',
          ghRepo,
          '--base',
          'main',
          '--head',
          branchName,
          '--title',
          `feat(sync): auto-sync upstream ${plan.upstreamTag} (${plan.upstreamCommit.slice(0, 10)})`,
          '--body',
          `Automated conflict-free sync with upstream \`${plan.upstreamTag}\` (\`${plan.upstreamCommit}\`).\n\nVerified with \`build-main.cjs\`, \`build-renderer.cjs\`, \`stage.cjs\`, \`verify-sidebar-renderer.cjs\`, and \`smoke.cjs\` (\`version: ${plan.version}\`, \`ink: true\`).`,
        ],
        worktreeDir,
        { capture: true },
      ).stdout.trim();
      run(ghExe, ['pr', 'merge', prUrl, '-R', ghRepo, '--merge', '--delete-branch'], worktreeDir, { capture: true });
      run(git, ['fetch', '--no-tags', 'origin', 'main'], checkout, { capture: true });
      publishedCommit = run(git, ['rev-parse', 'origin/main'], checkout, { capture: true }).stdout.trim();
    }

    const commitTime = run(git, ['show', '-s', '--format=%cI', publishedCommit], checkout, { capture: true }).stdout.trim();
    publishOutDir = path.join(os.tmpdir(), 'handdrawn-autosync-pub-' + Date.now());
    const publishArgs = [
      path.join(worktreeDir, 'scripts/handdrawn/publish-release.cjs'),
      '--repo',
      worktreeDir,
      '--version',
      plan.version,
      '--commit',
      publishedCommit,
      ...(commitTime ? ['--commit-time', commitTime] : []),
      ...(plan.upstreamCommit ? ['--upstream', plan.upstreamCommit] : []),
      '--channel',
      ch,
      '--gh-repo',
      ghRepo,
      '--out',
      publishOutDir,
    ];
    run(node, publishArgs, worktreeDir);

    const publishedResult = {
      time: new Date().toISOString(),
      state: 'published',
      key: candidateKey,
      version: plan.version,
      commit: publishedCommit,
      upstreamTag: plan.upstreamTag || null,
      upstreamCommit: plan.upstreamCommit || null,
      officialVersion,
      waitingOfficialVersion: plan.waitingOfficialVersion || null,
    };
    writeAtomicJson(statusFile, publishedResult);
    log(`Successfully published handdrawn-v${plan.version} (${publishedCommit.slice(0, 10)})`);

    // Trigger local Handdrawn client updater immediately so this machine stages the new release right away.
    try {
      run(node, [path.join(base, 'update.cjs'), home, '--manual'], home, { allowFail: true });
    } catch {}

    return publishedResult;
  } catch (err) {
    const prev = readJson(statusFile, {});
    const failed = {
      time: new Date().toISOString(),
      state: 'build-failed',
      key: prev.key || null,
      targetVersion: prev.targetVersion || null,
      upstreamTag: prev.upstreamTag || null,
      upstreamCommit: prev.upstreamCommit || null,
      reason: err.message,
    };
    writeAtomicJson(statusFile, failed);
    log('Auto-sync failed:', err.message);
    throw err;
  } finally {
    if (publishOutDir) fs.rmSync(publishOutDir, { recursive: true, force: true });
    if (worktreeDir) {
      try {
        cp.spawnSync(git, ['worktree', 'remove', '--force', worktreeDir], { cwd: checkout, env, windowsHide: true });
      } catch {}
      try {
        fs.rmSync(worktreeDir, { recursive: true, force: true });
      } catch {}
    }
    if (branchName) {
      try {
        cp.spawnSync(git, ['branch', '-D', branchName], { cwd: checkout, env, windowsHide: true });
      } catch {}
    }
    releaseLock(lockDir);
  }
}

module.exports = {
  sem,
  cmp,
  parseUpstreamTags,
  parseMergeTreeConflicts,
  selectSyncTarget,
  shouldSkipPreviousAttempt,
  runAutoSync,
};

if (require.main === module) {
  const args = process.argv.slice(2);
  runAutoSync({
    manual: args.includes('--manual'),
    dryRun: args.includes('--dry-run'),
    publishMain: args.includes('--publish-main'),
  }).catch((err) => {
    console.error('[auto-sync]', err.message);
    process.exitCode = 1;
  });
}
