// Repackage the verified 0.1.157-r2 Windows runtime with the native sidebar renderer.
// node repack-windows-r5.cjs <r2.7z> <handdrawn packaging directory> <0.1.157 renderer> <0.1.158 renderer> <output.exe>
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const args = process.argv.slice(2);
if (args.length !== 5) throw Error('Expected r2 archive, handdrawn packaging directory, 0.1.157 renderer, 0.1.158 renderer, and output EXE');
const [baseline, packaging, renderer, renderer158, output] = args.map(p => path.resolve(p));
const root = path.resolve(__dirname, '../..');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
if (hash(baseline) !== '21309dc9fd680241e7d4b9a2a1590bebee4801922d80dae60ab91768d655ce36') throw Error('Expected the verified r2 payload');
if (fs.existsSync(output)) throw Error('Choose a new output file');
for (const page of [renderer, renderer158]) require('./verify-sidebar-renderer.cjs').verifySidebarRenderer(page);
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'CindyFramePackage-'));
const zip = path.join(process.env.ProgramFiles, '7-Zip/7z.exe');
const run = (exe, argv) => execFileSync(exe, argv, { cwd: work, windowsHide: true, stdio: 'inherit' });
const read = file => fs.readFileSync(file, 'utf8');
const save = (file, data) => fs.writeFileSync(path.join(work, file), data);
function replaceOnce(text, before, after) {
  if (text.split(before).length !== 2) throw Error('Unexpected r2 input: ' + before);
  return text.replace(before, () => after);
}
const page = 'seed/apps/desktop/.peach-native/renderer/main_window';
const marker = 'handdrawn-sidebar-r5.ready';
const preload = 'seed/apps/desktop/.peach-native/build/preload.js';
const launchMarker = 'seed/apps/desktop/.peach-native/launch/' + marker;
const archive = path.join(work, 'r5.7z');
try {
  fs.copyFileSync(baseline, archive);
  run(zip, ['x', '-y', baseline, 'base', preload, page + '/index.html']);
  // Retain r2's branding and other layered styles. Only the native sidebar owns motion.
  const moduleTag = /<script type="module" crossorigin src="\.\/assets\/[^"]+"><\/script>/g;
  const entry = read(path.join(renderer, 'index.html')).match(moduleTag);
  const old = read(path.join(work, page, 'index.html'));
  if (entry?.length !== 1 || old.match(moduleTag)?.length !== 1) throw Error('Unexpected renderer entry');
  const legacy = '<script defer src="./peach-signature/sidebar-session-glide.js"></script>';
  save(page + '/index.html', replaceOnce(old.replace(moduleTag, entry[0]), legacy, ''));
  const assets = path.join(renderer, 'assets');
  if (!fs.readdirSync(assets).some(f => f.endsWith('.css') && read(path.join(assets, f)).includes('peach-tail-soften'))) throw Error('Renderer lacks the native frame');
  const assetOutput = path.join(work, page, 'assets');
  fs.mkdirSync(assetOutput);
  for (const file of fs.readdirSync(assets)) fs.copyFileSync(path.join(assets, file), path.join(assetOutput, file));

  // The updater patches new official sources before compiling them.
  const source = 'apps/desktop/src/renderer/components/sidebar/';
  const patch = execFileSync('git', ['diff', '--no-ext-diff', '--relative', '3a4d0fb8', 'HEAD', '--',
    ...['Sidebar.tsx', 'handdrawnSessionFrame.ts', 'handdrawnSessionFrame.css'].map(f => source + f)], { cwd: root });
  if (!patch.includes('watchHanddrawnSessionFrame') || !patch.includes('peach-tail-soften')) throw Error('Missing sidebar source patch');
  fs.appendFileSync(path.join(work, 'base/peach.patch'), Buffer.concat([Buffer.from('\n'), patch]));
  const flamePatch = execFileSync('git', ['diff','--no-ext-diff','d3d5055e','HEAD','--',source+'UserInfoSection.tsx'], {cwd:root});
  if (!flamePatch.includes('requestUpdateBannerReveal')) throw Error('Missing flame renderer change');
  fs.appendFileSync(path.join(work, 'base/peach.patch'), flamePatch);
  require('./flame-preload.cjs')(path.join(work, preload));
  const rows = execFileSync('git', ['diff','--no-ext-diff','e78d2acd','HEAD','--',
    ...['SessionCard.tsx','SessionItem.tsx'].map(f => 'apps/desktop/src/renderer/features/cc-agent/sidebar/' + f)], {cwd:root});
  if (!rows.includes('data-peach-session-outline')) throw Error('Missing persistent selection layer');
  fs.appendFileSync(path.join(work, 'base/peach.patch'), rows);
  const noticePatch = execFileSync('git', ['diff', '--no-ext-diff', 'e1c563a5', 'HEAD', '--',
    'apps/desktop/src/renderer/hooks/useUpdateStatus.ts', 'apps/desktop/src/renderer/vite-env.d.ts',
    'apps/desktop/src/renderer/i18n/locales'], {cwd: root});
  if (!noticePatch.includes('handdrawnNotice')) throw Error('Missing passive update notice');
  fs.appendFileSync(path.join(work, 'base/peach.patch'), noticePatch);
  const statusSource = 'apps/desktop/src/renderer/features/cc-agent/';
  const statusPatch = execFileSync('git', ['diff', '--no-ext-diff', '9ff67ad0', 'HEAD', '--',
    'apps/desktop/src/renderer/components/settings/StreamFadeSection.tsx',
    ...['RunningIndicator.tsx', 'RunningStatusText.tsx', 'CCAgentSessionView.tsx', 'HanddrawnStatusMark.tsx', 'HanddrawnStatusText.tsx', 'handdrawnStatus.css']
      .map(file => statusSource + file)], { cwd: root });
  if (!statusPatch.includes('handdrawn-status-write')) throw Error('Missing hand-drawn status animation');
  fs.appendFileSync(path.join(work, 'base/peach.patch'), statusPatch);
  const usageSource = 'apps/desktop/src/renderer/components/settings/usage/';
  const usagePatch = execFileSync('git', ['diff', '--binary', '--no-ext-diff', 'b6b5bedb89', 'HEAD', '--',
    ...['UsageHistorySection.tsx', 'UsageStatRow.tsx', 'usageCharts.css', 'watercolor/'].map(file => usageSource + file)], { cwd: root });
  if (!usagePatch.includes('usage-history-paper') || !usagePatch.includes('watercolor/pigment.png')) throw Error('Missing usage history watercolor styles');
  fs.appendFileSync(path.join(work, 'base/peach.patch'), usagePatch);
  const upgradePage = 'base/renderer-158';
  fs.mkdirSync(path.join(work,upgradePage));
  fs.copyFileSync(path.join(renderer158,'index.html'),path.join(work,upgradePage,'index.html'));
  const assets158 = path.join(work, upgradePage, 'assets');
  fs.mkdirSync(assets158);
  for (const file of fs.readdirSync(path.join(renderer158, 'assets'))) {
    fs.copyFileSync(path.join(renderer158, 'assets', file), path.join(assets158, file));
  }
  const helpers = ['scheduler-selection.cjs', 'scheduler-bundles.json'];
  for (const f of helpers) fs.copyFileSync(path.join(packaging, 'windows-handdrawn', f), path.join(work, 'base', f));
  fs.mkdirSync(path.dirname(path.join(work, launchMarker)), { recursive: true });
  save(launchMarker, '5\n');
  // The offline entry can appear in the panel or the footer depending on login state.
  let boot = replaceOnce(read(path.join(work, 'base/boot.cjs')),
    "document.querySelector('[data-testid=login-local-mode]')?.offsetWidth",
    "Array.from(document.querySelectorAll('[data-testid=login-local-mode], [data-testid=login-skip-entry-slot] button')).some(el=>el.offsetWidth)");
  const seedBoot = 'seed/apps/desktop/.peach-native/launch/boot.cjs';
  boot = replaceOnce(boot, 'setInterval(update,3600000)', 'setInterval(update,300000)');
  boot = replaceOnce(boot, 'const update=()=>', 'const update=(manual=false)=>');
  boot = replaceOnce(boot, "path.join(base,'update.cjs'),root]", "path.join(base,'update.cjs'),root,...(manual===true?['--manual']:[])]");
  boot = replaceOnce(boot, 'p.unref();}finally', 'p.unref();return p;}finally');
  boot = replaceOnce(boot, "require(path.join(base,'notifications.cjs'))(root,base,exe,name);", '');
  boot = replaceOnce(boot, 'app.whenReady().then', "require(path.join(base,'flame-updates.cjs'))(root,base,desktop,exe,update);\napp.whenReady().then");
  fs.appendFileSync(path.join(work, 'base/stage.cjs'), "\nrequire('./flame-preload.cjs')(path.join(compiled,'build/preload.js'));\n");
  save('base/boot.cjs', boot);
  save(seedBoot, boot);
  fs.appendFileSync(path.join(work, 'base/stage.cjs'), "\nfs.writeFileSync(path.join(launch,'"+marker+"'),'5\\n');\n");
  // Ship the maintained updater verbatim; do not reconstruct it by editing an old binary payload.
  const bridge = ['profile.cjs', 'flame-preload.cjs', 'flame-updates.cjs', 'restart-handdrawn.cjs', 'stage-vector-extension.cjs',
    'refresh-158.cjs', 'update.cjs', 'update-runtime.cjs', 'recover-runtime.cjs'];
  for (const file of bridge) fs.copyFileSync(path.join(__dirname,file), path.join(work,'base',file));
  run(zip, ['u', '-y', '-mx=1', '-mmt=4', '-bsp0', archive, page + '/assets', page + '/index.html',
    launchMarker, seedBoot, 'base/boot.cjs', 'base/peach.patch', 'base/stage.cjs',
    preload, upgradePage, ...bridge.map(f => 'base/' + f), ...helpers.map(f => 'base/' + f)]);

  let setup = read(path.join(packaging, 'handdrawn-installer/Setup.template.cs'));
  setup = replaceOnce(setup, '"seed/apps/desktop/.peach-native/launch/handdrawn-startup-r2.ready"',
    '"seed/apps/desktop/.peach-native/launch/handdrawn-startup-r2.ready","' + launchMarker + '"');
  setup = replaceOnce(setup, 'Path.Combine(previousLaunch,"handdrawn-startup-r2.ready")',
    'Path.Combine(previousLaunch,"' + marker + '")');
  const setEdition = 'Atomic(Path.Combine(root,"edition.txt"),Edition,false);';
  setup = replaceOnce(setup, setEdition, setEdition + '\n' + [
    'var repair = new ProcessStartInfo(Path.Combine(final,"toolchain","node.exe"),Q(Path.Combine(final,"base","refresh-158.cjs"))+" "+Q(root.TrimEnd(Path.DirectorySeparatorChar)));',
    'repair.UseShellExecute=false;repair.CreateNoWindow=true;using(var proc=Process.Start(repair)){proc.WaitForExit();if(proc.ExitCode!=0)throw new IOException("更新已安装的手绘版界面失败，请重新运行安装程序。");}'
  ].join('\n'));
  save('Setup.cs', '\uFEFF' + replaceOnce(setup.replace(/^\uFEFF/, ''), '@@DIGEST@@', hash(archive)));
  const seven = path.dirname(zip);
  const csc = path.join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
  run(csc, ['/nologo', '/platform:x64', '/target:winexe', '/optimize+', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll',
    '/r:System.Web.Extensions.dll', '/r:Microsoft.CSharp.dll', '/win32icon:base/peach.ico', '/resource:r5.7z,payload',
    '/resource:' + zip + ',extractor', '/resource:' + path.join(seven, '7z.dll') + ',extractorLib', '/out:Setup.exe', 'Setup.cs']);
  fs.copyFileSync(path.join(work, 'Setup.exe'), output, fs.constants.COPYFILE_EXCL);
  console.log('Built', output, hash(output));
} finally {
  if (path.dirname(work) === path.resolve(os.tmpdir()) && path.basename(work).startsWith('CindyFramePackage-')) {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
