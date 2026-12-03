// Report an official release even while its handdrawn build is waiting for source.
// A Windows toast can be suppressed by Focus Assist. Only acknowledging the
// in-app message counts as delivery to the foreground window.
const path = require('node:path');

module.exports = function releaseNotifier({ app, Notification, BrowserWindow, dialog }, store, root, base, name) {
  const record = path.join(root, 'notified.json');
  let prompting = false, lastToast;
  const mark = (field, key) => store.write(record, { ...store.json(record, {}), [field]: key });
  return async function announce(notice, active, currentChannel) {
    if (!notice || notice.channel !== currentChannel || store.cmp(notice.version, app.getVersion()) <= 0 ||
        (active && store.cmp(active.version, app.getVersion()) > 0)) return;
    const key = notice.channel + '/' + notice.version;
    const seen = store.json(record, {});
    if (prompting || seen.officialDialog === key) return;
    const message = '主 Cindy 已发布 ' + notice.version;
    const win = BrowserWindow.getFocusedWindow();
    if (win && win.isVisible() && !win.isMinimized() && !win.getParentWindow()) {
      prompting = true;
      try {
        const status = store.json(path.join(root, 'update-status.json'), {});
        const waiting = status.state === 'waiting-source' && status.version === notice.version;
        const detail = waiting ? '手绘版正在等待对应的源码发布。准备好后会再提醒你重启。'
          : '手绘版会在后台准备对应版本，通过验证后会再提醒你重启。';
        await dialog.showMessageBox(win, { type: 'info', title: name, message, detail, buttons: ['知道了'] });
        mark('officialDialog', key);
      } finally { prompting = false; }
    } else if (lastToast !== key && seen.release !== key && Notification.isSupported()) {
      const toast = new Notification({ title: message, body: '打开手绘版查看更新提醒。', icon: path.join(base, 'peach.png') });
      lastToast = key;
      toast.once('show', () => mark('release', key));
      toast.show();
    }
  };
};
