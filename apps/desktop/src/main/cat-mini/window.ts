import { app, ipcMain, screen, type BrowserWindow } from 'electron';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  MINI_EVENT,
  MINI_LAYOUT,
  MINI_SWITCH,
  layoutCatMini,
  type MiniFlight,
  type MiniFlightPoint,
  type MiniDeliverRequest,
  type MiniDeliverResult,
  type MiniHomeReply,
  type MiniSidebarRow,
  type MiniView,
} from '../../shared/catMini';
import {
  getActiveAppSession,
  isAppSessionBoundaryPending,
  onAppSessionInvalidated,
} from '../appSessionState';
import { openMainWindowSession } from '../deepLink';
import {
  isLocalPrivacyScreenActive,
  onLocalPrivacyScreenChange,
} from '../remote-desktop/privacyScreenPresence';
import {
  isTrustedAppRendererEvent,
  isTrustedAppRendererWindow,
} from '../security/trustedAppRenderer';
import { ResourceUsageWindowController } from '../resource-usage-window/controller';
import { createResourceUsageWindow } from '../resource-usage-window/window';
import { miniTaskActions } from './tasks';

type Point = { x: number; y: number };
type Preference = { enabled: boolean; position?: Point };
const key = () => path.join(app.getPath('userData'), 'handdrawn-cat-mini.json');
function readPreference(): Preference {
  try {
    const value = JSON.parse(readFileSync(key(), 'utf8'));
    const p = value.position;
    return {
      enabled: value.enabled === true,
      position: Number.isInteger(p?.x) && Number.isInteger(p?.y) ? p : undefined,
    };
  } catch {
    return { enabled: false };
  }
}
export function installCatMini(owner: () => BrowserWindow | null) {
  let pref: Preference | undefined;
  let win: BrowserWindow | null = null;
  let anchor: Point | undefined;
  let drag: { cursor: Point; origin: Point } | undefined;
  let petX = MINI_LAYOUT.width / 2;
  let dark = false;
  let accent: 'red' | 'pink' | undefined;
  let listening: string | null = null;
  /** Journey currently animated by the desktop renderer (also handed over on first load). */
  let flight: MiniFlight | null = null;
  let flightSeq = 0;
  let outboundFrom: MiniFlightPoint | null = null;
  let opening = false;
  let homeTimer: ReturnType<typeof setTimeout> | undefined;
  function relayListening(id: string | null) {
    listening = id;
    const main = owner();
    if (main && isTrustedAppRendererWindow(main)) main.webContents.send('cat-mini:listening', id);
  }
  /** The in-app cat hides while the desktop cat exists (one living cat at a time). */
  function tellOwnerVisible(visible: boolean) {
    const main = owner();
    if (main && !main.isDestroyed() && isTrustedAppRendererWindow(main))
      main.webContents.send('cat-mini:visible', visible);
  }
  let busy = false;
  let sidebar: MiniSidebarRow[] = [];
  /** Client CSS px point of the active main-window composer while typing/listening there. */
  let composerClient: Point | null = null;
  let lastListenKey = '';
  const settings = () => (pref ??= readPreference());
  function save(next: Preference) {
    writeFileSync(key() + '.tmp', JSON.stringify(next));
    renameSync(key() + '.tmp', key());
    pref = next;
  }
  function area() {
    return (anchor ? screen.getDisplayNearestPoint(anchor) : screen.getPrimaryDisplay()).workArea;
  }
  /** Screen DIP offset (main composer - desktop cat centre, y down), or null when not listening. */
  function computeListenOffset(): { dx: number; dy: number } | null {
    if (!composerClient || !win || win.isDestroyed()) return null;
    const main = owner();
    if (!main || main.isDestroyed() || !main.isVisible() || main.isMinimized()) return null;
    const content = main.getContentBounds();
    const zoom = main.webContents.getZoomFactor() || 1;
    const srcX = content.x + composerClient.x * zoom;
    const srcY = content.y + composerClient.y * zoom;
    const b = win.getBounds();
    const dx = Math.round(srcX - (b.x + petX));
    const dy = Math.round(srcY - (b.y + MINI_LAYOUT.petY));
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
    return { dx, dy };
  }
  function pushListenOffset(force = false) {
    if (!win || win.isDestroyed() || !isTrustedAppRendererWindow(win)) return;
    const offset = computeListenOffset();
    const nextKey = offset ? `${offset.dx},${offset.dy}` : '';
    if (!force && nextKey === lastListenKey) return;
    lastListenKey = nextKey;
    win.webContents.send('cat-mini:listen-offset', offset);
  }
  /** Where the cat centre rests on screen once settled. */
  function restingCenter(): MiniFlightPoint {
    const l = layoutCatMini(anchor, area());
    return {
      x: l.bounds.x + l.petX,
      y: l.bounds.y + MINI_LAYOUT.petY,
      size: MINI_LAYOUT.petSize,
    };
  }
  function position() {
    if (!win || win.isDestroyed()) return;
    const l = layoutCatMini(anchor, area());
    anchor = l.anchor;
    win.setBounds(l.bounds);
    if (l.petX !== petX) {
      petX = l.petX;
      publish();
    }
    pushListenOffset();
  }
  /** Moves the whole (fixed-size) window so the cat centre lands on a screen point. */
  function placeCenter(x: number, y: number) {
    if (!win || win.isDestroyed()) return;
    const { width, height } = win.getBounds();
    win.setBounds({
      x: Math.round(x - petX),
      y: Math.round(y - MINI_LAYOUT.petY),
      width,
      height,
    });
  }
  function currentCenter(): MiniFlightPoint {
    const b = win && !win.isDestroyed() ? win.getBounds() : undefined;
    return b
      ? { x: b.x + petX, y: b.y + MINI_LAYOUT.petY, size: MINI_LAYOUT.petSize }
      : restingCenter();
  }
  let homeSeq = 0;
  const homeWaiters = new Map<number, (reply: MiniHomeReply | null) => void>();
  /** Asks the main window where its live cat sits right now, in screen DIP. */
  function requestHome(): Promise<{ point: MiniFlightPoint | null; accent?: 'red' | 'pink' }> {
    const main = owner();
    if (!main || main.isDestroyed() || !isTrustedAppRendererWindow(main))
      return Promise.resolve({ point: null });
    const seq = ++homeSeq;
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish(null), 300);
      function finish(reply: MiniHomeReply | null) {
        clearTimeout(timer);
        homeWaiters.delete(seq);
        const shown = !main!.isDestroyed() && main!.isVisible() && !main!.isMinimized();
        const rect = reply?.rect;
        if (!shown || !rect || ![rect.x, rect.y, rect.size].every(Number.isFinite) || rect.size <= 0)
          return resolve({ point: null, accent: reply?.accent });
        const content = main!.getContentBounds();
        const zoom = main!.webContents.getZoomFactor() || 1;
        const point = {
          x: content.x + rect.x * zoom,
          y: content.y + rect.y * zoom,
          size: Math.min(200, rect.size * zoom),
        };
        const display = screen.getDisplayNearestPoint({ x: Math.round(point.x), y: Math.round(point.y) });
        const b = display.bounds;
        const onScreen =
          point.x >= b.x && point.x <= b.x + b.width && point.y >= b.y && point.y <= b.y + b.height;
        resolve({ point: onScreen ? point : null, accent: reply?.accent });
      }
      homeWaiters.set(seq, finish);
      main.webContents.send('cat-mini:home-request', seq);
    });
  }
  ipcMain.on('cat-mini:home-reply', (event, seq: unknown, reply: unknown) => {
    if (event.sender !== owner()?.webContents || !isTrustedAppRendererEvent(event)) return;
    const waiter = typeof seq === 'number' ? homeWaiters.get(seq) : undefined;
    if (!waiter) return;
    const r = reply as MiniHomeReply | null;
    waiter(
      r && typeof r === 'object'
        ? {
            key: typeof r.key === 'string' ? r.key.slice(0, 600) : null,
            rect:
              r.rect && typeof r.rect === 'object'
                ? { x: Number(r.rect.x), y: Number(r.rect.y), size: Number(r.rect.size) }
                : null,
            accent: r.accent === 'pink' ? 'pink' : r.accent === 'red' ? 'red' : undefined,
          }
        : null,
    );
  });
  let deliverSeq = 0;
  const deliverWaiters = new Map<number, (result: MiniDeliverResult) => void>();
  /**
   * Companions that live on another computer are sent through the main window, exactly like its
   * own composer (device-link routing, durable outbox). Resolves only once the composer accepted.
   */
  function deliverViaOwner(request: MiniDeliverRequest): Promise<void> {
    const main = owner();
    if (!main || main.isDestroyed() || !isTrustedAppRendererWindow(main))
      return Promise.reject(Error('请先打开 Cindy 主窗口后重试'));
    const seq = ++deliverSeq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        deliverWaiters.delete(seq);
        reject(Error('发送超时，请在 Cindy 里确认伙伴在线后重试'));
      }, 30_000);
      deliverWaiters.set(seq, (result) => {
        clearTimeout(timer);
        deliverWaiters.delete(seq);
        if (result.ok) resolve();
        else reject(Error(result.error));
      });
      main.webContents.send('cat-mini:deliver', seq, request);
    });
  }
  ipcMain.on('cat-mini:deliver-reply', (event, seq: unknown, result: unknown) => {
    if (event.sender !== owner()?.webContents || !isTrustedAppRendererEvent(event)) return;
    const waiter = typeof seq === 'number' ? deliverWaiters.get(seq) : undefined;
    if (!waiter) return;
    const r = result as { ok?: unknown; error?: unknown } | null;
    waiter(
      r?.ok === true
        ? { ok: true }
        : { ok: false, error: typeof r?.error === 'string' && r.error ? r.error.slice(0, 120) : '发送失败，请重试' },
    );
  });
  function startFlight(next: Omit<MiniFlight, 'id'>) {
    flight = { ...next, id: ++flightSeq };
    if (win && !win.isDestroyed() && isTrustedAppRendererWindow(win))
      win.webContents.send('cat-mini:flight', flight);
    return flight;
  }
  function finishHome() {
    clearTimeout(homeTimer);
    homeTimer = undefined;
    flight = null;
    tellOwnerVisible(false);
    // Let the in-app cat fade back in under the landing desktop cat before the window goes.
    setTimeout(() => {
      if (!settings().enabled) controller.destroyWindow();
      else if (win && !win.isDestroyed()) {
        tellOwnerVisible(true);
        startFlight({ direction: 'out', from: currentCenter(), to: restingCenter() });
      }
    }, 140);
  }
  const controller = new ResourceUsageWindowController({
    isOpenSender: (sender) => sender === owner()?.webContents,
    createWindow: () => {
      drag = undefined;
      anchor = settings().position;
      const current = createResourceUsageWindow(undefined, {
        title: 'Cindy · 桌面黑猫',
        preload: 'catMiniPreload.js',
        query: 'catMini',
        hash: '/cat-mini',
        width: MINI_LAYOUT.width,
        height: MINI_LAYOUT.height,
        minWidth: 1,
        minHeight: 1,
        transparent: true,
        register: () => {},
      });
      win = current;
      const l = layoutCatMini(anchor, area());
      petX = l.petX;
      flight = {
        id: ++flightSeq,
        direction: 'out',
        from: outboundFrom,
        to: { x: l.bounds.x + l.petX, y: l.bounds.y + MINI_LAYOUT.petY, size: MINI_LAYOUT.petSize },
      };
      outboundFrom = null;
      current.setSkipTaskbar(true);
      current.setAlwaysOnTop(true, 'floating');
      current.setResizable(false);
      current.setHasShadow(false);
      if (process.platform === 'darwin') {
        const passThrough = () => current.setIgnoreMouseEvents(true, { forward: true });
        passThrough();
        current.webContents.on('did-start-loading', passThrough);
      }
      current.on('blur', () => {
        if (!current.webContents.isDestroyed()) current.webContents.send('cat-mini:blur');
      });
      // Gaze: lightly sample the desktop cursor (~30Hz) only while the cat is visible and still,
      // and only send when it actually moved relative to the cat centre.
      let lastCursor = '';
      const cursorTimer = setInterval(() => {
        if (current.isDestroyed() || !current.isVisible() || current.isMinimized() || flight) return;
        // Keep listening direction live even when the main window or cat is moved while typing.
        if (composerClient) pushListenOffset();
        if (drag) return;
        const pt = screen.getCursorScreenPoint();
        const b = current.getBounds();
        const dx = pt.x - (b.x + petX);
        const dy = pt.y - (b.y + MINI_LAYOUT.petY);
        const next = dx + ',' + dy;
        if (next === lastCursor) return;
        lastCursor = next;
        if (isTrustedAppRendererWindow(current)) current.webContents.send('cat-mini:cursor', dx, dy);
      }, 33);
      current.once('closed', () => clearInterval(cursorTimer));
      current.once('closed', () => {
        if (win === current) {
          if (listening) relayListening(null);
          win = null;
          sidebar = [];
          composerClient = null;
          lastListenKey = '';
          flight = null;
          clearTimeout(homeTimer);
          tellOwnerVisible(false);
          drag = undefined;
        }
      });
      return current;
    },
    requirePresentationReady: true,
    prewarmWork: false,
    activityChannel: null,
    resolveNativeTitle: () => 'Cindy · 桌面黑猫',
    onBeforeShow: () => {
      position();
      // Start exactly over the in-app cat so the hand-off is seamless.
      if (flight?.direction === 'out' && flight.from) placeCenter(flight.from.x, flight.from.y);
    },
    showWindow: (current) => {
      current.showInactive();
      tellOwnerVisible(true);
    },
    onCloseRequested: () => {
      change(false);
    },
  });
  async function restore(animate = false) {
    const main = owner();
    if (!main || main.isDestroyed() || !settings().enabled || win || opening) return;
    opening = true;
    try {
      const home = animate ? await requestHome() : { point: null };
      if ('accent' in home && home.accent) accent = home.accent;
      outboundFrom = home.point;
    } finally {
      opening = false;
    }
    if (!settings().enabled || win) return;
    const current = owner();
    if (current && !current.isDestroyed()) controller.open(current.webContents);
  }
  async function returnHome() {
    if (!win || win.isDestroyed()) return;
    const ticket = ++flightSeq;
    const home = await requestHome();
    // A newer toggle or a closed window supersedes this request.
    if (!win || win.isDestroyed() || settings().enabled || flightSeq !== ticket) return;
    startFlight({ direction: 'home', from: currentCenter(), to: home.point });
    clearTimeout(homeTimer);
    homeTimer = setTimeout(finishHome, 2600);
  }
  function change(enabled: boolean) {
    save({ ...settings(), enabled });
    if (enabled) {
      if (win && !win.isDestroyed()) {
        // Turned back on mid-way home: swim back out to the resting spot.
        clearTimeout(homeTimer);
        homeTimer = undefined;
        tellOwnerVisible(true);
        startFlight({ direction: 'out', from: currentCenter(), to: restingCenter() });
      } else void restore(true);
    } else void returnHome();
    return enabled;
  }
  function view(): MiniView {
    const session = getActiveAppSession();
    const available =
      Boolean(session.dataOwnerId) &&
      !isAppSessionBoundaryPending() &&
      !isLocalPrivacyScreenActive();
    return {
      owner: session.generation,
      petX,
      dark,
      accent,
      listenOffset: available ? computeListenOffset() : null,
      available,
      tasks: available ? sidebar : [],
    };
  }
  function publish() {
    if (win && isTrustedAppRendererWindow(win)) win.webContents.send('cat-mini:view', view());
  }
  ipcMain.on(
    'cat-mini:sidebar',
    (event, stamp, rows: unknown, darkMode: unknown, rawComposerPoint: unknown) => {
      if (
        event.sender !== owner()?.webContents ||
        !isTrustedAppRendererEvent(event) ||
        isAppSessionBoundaryPending()
      )
        return;
      const session = getActiveAppSession();
      if (
        !session.dataOwnerId ||
        stamp?.generation !== session.generation ||
        stamp.dataOwnerId !== session.dataOwnerId ||
        !Array.isArray(rows)
      )
        return;
      const next: MiniSidebarRow[] = [];
      for (const row of rows) {
        if (
          !row ||
          typeof row.id !== 'string' ||
          row.id.length > 256 ||
          typeof row.sessionId !== 'string' ||
          row.sessionId !== JSON.stringify([row.deviceId ?? null, row.id]) ||
          (row.deviceId !== undefined && typeof row.deviceId !== 'string') ||
          typeof row.title !== 'string' ||
          typeof row.compactDetail !== 'string' ||
          !['idle', 'running', 'error', 'completed', 'needs-interaction'].includes(row.phase) ||
          typeof row.cat !== 'string' ||
          typeof row.rowStatus !== 'string'
        )
          return;
        next.push({
          sessionId: row.sessionId,
          id: row.id,
          deviceId: row.deviceId,
          local: row.local === true && !row.deviceId,
          title: row.title.slice(0, 512),
          preview: typeof row.preview === 'string' ? row.preview.slice(0, 1600) : undefined,
          compactDetail: row.compactDetail.slice(0, 1600),
          phase: row.phase,
          cat: row.cat,
          rowStatus: row.rowStatus,
          current: row.current === true,
          companion: typeof row.companion === 'string' ? row.companion.slice(0, 128) : undefined,
          unread: row.unread === true,
          lastActivityAt: Number(row.lastActivityAt) || 0,
        });
      }
      const pt = rawComposerPoint as { x?: unknown; y?: unknown } | null | undefined;
      if (
        pt &&
        typeof pt === 'object' &&
        Number.isFinite(pt.x) &&
        Number.isFinite(pt.y) &&
        Math.abs(Number(pt.x)) <= 20000 &&
        Math.abs(Number(pt.y)) <= 20000
      ) {
        composerClient = { x: Number(pt.x), y: Number(pt.y) };
      } else {
        composerClient = null;
      }
      dark = darkMode === true;
      sidebar = next;
      publish();
      pushListenOffset();
    },
  );
  const stopPrivacy = onLocalPrivacyScreenChange(publish);
  ipcMain.handle(MINI_SWITCH, (event, action) => {
    if (event.sender !== owner()?.webContents || !isTrustedAppRendererEvent(event))
      throw Error('窗口已失效');
    return action === 'toggle' ? change(!settings().enabled) : settings().enabled;
  });
  ipcMain.on('cat-mini:drag', (event, phase, x, y) => {
    if (!win || event.sender !== win.webContents || !isTrustedAppRendererEvent(event)) return;
    if (!Number.isFinite(x) || !Number.isFinite(y) || flight) return;
    const cursor = { x, y };
    if (phase === 'start') {
      drag = { cursor, origin: anchor ?? win.getBounds() };
      return;
    }
    if (!drag || (phase !== 'move' && phase !== 'end')) return;
    anchor = {
      x: drag.origin.x + cursor.x - drag.cursor.x,
      y: drag.origin.y + cursor.y - drag.cursor.y,
    };
    position();
    if (phase === 'end') {
      drag = undefined;
      save({ ...settings(), position: anchor });
    }
  });
  ipcMain.on('cat-mini:fly', (event, id, x, y) => {
    if (!win || event.sender !== win.webContents || !isTrustedAppRendererEvent(event)) return;
    if (flight?.id !== id || !Number.isFinite(x) || !Number.isFinite(y)) return;
    placeCenter(x, y);
  });
  ipcMain.handle(MINI_EVENT, async (event, action, a, b, c) => {
    if (!win || event.sender !== win.webContents || !isTrustedAppRendererEvent(event))
      throw Error('窗口已失效');
    if (action === 'mouse-interactive') {
      if (process.platform === 'darwin' && typeof a === 'boolean') {
        win.setIgnoreMouseEvents(!a, { forward: true });
      }
      return;
    }
    if (action === 'focus') {
      win.focus();
      return;
    }
    if (action === 'ready') {
      controller.markRendererReady(event.sender);
      controller.markPresentationReady(event.sender);
      return;
    }
    if (action === 'pending-flight') return flight;
    if (action === 'landed') {
      if (!flight || flight.id !== a) return;
      if (flight.direction === 'home') finishHome();
      else {
        flight = null;
        position();
      }
      return;
    }
    if (
      action === 'shape' &&
      process.platform === 'win32' &&
      Array.isArray(a) &&
      a.length > 0 &&
      a.length <= 8
    ) {
      if (
        a.every(
          (rect) =>
            rect &&
            ['x', 'y', 'width', 'height'].every(
              (key) => Number.isInteger(rect[key]) && rect[key] >= 0 && rect[key] <= 512,
            ),
        )
      )
        win.setShape(a);
      return;
    }
    if (action === 'shape') return;
    if (action === 'disable') {
      change(false);
      return;
    }
    const snapshot = view();
    if (action === 'view') return snapshot;
    if (
      isLocalPrivacyScreenActive() ||
      isAppSessionBoundaryPending() ||
      !getActiveAppSession().dataOwnerId ||
      snapshot.owner !== a
    )
      throw Error('账户已变化，请重新打开面板');
    const row = snapshot.tasks.find((item) => item.sessionId === b);
    // Any companion the player can see qualifies, wherever it runs (this computer or another one).
    if (action === 'listening' && (b === null || row?.companion)) {
      relayListening(row?.id ?? null);
      return;
    }
    if (action === 'open' && row) {
      openMainWindowSession(row.id, { focus: true, deviceId: row.deviceId });
      return;
    }
    const tasks = miniTaskActions();
    if (!tasks) throw Error('Cindy 还在启动，请稍后重试');
    if (busy) throw Error('上一条还在发送，请稍候');
    const text = action === 'send' && typeof c === 'string' ? c.trim() : action === 'voice' ? '语音留言' : '';
    const voice =
      action === 'voice' && c instanceof ArrayBuffer && c.byteLength > 44 && c.byteLength <= 24_000_044
        ? new Uint8Array(c)
        : undefined;
    if ((action !== 'send' && action !== 'voice') || !row?.companion)
      throw Error('伙伴已变化，请重新选择后再发');
    if (!text || (action === 'send' && (c as string).length > 16000) || (action === 'voice' && !voice))
      throw Error(action === 'voice' ? '录音无效，请重录' : '消息内容无效');
    busy = true;
    try {
      if (row.local) return await tasks.send(row.id, text, voice);
      // Lives on another computer: relay through the main window's own composer pipeline.
      const file = voice ? await tasks.storeVoice(voice) : undefined;
      await deliverViaOwner({ sessionId: row.id, deviceId: row.deviceId ?? null, text, file });
      return row.id;
    } finally {
      busy = false;
    }
  });
  const stop = onAppSessionInvalidated(() => {
    sidebar = [];
    composerClient = null;
    lastListenKey = '';
    controller.destroyWindow();
  });
  return {
    restore: () => void restore(false),
    destroy: () => controller.destroyWindow(),
    dispose: () => {
      stop();
      stopPrivacy();
      clearTimeout(homeTimer);
      controller.dispose();
    },
  };
}
