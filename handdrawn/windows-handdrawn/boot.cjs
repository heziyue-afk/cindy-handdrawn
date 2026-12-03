const {app,nativeImage,shell}=require('electron'),fs=require('fs'),path=require('path');
const {configureProfile}=require('./profile.cjs');
configureProfile(app);
const desktop=path.resolve(__dirname,'../..'),started=Date.now(),receipt=process.env.CINDY_HANDDRAWN_RECEIPT;
app.setAppPath(desktop);
const id='Cindy.Handdrawn.Desktop',dir=path.dirname(receipt),exe=path.join(dir,'CindyHanddrawn.exe'),png=path.join(dir,'peach.png'),name='Cindy 手绘版';
const restartArgs = process.env.CINDY_HANDDRAWN_PROFILE_MODE === 'independent' ? ' --independent' : '';
app.on('browser-window-created',(_e,w)=>{
 let observed=false; const check=async()=>{if(w.isDestroyed())return;try{const uri=w.webContents.getURL();if(!uri.startsWith('file:')||!uri.includes('main_window/index.html'))return;
 const r=await w.webContents.executeJavaScript("({theme:document.documentElement.dataset.theme,hand:!!document.getElementById('cindy-peach-interactions'),buttons:document.querySelectorAll('button').length})");
 if(process.env.CINDY_HANDDRAWN_QA==='1')fs.writeFileSync(path.join(dir,'render.json'),JSON.stringify({visible:w.isVisible(),...r}));
 if(w.isVisible()&&r.buttons>2){const im=nativeImage.createFromPath(png);if(!im.isEmpty())w.setIcon(im);if(fs.existsSync(exe))w.setAppDetails({appId:id,relaunchCommand:'"'+exe+'"'+restartArgs,relaunchDisplayName:name,appIconPath:exe,appIconIndex:0});if(w.getTitle()==='Cindy')w.setTitle(name);
 fs.writeFileSync(receipt,JSON.stringify({pid:process.pid,version:app.getVersion(),profile:path.basename(app.getPath('userData')),visible:true,file:true,icon:!im.isEmpty(),elapsed:Date.now()-started,...r}));
 if(r.hand)observed=true;
 }}catch{}};
 const tick=setInterval(()=>{if(w.isDestroyed()||observed||Date.now()-started>90000){clearInterval(tick);return}void check()},650);tick.unref();
 w.on('page-title-updated',(event,title)=>{if(title==='Cindy'){event.preventDefault();w.setTitle(name)}});
});
app.whenReady().then(()=>{for(const d of [app.getPath('desktop'),path.join(app.getPath('appData'),'Microsoft','Windows','Start Menu','Programs')]){const f=path.join(d,name+'.lnk');if(fs.existsSync(f)&&shell.readShortcutLink(f).target.toLowerCase()===exe.toLowerCase())shell.writeShortcutLink(f,'update',{target:exe,appUserModelId:id,icon:exe,iconIndex:0})}}).catch(()=>{});
function watchOfficialReleases() {
  try {
    const sourceRoot = fs.readFileSync(path.join(dir, 'source.txt'), 'utf8').trim();
    const script = path.join(sourceRoot, 'windows-handdrawn', 'notify-release.ps1');
    const powershell = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const repo = path.resolve(desktop, '../..');
    const child = require('node:child_process').spawn(powershell, [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-File', script,
      '-Repository', repo, '-OwnerProcessId', String(process.pid)
    ], { windowsHide: true, stdio: 'ignore' });
    child.on('error', err => console.warn('Handdrawn update notification:', err.message));
    child.unref();
  } catch (err) { console.warn('Handdrawn update notification:', err.message); }
}
function offerPreparedUpdate() {
  const { BrowserWindow, dialog } = require('electron');
  const { spawn } = require('node:child_process');
  let offered;
  async function check() {
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows().find(w => w.isVisible());
    if (!win || !win.isVisible()) return;
    const next = fs.readFileSync(path.join(dir, 'version.txt'), 'utf8').trim();
    const repo = fs.readFileSync(path.join(dir, 'ready.txt'), 'utf8').trim();
    if (!/^\d+\.\d+\.\d+$/.test(next) || next === app.getVersion() || offered === next ||
        JSON.parse(fs.readFileSync(path.join(repo, 'apps/desktop/package.json'), 'utf8')).version !== next ||
        path.resolve(repo) === path.resolve(desktop, '../..')) return;
    offered = next;
    const answer = await dialog.showMessageBox(win, {
      type: 'info', title: name, message: '手绘版 ' + next + ' 已准备好',
      detail: '新版已通过手绘主题检查。可以现在重启，也可以继续使用，稍后完全退出再打开。',
      buttons: ['稍后', '重启手绘版'], defaultId: 0, cancelId: 0
    });
    if (answer.response !== 1) return;
    const ps = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
    // Wait for this instance to release the profile before starting its replacement.
    const child = spawn(ps, ['-NoProfile', '-NonInteractive', '-Command',
      'Wait-Process -Id ' + process.pid + ' -ErrorAction SilentlyContinue; if ($env:CINDY_HANDDRAWN_PROFILE_MODE -eq "independent") { Start-Process -FilePath $env:CINDY_HANDDRAWN_LAUNCHER -ArgumentList "--independent" -WindowStyle Hidden } else { Start-Process -FilePath $env:CINDY_HANDDRAWN_LAUNCHER -WindowStyle Hidden }'],
      { detached: true, windowsHide: true, stdio: 'ignore', env: { ...process.env, CINDY_HANDDRAWN_LAUNCHER: exe } });
    child.once('spawn', () => { child.unref(); app.quit(); });
    child.on('error', err => console.warn('Handdrawn restart:', err.message));
  }
  const tick = () => check().catch(err => console.warn('Handdrawn update prompt:', err.message));
  setTimeout(tick, 8000).unref();
  setInterval(tick, 60000).unref();
}
if (process.env.CINDY_HANDDRAWN_QA !== '1') app.whenReady().then(() => {
  watchOfficialReleases();
  offerPreparedUpdate();
});

const stagedMain = path.resolve(__dirname, '../build/account-sync-index.js');
require(fs.existsSync(stagedMain) ? stagedMain : '../build/index.js');
