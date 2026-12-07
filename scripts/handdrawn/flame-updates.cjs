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
    const profileDir =
      typeof store.isIndependentProfile === 'function' && store.isIndependentProfile(root) && typeof store.activeProfile === 'function'
        ? store.activeProfile(root)
        : store.officialProfile();
    const channel = store.channel(profileDir);
    if (active.version && store.cmp(active.version, current) >= 0) {
      const stagedRepo = store.repoOf(root, active);
      const isNewerRepo =
        store.cmp(active.version, current) > 0 ||
        path.resolve(stagedRepo, 'apps/desktop').toLowerCase() !== path.resolve(desktop).toLowerCase();
      if (isNewerRepo) {
        const launch = path.join(stagedRepo, 'apps/desktop/.peach-native/launch');
        if (store.json(path.join(launch, 'package.json'), {}).version === active.version &&
            fs.existsSync(path.join(launch, 'boot.cjs'))) return {status: 'ready', version: active.version};
      }
    }
    // A discoverable release may be waiting for the primary schema or a dependency.
    // Only show the download spinner while a live updater actually owns the preparation.
    const attempt = read('update-status');
    if (attempt.state === 'preparing' && attempt.channel === channel && attempt.target &&
        store.cmp(attempt.target, current) > 0) {
      const owner = store.json(path.join(root, 'update.lock/owner.json'), {});
      if (Number.isSafeInteger(owner.pid) && owner.pid > 0) {
        try { process.kill(owner.pid, 0); return {status: 'superseding', version: attempt.target}; } catch {}
      }
    }
    const autoSync = read('auto-sync-status');
    if (autoSync.state === 'building' && autoSync.targetVersion && store.cmp(autoSync.targetVersion, current) > 0) {
      const syncOwner = store.json(path.join(root, 'auto-sync.lock/owner.json'), {});
      if (Number.isSafeInteger(syncOwner.pid) && syncOwner.pid > 0) {
        try { process.kill(syncOwner.pid, 0); return {status: 'superseding', version: autoSync.targetVersion}; } catch {}
      }
    }
    const feed = read('available');
    if (feed.channel === channel && feed.version && store.cmp(feed.version, current) > 0) {
      const waiting = attempt.target === feed.version && attempt.state === 'deferred';
      const syncBlocked =
        attempt.state === 'waiting-handdrawn' &&
        (autoSync.state === 'conflict' || autoSync.state === 'build-failed');
      // This is an announcement, not a staged update. Standard restart/download controls stay idle.
      return {status: 'idle', handdrawnNotice: {version: feed.version, channel,
        reason: waiting && attempt.sharedStamp ? 'primary' : (waiting || syncBlocked) ? 'retry' : 'available'}};
    }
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
  ipcMain.on('handdrawn:update-relaunch', async event => {
    if (!allowed(event) || restarting || status().status !== 'ready') return;
    restarting = true;
    const node = path.join(path.dirname(base), 'toolchain/node.exe');
    const before = read('active').repo;
    // Revalidate off the UI thread: the primary can change schema between staging and the user's click.
    const valid = await new Promise(resolve => {
      cp.execFile(node, [path.join(base, 'recover-runtime.cjs'), root],
        {windowsHide: true, timeout: 60000}, error => resolve(!error));
    });
    if (!valid || read('active').repo !== before || status().status !== 'ready') {
      restarting = false;
      return;
    }
    const log = fs.openSync(path.join(root, 'update.log'), 'a');
    let child;
    try {
      child = cp.spawn(node, [path.join(base, 'restart-handdrawn.cjs'), String(process.pid), launcher], {
        windowsHide: true, detached: true, stdio: ['ignore', log, log],
      });
    } finally { fs.closeSync(log); }
    child.once('error', error => { restarting = false; console.warn(error.message); });
    child.once('spawn', () => { child.unref(); app.quit(); });
  });
  let last, toast, announcedThisRun;
  function publish() {
    const value = status();
    const key = JSON.stringify(value);
    const changed = key !== last;
    const windows = BrowserWindow.getAllWindows().filter(w => isMainPage(w.webContents.getURL()));
    if (!windows.length) return; // Deliver the initial status even if no window existed on the first poll.
    if (changed) {
      last = key;
      for (const w of windows) w.webContents.send('handdrawn:update-status', value);
    }
    const notice = value.handdrawnNotice ?? (value.status === 'superseding'
      ? {version: value.version, channel: read('available').channel, reason: 'available'} : null);
    const mark = notice && notice.channel + '/' + notice.version;
    if (notice && announcedThisRun !== mark && read('notified').release === mark) announcedThisRun = mark;
    if (notice && announcedThisRun !== mark && Notification.isSupported()) {
      announcedThisRun = mark;
      app.setAppUserModelId('Cindy.Handdrawn.Desktop');
      const officialPending = read('available').source === 'official' && read('update-status').state === 'waiting-handdrawn';
      const syncStatus = read('auto-sync-status');
      const syncDetail =
        officialPending && typeof syncStatus.reason === 'string' && syncStatus.reason
          ? syncStatus.reason
          : '手绘版已收到正式版更新推送，自动同步构建完成后会立即提醒重启。';
      toast = new Notification({
        title: (officialPending ? 'Cindy 正式版已发布 ' : 'Cindy 手绘版发现新版 ') + notice.version,
        body:
          notice.reason === 'primary'
            ? '请先更新并打开普通版 Cindy，手绘版会自动重试。'
            : officialPending
              ? syncDetail
              : '可在手绘版左下角查看更新状态。',
        icon: path.join(base, 'peach.png'),
      });
      toast.once('show', () => store.write(path.join(root, 'notified.json'), {...read('notified'), release: mark}));
      toast.once('click', () => { const w = windows.find(w => !w.isDestroyed()); if (w) { w.show(); w.focus(); } });
      toast.show();
    }
    if (changed && value.status === 'ready' &&
        Notification.isSupported() && read('notified').ready !== value.version) {
      app.setAppUserModelId('Cindy.Handdrawn.Desktop');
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
