import assert from 'node:assert/strict';
import path from 'node:path';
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
  const bundle = path.resolve('apps/desktop/out/CindyHanddrawn-darwin-arm64/CindyHanddrawn.app');
  const plist = path.join(bundle, 'Contents/Info.plist');
  const get = key => execFileSync('/usr/libexec/PlistBuddy',['-c','Print :' + key,plist],{encoding:'utf8'}).trim();
  assert.equal(get('CFBundleIdentifier'), 'app.cindy.handdrawn.cn');
  assert.equal(get('CFBundleShortVersionString'), version);
  execFileSync('lipo',['-verify_arch','arm64',path.join(bundle,'Contents/MacOS',get('CFBundleExecutable'))]);
  execFileSync('codesign',['--verify','--deep','--strict',bundle]);
  const name = prefix + '.dmg';
  const stage = path.join(RUNNER_TEMP, 'handdrawn-dmg');
  await mkdir(stage);
  execFileSync('ditto',[bundle,path.join(stage,'CindyHanddrawn.app')]);
  execFileSync('ln',['-s','/Applications',path.join(stage,'Applications')]);
  execFileSync('hdiutil',['create','-volname','CindyHanddrawn','-srcfolder',stage,'-format','UDZO',path.join(dir,name)]);
  execFileSync('hdiutil',['verify',path.join(dir,name)]);
  app.installer = await describe(name);
} else {
  assert.equal(target,'win32-x64');
  await stat(path.resolve('apps/desktop/out/CindyHanddrawn-win32-x64/CindyHanddrawn.exe'));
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
