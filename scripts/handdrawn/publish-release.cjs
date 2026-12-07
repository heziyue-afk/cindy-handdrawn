#!/usr/bin/env node
'use strict';

/**
 * Build a clean prebuilt Handdrawn Cindy Windows x64 release archive from a compiled
 * release directory, publish it to GitHub Releases on heziyue-afk/cindy-handdrawn,
 * and update the rolling `handdrawn-feed` manifests (`manifest-win32-x64.json` and
 * `manifest-win32-x64-beta.json`).
 *
 * Usage:
 *   node scripts/handdrawn/publish-release.cjs --repo <built-release-dir> --version 0.1.163 --commit <sha> [--channel beta] [--gh-repo heziyue-afk/cindy-handdrawn] [--skip-upload]
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const cp = require('node:child_process');

function arg(name, fallback = null) {
  const idx = process.argv.indexOf('--' + name);
  if (idx < 0 || idx + 1 >= process.argv.length) return fallback;
  return process.argv[idx + 1];
}

const builtRepo = path.resolve(arg('repo') || process.cwd());
const version = arg('version');
const commit = arg('commit');
const commitTimeArg = arg('commit-time', '');
const upstream = arg('upstream', '');
const channel = arg('channel', 'beta');
const ghRepo = arg('gh-repo', 'heziyue-afk/cindy-handdrawn');
const skipUpload = process.argv.includes('--skip-upload');
const outDir = path.resolve(arg('out') || path.join(os.tmpdir(), 'handdrawn-publish-' + Date.now()));

if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  throw Error('Missing or invalid --version (expected x.y.z)');
}
if (!commit || !/^[0-9a-f]{7,40}$/i.test(commit)) {
  throw Error('Missing or invalid --commit');
}

function run(exe, args, cwd) {
  const r = cp.spawnSync(exe, args, { cwd, windowsHide: true, stdio: 'inherit', timeout: 600000 });
  if (r.error || r.status !== 0) {
    throw Error(path.basename(exe) + ' ' + args[0] + ' failed: ' + (r.error?.message || r.status));
  }
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function copyInto(stage, rel, filter) {
  const src = path.join(builtRepo, rel);
  if (!fs.existsSync(src)) return;
  const dst = path.join(stage, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true, dereference: false, ...(filter ? { filter } : {}) });
}

function copyWorkspaceManifests(stage) {
  const skip = new Set(['node_modules', '.peach-native', '.git', 'dist', 'build', 'ios', 'android']);
  function walk(relDir, depth) {
    const abs = path.join(builtRepo, relDir);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      if (entry.isFile() && entry.name === 'package.json') {
        copyInto(stage, path.join(relDir, entry.name));
      } else if (entry.isDirectory() && depth < 4 && !skip.has(entry.name)) {
        walk(path.join(relDir, entry.name), depth + 1);
      }
    }
  }
  for (const group of ['apps', 'packages']) walk(group, 0);
}

fs.mkdirSync(outDir, { recursive: true });
const stage = path.join(outDir, 'stage');
fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });

// Core prebuilt app + runtime metadata (no node_modules, no git history, no source compilation needed on client)
for (const rel of [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  '.npmrc',
  'config',
  'dependency-patches',
  'scripts',
  'apps/desktop/package.json',
  'apps/desktop/.peach-native',
  'apps/desktop/drizzle',
  'apps/desktop/resources',
  'apps/ripgrep-bin/win32-x64',
]) {
  copyInto(stage, rel);
}
copyInto(stage, 'tools', (src) => {
  const norm = src.replaceAll('\\', '/');
  return !norm.includes('/tools/codex-package/updates') && !/\.(exe|zip|tar\.gz|tgz)$/i.test(norm);
});
copyWorkspaceManifests(stage);

// Stamp exact release version into desktop + launch manifests
const deskPkgPath = path.join(stage, 'apps/desktop/package.json');
const deskPkg = JSON.parse(fs.readFileSync(deskPkgPath, 'utf8'));
deskPkg.version = version;
fs.writeFileSync(deskPkgPath, JSON.stringify(deskPkg, null, 2) + '\n');

const launchPkgPath = path.join(stage, 'apps/desktop/.peach-native/launch/package.json');
if (fs.existsSync(launchPkgPath)) {
  const launchPkg = JSON.parse(fs.readFileSync(launchPkgPath, 'utf8'));
  launchPkg.version = version;
  fs.writeFileSync(launchPkgPath, JSON.stringify(launchPkg, null, 2) + '\n');
}

const archiveName = `cindy-handdrawn-${version}-win32-x64.tar.gz`;
const archivePath = path.join(outDir, archiveName);
const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
console.log('[publish] Packing prebuilt archive:', archivePath);
run(tar, ['-czf', archivePath, '-C', stage, '.'], outDir);
fs.rmSync(stage, { recursive: true, force: true });

const archiveSha = sha256File(archivePath);
const archiveSize = fs.statSync(archivePath).size;
const lockHash = sha256File(path.join(builtRepo, 'pnpm-lock.yaml'));
const releaseTag = `handdrawn-v${version}`;
const archiveUrl = `https://github.com/${ghRepo}/releases/download/${releaseTag}/${archiveName}`;

let commitTime = commitTimeArg;
if (!commitTime && fs.existsSync(path.join(builtRepo, '.git'))) {
  const gitRes = cp.spawnSync('git', ['show', '-s', '--format=%cI', commit], {
    cwd: builtRepo,
    windowsHide: true,
    encoding: 'utf8',
  });
  if (gitRes.status === 0 && gitRes.stdout.trim()) commitTime = gitRes.stdout.trim();
}

const manifest = {
  version,
  commit,
  ...(commitTime ? { commitTime } : {}),
  ...(upstream ? { upstream } : {}),
  platform: 'win32',
  arch: 'x64',
  channel,
  archive: archiveName,
  url: archiveUrl,
  sha256: archiveSha,
  size: archiveSize,
  lockHash,
  publishedAt: new Date().toISOString(),
};

const manifestBetaPath = path.join(outDir, 'manifest-win32-x64-beta.json');
const manifestStablePath = path.join(outDir, 'manifest-win32-x64.json');
fs.writeFileSync(manifestBetaPath, JSON.stringify({ ...manifest, channel: 'beta' }, null, 2) + '\n');
fs.writeFileSync(manifestStablePath, JSON.stringify({ ...manifest, channel: 'release' }, null, 2) + '\n');

console.log('[publish] Archive ready:', archiveName, (archiveSize / 1024 / 1024).toFixed(1) + ' MB', 'sha256=' + archiveSha.slice(0, 12));

if (!skipUpload) {
  const exists = (tagName) =>
    cp.spawnSync('gh', ['release', 'view', tagName, '-R', ghRepo], { windowsHide: true, stdio: 'ignore' }).status === 0;

  if (exists(releaseTag)) {
    run('gh', ['release', 'upload', releaseTag, archivePath, '--clobber', '-R', ghRepo], outDir);
  } else {
    run(
      'gh',
      [
        'release',
        'create',
        releaseTag,
        archivePath,
        '--title',
        `Cindy 手绘版 ${version} · Windows x64`,
        '--notes',
        `Prebuilt Windows x64 Handdrawn Cindy ${version} (commit ${commit.slice(0, 10)}).`,
        '-R',
        ghRepo,
      ],
      outDir,
    );
  }

  const feedTag = 'handdrawn-feed';
  const assets = channel === 'release' ? [manifestStablePath, manifestBetaPath] : [manifestBetaPath, manifestStablePath];
  if (exists(feedTag)) {
    run('gh', ['release', 'upload', feedTag, ...assets, '--clobber', '-R', ghRepo], outDir);
  } else {
    run(
      'gh',
      [
        'release',
        'create',
        feedTag,
        ...assets,
        '--title',
        'Cindy 手绘版自动更新清单 (handdrawn-feed)',
        '--notes',
        'Rolling update manifests for independent Cindy Handdrawn Edition auto-updates.',
        '-R',
        ghRepo,
      ],
      outDir,
    );
  }
  console.log('[publish] Published release', releaseTag, 'and updated', feedTag);
}
