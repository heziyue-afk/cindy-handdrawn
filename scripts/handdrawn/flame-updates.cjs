const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const { fileURLToPath } = require('node:url');
const { app, BrowserWindow, ipcMain, Notification } = require('electron');

module.exports = function start(root, base, desktop, launcher, check) {
  const store = require(path.join(base, 'update.cjs'));
  const index = path.join(desktop, '.peach-native/renderer/main_window/index.html').toLowerCase();
  function isMainPage(url) {
    try { return path.resolve(fileURLToPath(url)).toLowerCase() === index; } catch { return false; }
  }
  function allowed(event) {
    return event.senderFrame && event.senderFrame === event.sender.mainFrame && isMainPage(event.senderFrame.url);
  }
  const read = name => store.json(path.join(root, name + '.json'), {});
  function status() {
    const current = app.getVersion();
    const active = read('active');
    const channel = store.channel(store.officialProfile());
    if (active.version && store.cmp(active.version, current) > 0) {
      const launch = path.join(store.repoOf(root, active), 'apps/desktop/.peach-native/launch');
      if (store.json(path.join(launch, 'package.json'), {}).version === active.version &&
          fs.existsSync(path.join(launch, 'boot.cjs'))) return {status: 'ready', version: active.version};
    }
    const available = read('available');
    if (available.channel === channel && available.version && store.cmp(available.version, current) > 0)
      return {status: 'superseding', version: available.version};
    return {status: 'idle'};
  }
  ipcMain.handle('handdrawn:update-get-status', event => allowed(event) ? status() : {status: 'idle'});
  ipcMain.handle('handdrawn:update-check-now', async event => {
    if (!allowed(event)) return {result: 'idle'};
    const started = Date.now();
    const worker = check(true);
    // The worker may spend minutes preparing a build. Return once it identifies the release.
    while (worker && worker.exitCode === null && status().status === 'idle' && Date.now() - started < 30000)
      await new Promise(resolve => setTimeout(resolve, 250));
    const result = status().status;
    const attempt = read('update-status');
    if (attempt.state === 'deferred' && Date.parse(attempt.time) >= started)
      return {result: attempt.target ? 'download_failed' : 'manifest_failed'};
    return {result: result === 'superseding' ? 'downloading' : result};
  });
  ipcMain.handle('handdrawn:update-relaunch-auto', () => ({accepted: false, blockReason: 'manual-restart'}));
  let restarting = false;
  ipcMain.on('handdrawn:update-relaunch', event => {
    if (!allowed(event) || restarting || status().status !== 'ready') return;
    restarting = true;
    const ps = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
    const script = 'Wait-Process -Id ' + process.pid + ' -ErrorAction SilentlyContinue; ' +
      'if ($env:CINDY_HANDDRAWN_PROFILE_MODE -eq "independent") { Start-Process -FilePath $env:CINDY_HANDDRAWN_LAUNCHER -ArgumentList "--independent" } ' +
      'else { Start-Process -FilePath $env:CINDY_HANDDRAWN_LAUNCHER }';
    const child = cp.spawn(ps, ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true, detached: true, stdio: 'ignore', env: {...process.env, CINDY_HANDDRAWN_LAUNCHER: launcher},
    });
    child.once('error', error => { restarting = false; console.warn(error.message); });
    child.once('spawn', () => { child.unref(); app.quit(); });
  });
  let last, toast;
  function publish() {
    const value = status();
    const key = JSON.stringify(value);
    if (key === last) return;
    last = key;
    const windows = BrowserWindow.getAllWindows().filter(w => isMainPage(w.webContents.getURL()));
    for (const w of windows) w.webContents.send('handdrawn:update-status', value);
    if (value.status === 'ready' && windows.length && !windows.some(w => w.isFocused()) &&
        Notification.isSupported() && read('notified').ready !== value.version) {
      toast = new Notification({title: 'Cindy 手绘版 ' + value.version + ' 已准备好', body: '点击左下角火焰即可重启更新。', icon: path.join(base, 'peach.png')});
      toast.once('show', () => store.write(path.join(root, 'notified.json'), {...read('notified'), ready: value.version}));
      toast.once('click', () => { const w = windows.find(w => !w.isDestroyed()); if (w) { w.show(); w.focus(); } });
      toast.show();
    }
  }
  const timer = setInterval(() => { try { publish(); } catch (e) { console.warn(e.message); } }, 1000);
  timer.unref();
  app.once('will-quit', () => clearInterval(timer));
};
