import assert from 'node:assert/strict';
import path from 'node:path';
import { extractFile, listPackage } from '@electron/asar';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const { RELEASE_CHANNEL: channel, DESKTOP_TARGET: target, DESKTOP_VERSION: version, RUNNER_TEMP } = process.env;
assert.ok(['stable','beta'].includes(channel) && /^\d+\.\d+\.\d+$/.test(version));
assert.equal(target, process.platform + '-' + process.arch);
const source = path.resolve('apps/desktop/release/ci-artifacts/cn', version, target);
const info = JSON.parse(await readFile(path.join(source, 'build-info.json'), 'utf8'));
assert.equal(info.commitSha, execFileSync('git', ['rev-parse','HEAD'], {encoding:'utf8'}).trim());
assert.equal(info.version, version);
const index = JSON.parse(await readFile(path.join(RUNNER_TEMP, 'desktop-package', 'desktop-package-index.json'), 'utf8'));
assert.equal(index.appName, 'CindyHanddrawn');
assert.equal(index.commit, info.commitSha);
assert.equal(index.target, target);
assert.equal(index.version, version);
assert.equal(index.entry.root, path.basename(index.entry.root));
const packaged = path.resolve('apps/desktop/out', index.entry.root);
execFileSync(process.execPath, ['apps/desktop/scripts/smoke-packaged.mjs', '--app-name=' + index.appName, '--out-dir=' + packaged], { stdio: 'inherit' });
const dir = path.join(RUNNER_TEMP, 'handdrawn-assets');
await mkdir(dir, {recursive:true});
const tag = `desktop-${channel}-v${version}`;
const prefix = `cindy-handdrawn-${version}-${target}`;
const app = { version };
async function describe(name) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path.join(dir, name))) hash.update(chunk);
  return {file: tag + '/' + name, sha256: hash.digest('hex'), size: (await stat(path.join(dir, name))).size};
}
if (target === 'darwin-arm64') {
  const bundle = path.join(packaged, 'CindyHanddrawn.app');
  const plist = path.join(bundle, 'Contents/Info.plist');
  const get = key => execFileSync('/usr/libexec/PlistBuddy',['-c','Print :' + key,plist],{encoding:'utf8'}).trim();
  assert.equal(get('CFBundleIdentifier'), 'app.cindy.handdrawn.cn');
  assert.equal(get('CFBundleShortVersionString'), version);
  assert.equal(get('CFBundleExecutable'), index.appName);
  const helperBase = get('CFBundleName');
  assert.equal(helperBase, index.appName);
  await stat(path.join(bundle, 'Contents/Frameworks', helperBase + ' Helper.app/Contents/MacOS', helperBase + ' Helper'));
  assert.equal(get('CFBundleDisplayName'), 'Cindy 手绘版');
  const resources = path.join(bundle, 'Contents/Resources');
  const archive = path.join(resources, 'app.asar');
  const entries = listPackage(archive).map(entry => entry.replace(/^[/\\]+/, '').replaceAll('\\','/'));
  const renderer = entries.find(entry => entry.endsWith('/renderer/main_window/index.html'));
  assert.ok(renderer && extractFile(archive, renderer).toString().includes('<title>Cindy 手绘版</title>'));
  for (const art of ['cindy-portrait', 'cindy-portrait-cutout', 'sign-light', 'sign-dark', 'sign-light-write', 'sign-dark-write']) {
    const ext = art.startsWith('sign-') ? 'svg' : 'png';
    const source = await readFile(`apps/desktop/src/renderer/assets/handdrawn/${art}.${ext}`);
    assert.ok(entries.some(entry => path.basename(entry).startsWith(art + '-') && entry.endsWith('.' + ext)
      && extractFile(archive, entry).equals(source)), `Missing Windows artwork in packaged renderer: ${art}`);
  }
  const iconFile = get('CFBundleIconFile').replace(/(?:\.icns)?$/, '.icns');
  const appIcon = await readFile(path.join(resources, iconFile));
  assert.ok(appIcon.equals(await readFile('apps/desktop/resources/icon.icns')), 'Finder app icon');
  assert.ok((await readFile(path.join(resources, 'icon-dock.png'))).equals(
    await readFile('apps/desktop/resources/icon-dock.png')), 'Dock icon');
  for (const file of ['handdrawn-status.png', 'handdrawn-status-controlled.png', 'handdrawn-status-dark.png', 'handdrawn-status-dark-controlled.png', 'wordmark-light.png', 'wordmark-dark.png']) {
    assert.ok((await readFile(path.join(resources, 'tools/menubar', file))).equals(await readFile('apps/desktop/native/menubar/' + file)));
  }
  const { verifyMacAppArch } = await import('../../apps/desktop/scripts/ci/lib.mjs');
  verifyMacAppArch(bundle, 'arm64');
  execFileSync('codesign',['--verify','--deep','--strict',bundle]);
  const name = prefix + '.dmg';
  const stage = path.join(RUNNER_TEMP, 'handdrawn-dmg');
  await mkdir(stage);
  execFileSync('ditto',[bundle,path.join(stage,'CindyHanddrawn.app')]);
  execFileSync('ln',['-s','/Applications',path.join(stage,'Applications')]);
  const scratchImage = path.join(RUNNER_TEMP, 'handdrawn-volume.dmg');
  const mount = path.join(RUNNER_TEMP, 'handdrawn-mount');
  const dmg = path.join(dir, name);
  await writeFile(path.join(stage, '.VolumeIcon.icns'), appIcon);
  execFileSync('hdiutil', ['create', '-volname', 'Cindy 手绘版', '-fs', 'HFS+', '-srcfolder', stage,
    '-format', 'UDRW', scratchImage]);
  async function attach(image, mode) {
    await mkdir(mount, { recursive: true });
    execFileSync('hdiutil', ['attach', mode, '-nobrowse', '-noautoopen', '-mountpoint', mount, image]);
  }
  const detach = () => execFileSync('hdiutil', ['detach', mount]);
  await attach(scratchImage, '-readwrite');
  try {
    execFileSync('xcrun', ['SetFile', '-a', 'C', mount]);
  } finally {
    detach();
  }
  execFileSync('hdiutil', ['convert', scratchImage, '-format', 'UDZO', '-o', dmg]);
  execFileSync('hdiutil', ['verify', dmg]);
  await attach(dmg, '-readonly');
  try {
    assert.equal(execFileSync('xcrun', ['GetFileInfo', '-aC', mount], { encoding: 'utf8' }).trim(), '1');
    assert.ok((await readFile(path.join(mount, '.VolumeIcon.icns'))).equals(appIcon), 'Finder volume icon');
    assert.ok((await readFile(path.join(mount, 'CindyHanddrawn.app/Contents/Resources', iconFile)))
      .equals(appIcon), 'application icon on the released DMG');
  } finally {
    detach();
  }
  app.installer = await describe(name);
} else {
  assert.equal(target,'win32-x64');
  await stat(path.join(packaged, 'CindyHanddrawn.exe'));
  for (const [role, suffix] of [['installer','-Setup.exe'],['hotfix','-hotfix.zip']]) {
    const original = info.files.find(asset => asset.role === role);
    assert.ok(original && path.basename(original.name) === original.name);
    await copyFile(path.join(source,original.name),path.join(dir,prefix+suffix));
    app[role] = await describe(prefix+suffix);
    assert.equal(app[role].sha256,original.sha256);
  }
}
const manifestName = (target === 'win32-x64' ? 'desktop-' : '') + 'manifest-' + target + (channel === 'beta' ? '-beta' : '') + '.json';
await writeFile(path.join(dir,manifestName),JSON.stringify({product:'cindy-handdrawn-desktop',platform:target,channel,commit:info.commitSha,app},null,2)+'\n');
